/**
 * Document checklists, the admin side. Nothing the applicant sees reads from here yet.
 *
 * Every refusal is an AppError with a fixed code. A change to a checklist is read, checked and written inside one
 * transaction together with its change-log row, so two administrators cannot both act on the same old state.
 */

const countries = require("../shared/tourist-visa/countries.json");
const repository = require("../repositories/touristVisaChecklistRepository");
const rules = require("./touristVisaChecklistRules");
const { SYSTEM_SLOTS } = require("../shared/tourist-visa/checklist");
const { PUBLISHABLE_COUNTRY_CODES, CHECKLIST_LIMITS: MAX, UK_SEED } = require("../config/touristVisaChecklists");
const { AppError } = require("../middleware/errorHandler");

const COUNTRY_NAMES = new Map(countries.map((country) => [country.code, country.name]));

const refuse = (status, code, message, details) => new AppError(message, status, code, details);
const notFound = () => refuse(404, "CHECKLIST_NOT_FOUND", "This checklist does not exist.");
const exists = () => refuse(409, "CHECKLIST_EXISTS", "There is already a checklist for this country and visa type (it may be archived).");
const typeExists = () => refuse(409, "VISA_TYPE_EXISTS", "There is already a visa type with this key.");
const conflict = (revision) =>
  refuse(409, "CHECKLIST_REVISION_CONFLICT", "Someone else changed this checklist. Reload it and make your change again.", revision ? { revision } : undefined);
const isDuplicateKey = (error) => Boolean(error) && (error.code === 11000 || error.code === 11001);

const visaTypeView = (type) => ({ key: type.key, label: type.label, order: type.order, archived: type.archived });

const summaryView = (row) => ({
  id: String(row._id),
  countryCode: row.countryCode,
  countryName: COUNTRY_NAMES.get(row.countryCode) || row.countryCode,
  visaTypeKey: row.visaTypeKey,
  state: row.state,
  revision: row.revision,
  publishedVersion: row.publishedVersion,
  activeItems: row.draft.items.filter((item) => !item.archived).length,
  publishable: PUBLISHABLE_COUNTRY_CODES.includes(row.countryCode),
  updatedAt: row.updatedAt,
});

const versionView = (row) => ({ version: row.version, publishedBy: String(row.publishedBy), publishedAt: row.publishedAt, sha256: row.sha256 });

const detailView = (row, versions) => ({
  ...summaryView(row),
  draft: { groups: row.draft.groups, items: row.draft.items },
  versions: versions.map(versionView),
});

/** Throws the first content problem, with all of them listed. */
function assertContent(checklist) {
  const problems = rules.contentProblems(checklist);
  if (problems.length) throw refuse(400, problems[0].code, problems[0].message, { problems });
}

const logRow = (adminId, action, row, summary) => ({
  checklistId: row._id,
  countryCode: row.countryCode,
  visaTypeKey: row.visaTypeKey,
  adminId,
  action,
  at: new Date(),
  summary,
});

const typeLogRow = (adminId, action, visaTypeKey, summary) => ({ visaTypeKey, adminId, action, at: new Date(), summary });

class TouristVisaChecklistService {
  // ------------------------------------------------------------------ visa types

  async listVisaTypes() {
    return (await repository.listVisaTypes()).map(visaTypeView);
  }

  async createVisaType(adminId, { key, label, order = 0 }) {
    const all = await repository.listVisaTypes();
    if (all.some((type) => type.key === key)) throw typeExists();
    if (all.some((type) => rules.sameText(type.label) === rules.sameText(label))) throw refuse(409, "VISA_TYPE_LABEL_EXISTS", "There is already a visa type with this label.");
    if (all.length >= MAX.visaTypes) throw refuse(409, "VISA_TYPE_LIMIT", `At most ${MAX.visaTypes} visa types.`);
    try {
      return await repository.inTransaction(async (session) => {
        const row = await repository.createVisaType({ key, label, order }, session);
        await repository.addChange(typeLogRow(adminId, "visa_type_create", key, `label: ${label}`), session);
        return visaTypeView(row);
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw typeExists();
      throw error;
    }
  }

  async updateVisaType(adminId, key, fields) {
    const all = await repository.listVisaTypes();
    if (!all.some((type) => type.key === key)) throw refuse(404, "VISA_TYPE_NOT_FOUND", "This visa type does not exist.");
    if (fields.label !== undefined && all.some((type) => type.key !== key && rules.sameText(type.label) === rules.sameText(fields.label))) {
      throw refuse(409, "VISA_TYPE_LABEL_EXISTS", "There is already a visa type with this label.");
    }
    return repository.inTransaction(async (session) => {
      const row = await repository.updateVisaType(key, fields, session);
      const summary = Object.entries(fields).map(([field, value]) => `${field}: ${value}`).join(", ");
      await repository.addChange(typeLogRow(adminId, "visa_type_update", key, summary), session);
      return visaTypeView(row);
    });
  }

  // ------------------------------------------------------------------ reading

  async list() {
    return (await repository.listChecklists()).map(summaryView);
  }

  async get(id) {
    const row = await repository.findChecklist(id);
    if (!row) throw notFound();
    return detailView(row, await repository.listVersions(id));
  }

  async getVersion(id, version) {
    const row = await repository.findVersion(id, version);
    if (!row) throw refuse(404, "CHECKLIST_VERSION_NOT_FOUND", "This version does not exist.");
    return { checklistId: String(row.checklistId), ...versionView(row), groups: row.groups, items: row.items };
  }

  async history(id) {
    if (!(await repository.findChecklist(id))) throw notFound();
    const rows = await repository.listChanges(id, MAX.history);
    return rows.map((row) => ({
      id: String(row._id),
      action: row.action,
      at: row.at,
      summary: row.summary,
      admin: row.adminId ? { id: String(row.adminId._id), name: row.adminId.name } : null,
    }));
  }

  // ------------------------------------------------------------------ making checklists

  /** The checks shared by "create" and "duplicate" for the country and visa type of a new checklist. */
  async assertFreePair(countryCode, visaTypeKey, session) {
    const type = await repository.findVisaType(visaTypeKey, session);
    if (!type) throw refuse(400, "VISA_TYPE_NOT_FOUND", "This visa type does not exist.");
    if (type.archived) throw refuse(409, "VISA_TYPE_ARCHIVED", "This visa type is archived.");
    if (await repository.findChecklistByPair(countryCode, visaTypeKey, session)) throw exists();
    // The UK tourist checklist must carry today's item keys, which only the seed can give it.
    if (countryCode === UK_SEED.countryCode && visaTypeKey === UK_SEED.visaTypeKey) {
      throw refuse(409, "CHECKLIST_USE_SEED", "Create the UK tourist checklist with the seed action.");
    }
  }

  async insert(work) {
    try {
      return await repository.inTransaction(work);
    } catch (error) {
      if (isDuplicateKey(error)) throw exists();
      throw error;
    }
  }

  /** A new draft holding only the two items every checklist has. */
  async create(adminId, { countryCode, visaTypeKey }) {
    const row = await this.insert(async (session) => {
      await this.assertFreePair(countryCode, visaTypeKey, session);
      const items = rules.formChecklist().items.filter((item) => SYSTEM_SLOTS.includes(item.key)).map((item, order) => ({ ...item, order }));
      const made = await repository.createChecklist({ countryCode, visaTypeKey, draft: { groups: [], items } }, session);
      await repository.addChange(logRow(adminId, "create", made, "new checklist with the passport and bank statement items"), session);
      return made;
    });
    return this.get(String(row._id));
  }

  /** A copy of another checklist's draft, as a new draft. Item keys, question ids and the id counter are kept. */
  async duplicate(adminId, id, { countryCode, visaTypeKey }) {
    const row = await this.insert(async (session) => {
      const source = await repository.findChecklist(id, session);
      if (!source) throw notFound();
      await this.assertFreePair(countryCode, visaTypeKey, session);
      const made = await repository.createChecklist(
        { countryCode, visaTypeKey, draft: source.draft, nextQuestionNumber: source.nextQuestionNumber },
        session
      );
      await repository.addChange(logRow(adminId, "duplicate", made, `copied from ${source.countryCode}/${source.visaTypeKey} (${source._id})`), session);
      return made;
    });
    return this.get(String(row._id));
  }

  /** Checklist number one, from today's form. Safe to repeat: an existing one is returned unchanged, whatever its state. */
  async seedUk(adminId) {
    const { countryCode, visaTypeKey, visaTypeLabel } = UK_SEED;
    const answer = async (row, created) => ({ created, checklist: await this.get(String(row._id)) });

    const already = await repository.findChecklistByPair(countryCode, visaTypeKey);
    if (already) return answer(already, false);
    try {
      const made = await repository.inTransaction(async (session) => {
        if (!(await repository.findVisaType(visaTypeKey, session))) {
          await repository.createVisaType({ key: visaTypeKey, label: visaTypeLabel, order: 0 }, session);
          await repository.addChange(typeLogRow(adminId, "visa_type_create", visaTypeKey, `label: ${visaTypeLabel}`), session);
        }
        const row = await repository.createChecklist({ countryCode, visaTypeKey, draft: rules.formChecklist() }, session);
        await repository.addChange(logRow(adminId, "seed", row, `${row.draft.items.length} items from today's form`), session);
        return row;
      });
      return answer(made, true);
    } catch (error) {
      // Another request seeded at the same moment.
      const winner = isDuplicateKey(error) ? await repository.findChecklistByPair(countryCode, visaTypeKey) : null;
      if (winner) return answer(winner, false);
      throw error;
    }
  }

  // ------------------------------------------------------------------ changing a checklist

  /** The checklist, inside the transaction; refused when it is archived or the caller's revision is old. */
  async open(id, session, revision) {
    const row = await repository.findChecklist(id, session);
    if (!row) throw notFound();
    if (row.state === "archived") throw refuse(409, "CHECKLIST_ARCHIVED", "This checklist is archived and cannot be changed.");
    if (revision !== undefined && row.revision !== revision) throw conflict(row.revision);
    return row;
  }

  /**
   * Replaces the whole draft. The caller sends what an administrator may choose; key, question id, number, file label,
   * order and the system mark come from the stored draft, or are made here for a new item.
   */
  async saveDraft(adminId, id, { revision, groups, items }) {
    await repository.inTransaction(async (session) => {
      const row = await this.open(id, session, revision);
      const current = new Map(row.draft.items.map((item) => [item.key, item]));

      const sent = new Set();
      for (const item of items) {
        if (item.key === undefined) continue;
        if (!current.has(item.key)) throw refuse(400, "CHECKLIST_UNKNOWN_ITEM", "An item has a key this checklist does not have. Leave the key out for a new item.");
        if (sent.has(item.key)) throw refuse(400, "CHECKLIST_DUPLICATE_ITEM", "The same item is listed twice.");
        sent.add(item.key);
      }

      const published = new Set(await repository.publishedKeys(row._id, session));
      for (const old of row.draft.items) {
        if (sent.has(old.key)) continue;
        if (old.system) throw refuse(400, "CHECKLIST_SYSTEM_ITEM", `The ${old.key} item cannot be removed.`);
        if (published.has(old.key) || rules.FORM_SLOTS.has(old.key)) {
          throw refuse(400, "CHECKLIST_ITEM_PUBLISHED", `"${old.label}" has been published, so it can only be archived, not removed.`);
        }
      }

      const takenKeys = new Set([...current.keys(), ...published, ...rules.FORM_SLOTS]);
      const takenIds = new Set(row.draft.items.map((item) => item.questionId));
      const takenLabels = new Set([...sent].map((key) => current.get(key).fileLabel.toLowerCase()));
      let nextQuestionNumber = row.nextQuestionNumber;

      /** The server's own fields of a new item. */
      const generate = (label) => {
        const key = rules.newKey(takenKeys);
        const { questionId, number, next } = rules.newQuestionId(nextQuestionNumber, takenIds);
        const fileLabel = rules.newFileLabel(label, takenLabels);
        takenKeys.add(key);
        takenIds.add(questionId);
        takenLabels.add(fileLabel.toLowerCase());
        nextQuestionNumber = next;
        return { key, questionId, number, fileLabel, system: false };
      };

      const nextItems = items.map((item, order) => {
        const fixed = item.key === undefined ? generate(item.label) : current.get(item.key);
        return {
          key: fixed.key,
          questionId: fixed.questionId,
          number: fixed.number,
          label: item.label,
          help: item.help,
          fileLabel: fixed.fileLabel,
          required: item.required,
          showWhen: item.showWhen,
          requiredWhen: item.requiredWhen,
          expiryNotice: { on: item.expiryNotice.on, text: item.expiryNotice.text },
          fileTypes: item.fileTypes,
          maxFiles: item.maxFiles,
          group: item.group,
          order,
          archived: item.archived,
          system: fixed.system,
        };
      });

      const draft = { groups, items: nextItems };
      assertContent(draft);
      const updated = await repository.updateChecklist(row._id, { revision }, { draft, revision: revision + 1, nextQuestionNumber }, session);
      if (!updated) throw conflict();
      const summary = `revision ${revision} to ${revision + 1}. ${rules.describeSave(row.draft, draft)}`;
      await repository.addChange(logRow(adminId, "save", row, summary), session);
    });
    return this.get(id);
  }

  /** Copies the draft into a new version that is never edited. Only for the countries in PUBLISHABLE_COUNTRY_CODES. */
  async publish(adminId, id, { revision }) {
    try {
      await repository.inTransaction(async (session) => {
        const row = await this.open(id, session, revision);
        if (!PUBLISHABLE_COUNTRY_CODES.includes(row.countryCode)) {
          throw refuse(
            409,
            "CHECKLIST_COUNTRY_NOT_PUBLISHABLE",
            "Only the United Kingdom checklist can be published for now. Other countries can be prepared as drafts until their wording and settings exist."
          );
        }
        const type = await repository.findVisaType(row.visaTypeKey, session);
        if (!type || type.archived) throw refuse(409, "VISA_TYPE_ARCHIVED", "This visa type is archived.");

        const content = { groups: row.draft.groups, items: row.draft.items };
        assertContent(content);
        const missing = (await repository.publishedKeys(row._id, session)).filter((key) => !content.items.some((item) => item.key === key));
        if (missing.length) throw refuse(400, "CHECKLIST_ITEM_PUBLISHED", "A published item is missing from the draft.");
        const problems = rules.engineProblems(content);
        if (problems.length) throw refuse(400, "CHECKLIST_NOT_VALID", "The form this checklist would make is not valid.", { problems });

        const sha256 = rules.fingerprint(content);
        if (row.state === "published") {
          const latest = await repository.findVersion(row._id, row.publishedVersion, session);
          if (latest && latest.sha256 === sha256) throw refuse(409, "CHECKLIST_NO_CHANGES", "There is nothing new to publish.");
        }

        const version = (row.publishedVersion || 0) + 1;
        const updated = await repository.updateChecklist(
          row._id,
          { revision, publishedVersion: row.publishedVersion },
          { state: "published", publishedVersion: version, revision: revision + 1 },
          session
        );
        if (!updated) throw conflict();
        await repository.createVersion({ checklistId: row._id, version, ...content, publishedBy: adminId, publishedAt: new Date(), sha256 }, session);
        await repository.addChange(logRow(adminId, "publish", row, `version ${version}, revision ${revision}`), session);
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw conflict();
      throw error;
    }
    return this.get(id);
  }

  /** Back to draft. The versions stay, and the next publish takes the next number. */
  async unpublish(adminId, id, { revision }) {
    await repository.inTransaction(async (session) => {
      const row = await this.open(id, session, revision);
      if (row.state !== "published") throw refuse(409, "CHECKLIST_NOT_PUBLISHED", "This checklist is not published.");
      const updated = await repository.updateChecklist(row._id, { revision }, { state: "draft", revision: revision + 1 }, session);
      if (!updated) throw conflict();
      await repository.addChange(logRow(adminId, "unpublish", row, `version ${row.publishedVersion} withdrawn`), session);
    });
    return this.get(id);
  }

  /** Archives the whole checklist, remembering the state it was in. Nothing is deleted. */
  async archive(adminId, id, { revision }) {
    await repository.inTransaction(async (session) => {
      const row = await this.open(id, session, revision);
      const updated = await repository.updateChecklist(row._id, { revision }, { state: "archived", stateBeforeArchive: row.state, revision: revision + 1 }, session);
      if (!updated) throw conflict();
      await repository.addChange(logRow(adminId, "archive", row, `was ${row.state}`), session);
    });
    return this.get(id);
  }

  /** Brings an archived checklist back to the state it had before it was archived. */
  async restore(adminId, id, { revision }) {
    await repository.inTransaction(async (session) => {
      const row = await repository.findChecklist(id, session);
      if (!row) throw notFound();
      if (row.state !== "archived") throw refuse(409, "CHECKLIST_NOT_ARCHIVED", "This checklist is not archived.");
      if (row.revision !== revision) throw conflict(row.revision);
      const state = row.stateBeforeArchive || "draft";
      const updated = await repository.updateChecklist(row._id, { revision, state: "archived" }, { state, stateBeforeArchive: null, revision: revision + 1 }, session);
      if (!updated) throw conflict();
      await repository.addChange(logRow(adminId, "restore", row, `back to ${state}`), session);
    });
    return this.get(id);
  }
}

module.exports = new TouristVisaChecklistService();
