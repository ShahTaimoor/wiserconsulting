// Run with: npm run test:unit   (from client/). Node strips the TypeScript types itself.
//
// Document Requirements (admin): revision handling, ordering, locked rules, the save payload, server errors, bands, history, the service's
// requests and the item card rendered to HTML. Made-up data only.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import * as rules from "./documentRequirements.ts";
import { allowedActions, editorReducer, initialEditorState, isDirty } from "./documentRequirementsEditor.ts";
import { canAccess } from "./permissions.ts";
import { checklistFromConfig } from "../shared/tourist-visa/checklist.js";
import { config } from "../shared/tourist-visa/engine.js";
import { loadTsx, React } from "./loadTsx.mjs";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const item = (key, more = {}) => ({
  key,
  questionId: "q10_500",
  number: "10.500",
  label: `Sample ${key}`,
  help: "",
  fileLabel: `Sample-${key}`,
  required: "required",
  showWhen: [],
  requiredWhen: [],
  expiryNotice: { on: false, text: "" },
  fileTypes: ["pdf", "jpg", "png"],
  maxFiles: 2,
  group: null,
  order: 0,
  archived: false,
  system: false,
  ...more,
});
const stored = () => ({
  groups: [{ key: "trip", label: "Trip (sample)" }],
  items: [
    item("passport", { system: true, order: 0 }),
    item("docalpha", { group: "trip", order: 1 }),
    item("funds", { system: true, order: 2 }),
    item("docbeta", { group: "trip", order: 3, required: "optional" }),
  ],
});
const checklist = (more = {}) => ({ id: "c1", countryCode: "IT", visaTypeKey: "visit", state: "draft", revision: 3, publishedVersion: null, publishable: false, draft: stored(), versions: [], ...more });
const loaded = (more) => editorReducer(initialEditorState, { type: "loaded", checklist: checklist(more) });
const uids = (draft) => draft.items.map((i) => i.uid);
const rename = (uid, label) => ({ type: "edited", change: (draft) => rules.updateItem(draft, uid, { label }) });

// ------------------------------------------------------------------ revision handling

test("REVISION: each answer replaces the saved checklist, so the next change is sent with the new number", () => {
  let state = editorReducer(loaded(), rename("docalpha", "Renamed"));
  assert.equal(isDirty(state), true);
  assert.equal(rules.buildSavePayload(state.saved.revision, state.draft).revision, 3);
  state = editorReducer(state, { type: "started", name: "save" });
  const answer = checklist({ revision: 4, draft: { ...stored(), items: stored().items.map((i) => (i.key === "docalpha" ? { ...i, label: "Renamed" } : i)) } });
  state = editorReducer(state, { type: "succeeded", checklist: answer, notice: "Draft saved." });
  assert.equal(state.saved.revision, 4);
  assert.equal(isDirty(state), false);
  assert.equal(state.notice, "Draft saved.");
});

test("REVISION: a conflict keeps the unsaved edits and stops every further change until a reload", () => {
  let state = editorReducer(loaded(), rename("docalpha", "My unsaved words"));
  state = editorReducer(state, { type: "started", name: "save" });
  const problem = rules.describeFailure({ status: 409, code: "CHECKLIST_REVISION_CONFLICT", message: "Someone else changed this checklist." });
  state = editorReducer(state, { type: "failed", problem });
  assert.equal(state.conflict, true);
  assert.equal(state.draft.items.find((i) => i.uid === "docalpha").label, "My unsaved words");
  assert.equal(isDirty(state), true);
  const allowed = allowedActions(state);
  assert.deepEqual([allowed.save, allowed.publish, allowed.unpublish, allowed.archive, allowed.restore, allowed.duplicate], [false, false, false, false, false, false]);
  assert.equal(allowed.edit, true, "the text can still be read and copied or edited");
  // A later ordinary failure does not clear it; a reload does.
  state = editorReducer(state, { type: "failed", problem: rules.describeFailure({ status: 500 }) });
  assert.equal(state.conflict, true);
  assert.equal(editorReducer(state, { type: "loading" }).conflict, false);
});

test("REVISION: any other failure keeps the edits too, and nothing can be edited while a request is under way", () => {
  let state = editorReducer(loaded(), rename("docalpha", "Kept"));
  const busy = editorReducer(state, { type: "started", name: "save" });
  assert.equal(editorReducer(busy, rename("docalpha", "Typed during the request")), busy);
  assert.equal(allowedActions(busy).edit, false);
  state = editorReducer(busy, { type: "failed", problem: rules.describeFailure({ status: 401 }) });
  assert.equal(state.draft.items.find((i) => i.uid === "docalpha").label, "Kept");
  assert.equal(allowedActions(state).save, true);
});

test("ACTIONS by state: unsaved edits block everything but save; archived only restores and duplicates", () => {
  const pick = (a) => Object.keys(a).filter((key) => a[key]);
  assert.deepEqual(pick(allowedActions(loaded())), ["edit", "publish", "archive", "duplicate"]);
  assert.deepEqual(pick(allowedActions(loaded({ state: "published" }))), ["edit", "publish", "unpublish", "archive", "duplicate"]);
  assert.deepEqual(pick(allowedActions(loaded({ state: "archived" }))), ["restore", "duplicate"]);
  assert.deepEqual(pick(allowedActions(editorReducer(loaded({ state: "published" }), rename("docalpha", "x")))), ["edit", "save"]);
  const archived = loaded({ state: "archived" });
  assert.equal(editorReducer(archived, rename("docalpha", "x")), archived);
  assert.deepEqual(pick(allowedActions(initialEditorState)), []);
});

// ------------------------------------------------------------------ order

test("ORDER: the page shows groups first, then the rest, and saves exactly what it shows", () => {
  const draft = rules.toEditorDraft(stored());
  assert.deepEqual(uids(draft), ["docalpha", "docbeta", "passport", "funds"]);
  assert.deepEqual(rules.sectionsOf(draft).map((s) => [s.group?.key ?? null, s.items.map((i) => i.uid)]), [["trip", ["docalpha", "docbeta"]], [null, ["passport", "funds"]]]);
});

test("ORDER: move up and down stay inside a section; the ends do not move", () => {
  const draft = rules.toEditorDraft(stored());
  assert.deepEqual(uids(rules.moveItem(draft, "docbeta", -1)), ["docbeta", "docalpha", "passport", "funds"]);
  assert.deepEqual(uids(rules.moveItem(draft, "passport", 1)), ["docalpha", "docbeta", "funds", "passport"]);
  assert.equal(rules.canMove(draft, "docalpha", -1), false);
  assert.equal(rules.canMove(draft, "docbeta", 1), false, "the last of its group does not move into the next section");
  assert.equal(rules.canMove(draft, "passport", -1), false);
  assert.equal(rules.moveItem(draft, "docalpha", -1), draft);
});

test("ORDER: changing group puts the document at the end of it; groups move; only an empty group can be removed", () => {
  const draft = rules.toEditorDraft(stored());
  assert.deepEqual(uids(rules.setItemGroup(draft, "passport", "trip")), ["docalpha", "docbeta", "passport", "funds"]);
  assert.equal(rules.setItemGroup(draft, "passport", "trip").items[2].group, "trip");
  assert.equal(rules.removeGroup(draft, "trip"), draft);
  const two = rules.addGroup(draft);
  assert.deepEqual(two.groups.map((g) => g.key), ["trip", "group"]);
  assert.deepEqual(rules.moveGroup(two, "group", -1).groups.map((g) => g.key), ["group", "trip"]);
  assert.equal(rules.moveGroup(two, "trip", -1), two);
  assert.equal(rules.removeGroup(two, "group").groups.length, 1);
  assert.equal(rules.addGroup(two).groups[2].key, "groupa");
  let many = draft;
  for (let i = 0; i < 20; i += 1) many = rules.addGroup(many);
  assert.equal(many.groups.length, rules.LIMITS.groups);
  assert.ok(many.groups.every((g) => /^[a-z]{1,30}$/.test(g.key)));
});

// ------------------------------------------------------------------ the save payload

test("PAYLOAD: only what an administrator chooses; a new document has no key; no server field is sent", () => {
  const draft = rules.addItem(rules.toEditorDraft(stored()), "trip");
  const payload = rules.buildSavePayload(7, draft);
  assert.deepEqual(Object.keys(payload), ["revision", "groups", "items"]);
  assert.equal(payload.revision, 7);
  const fields = ["label", "help", "required", "showWhen", "requiredWhen", "expiryNotice", "fileTypes", "maxFiles", "group", "archived"];
  assert.deepEqual(Object.keys(payload.items[0]), ["key", ...fields]);
  assert.deepEqual(Object.keys(payload.items[2]), fields, "the new document, at the end of its group");
  assert.equal(payload.items[2].group, "trip");
  for (const sent of payload.items) for (const never of ["uid", "system", "questionId", "number", "fileLabel", "order"]) assert.ok(!(never in sent), never);
});

test("PAYLOAD: the whole UK form comes out as it went in, conditions and all", () => {
  const form = checklistFromConfig(config);
  const payload = rules.buildSavePayload(1, rules.toEditorDraft(form));
  assert.equal(payload.items.length, 22);
  assert.deepEqual(payload.items.map((i) => i.key), form.items.map((i) => i.key));
  for (const [index, sent] of payload.items.entries()) {
    const was = form.items[index];
    for (const field of ["label", "help", "required", "showWhen", "requiredWhen", "fileTypes", "maxFiles"]) assert.deepEqual(sent[field], was[field], `${sent.key} ${field}`);
  }
});

test("NEW DOCUMENTS: unique page ids, removable until saved, and the 40 active limit", () => {
  let draft = rules.addItem(rules.addItem(rules.toEditorDraft(stored()), null), null);
  assert.deepEqual(uids(draft).slice(-2), ["new-1", "new-2"]);
  draft = rules.removeNewItem(draft, "new-1");
  assert.equal(uids(draft).includes("new-1"), false);
  assert.equal(rules.removeNewItem(draft, "docalpha").items.length, draft.items.length, "a saved document is never removed");
  for (let i = 0; i < 60; i += 1) draft = rules.addItem(draft, null);
  assert.equal(draft.items.filter((i) => !i.archived).length, rules.LIMITS.activeItems);
  assert.equal(rules.canAddItem(draft), false);
});

// ------------------------------------------------------------------ locked rules

test("LOCKED: passport and bank statement are fixed; PDF stays; other file types may go", () => {
  for (const key of ["passport", "funds"]) {
    const locks = rules.itemLocks(item(key, { system: true }));
    assert.deepEqual([locks.locked, locks.requiredFixed, locks.canArchive, locks.canRemove, locks.pdfFixed], [true, true, false, false, true], key);
    assert.match(locks.reason, /PDF/);
    assert.equal(rules.canToggleFileType(item(key, { system: true }), "pdf"), false);
    assert.deepEqual(rules.toggleFileType(item(key, { system: true }), "pdf"), ["pdf", "jpg", "png"]);
    assert.deepEqual(rules.toggleFileType(item(key, { system: true }), "jpg"), ["pdf", "png"]);
  }
});

test("LOCKED: all 22 documents of today's form are locked and can only be archived; others are free", () => {
  assert.equal(rules.FORM_SLOTS.size, 22);
  for (const key of rules.FORM_SLOTS) {
    const locks = rules.itemLocks({ key, system: false, required: "required" });
    assert.equal(locks.locked, true, key);
    assert.equal(locks.canRemove, false, key);
  }
  const ordinary = rules.itemLocks(item("hotels"));
  assert.deepEqual([ordinary.canArchive, ordinary.requiredFixed, ordinary.pdfFixed], [true, false, false]);
  const added = rules.itemLocks(item("docalpha"));
  assert.deepEqual([added.locked, added.reason, added.canArchive, added.canRemove], [false, "", true, false]);
  assert.equal(rules.itemLocks({ system: false, required: "required" }).canRemove, true, "never saved");
});

test("LOCKED: a conditional document keeps its condition; the last file type cannot be unticked", () => {
  assert.equal(rules.itemLocks(item("marriage", { required: "when", requiredWhen: ["married"] })).requiredFixed, true);
  assert.deepEqual(rules.conditionNotes({ showWhen: ["employed", "self_employed"], requiredWhen: ["married"] }), [
    "Asked for only when the applicant is: employed or self-employed.",
    "Required only when the applicant is: married or in a civil partnership.",
  ]);
  assert.equal(rules.canToggleFileType(item("docalpha", { fileTypes: ["png"] }), "png"), false);
  assert.deepEqual(rules.toggleFileType(item("docalpha", { fileTypes: ["png"] }), "pdf"), ["pdf", "png"]);
});

// ------------------------------------------------------------------ bands

test("BANDS: every one has words; status, required, optional, expiry, locked", () => {
  assert.deepEqual(["draft", "published", "archived"].map(rules.statusBand), [
    { text: "Draft", tone: "draft" },
    { text: "Published", tone: "published" },
    { text: "Archived", tone: "archived" },
  ]);
  const text = (i) => rules.itemBands(i).map((b) => b.text);
  assert.deepEqual(text(item("docalpha")), ["Required"]);
  assert.deepEqual(text(item("docalpha", { required: "optional", expiryNotice: { on: true, text: "x" } })), ["Optional", "Expiry check"]);
  assert.deepEqual(text(item("passport", { system: true })), ["Required", "Locked"]);
  assert.deepEqual(text(item("marriage", { required: "when", archived: true })), ["Required in some cases", "Locked", "Archived"]);
});

test("BANDS: a rounded rectangle (6px), never a pill", () => {
  const source = fs.readFileSync(path.join(SRC, "components/admin/document-requirements/Band.tsx"), "utf8");
  assert.match(source, /rounded-\[6px\]/);
  assert.doesNotMatch(source, /rounded-full/);
});

// ------------------------------------------------------------------ server errors

test("ERRORS: switched off, signed out, conflicts (also when the state moved on), limits and faults", () => {
  const kind = (f) => rules.describeFailure(f).kind;
  assert.deepEqual(rules.describeFailure({ status: 404, code: "FEATURE_CLOSED", closed: true }), { kind: "closed", text: "This feature is switched off.", details: [] });
  assert.equal(kind({ status: 401 }), "signedOut");
  for (const code of ["CHECKLIST_REVISION_CONFLICT", "CHECKLIST_ARCHIVED", "CHECKLIST_NOT_ARCHIVED", "CHECKLIST_NOT_PUBLISHED"]) {
    const problem = rules.describeFailure({ status: 409, code, message: "Server sentence." });
    assert.equal(problem.kind, "conflict", code);
    assert.match(problem.text, /Someone else changed this checklist\. Reload/);
  }
  assert.match(rules.describeFailure({ status: 0 }).text, /couldn't reach the server/);
  assert.match(rules.describeFailure({ status: 403 }).text, /permission/);
  assert.match(rules.describeFailure({ status: 429 }).text, /Too many requests/);
  assert.match(rules.describeFailure({ status: 503, code: "TRANSACTIONS_UNAVAILABLE" }).text, /setup problem/);
  assert.doesNotMatch(rules.describeFailure({ status: 500, message: "stack trace here" }).text, /stack/);
});

test("ERRORS: a refusal shows the server's own reason; schema problems name the document", () => {
  const reason = "Only the United Kingdom checklist can be published for now.";
  assert.deepEqual(rules.describeFailure({ status: 409, code: "CHECKLIST_COUNTRY_NOT_PUBLISHABLE", message: reason }), { kind: "error", text: reason, details: [] });
  assert.equal(rules.describeFailure({ status: 404, code: "CHECKLIST_NOT_FOUND", message: "This checklist does not exist." }).text, "This checklist does not exist.");
  const sent = rules.buildSavePayload(1, rules.toEditorDraft(stored()));
  const problem = rules.describeFailure(
    { status: 400, code: "CHECKLIST_INVALID_REQUEST", message: "body.items.1.label: Required", problems: ["body.items.1.label: Required", "body.groups.0.label: Required", "body.items.0.expiryNotice.text: Too long"] },
    sent
  );
  assert.equal(problem.text, "Some of the details are not accepted.");
  assert.deepEqual(problem.details, ["Document 2 (“Sample docbeta”), name: Required", "Group 1 (“Trip (sample)”), name: Required", "Document 1 (“Sample docalpha”), expiry notice: Too long"]);
  const two = rules.describeFailure({ status: 400, code: "CHECKLIST_DUPLICATE_LABEL", message: "Two items have the same label.", problems: ["Two items have the same label.", "Another problem."] });
  assert.deepEqual(two.details, ["Another problem."]);
});

// ------------------------------------------------------------------ list page and history

test("LIST: the seed button, versions, country search and visa type keys", () => {
  assert.equal(rules.needsUkSeed([]), true);
  assert.equal(rules.needsUkSeed([{ countryCode: "GB", visaTypeKey: "familyvisit" }, { countryCode: "IT", visaTypeKey: "tourist" }]), true);
  assert.equal(rules.needsUkSeed([{ countryCode: "GB", visaTypeKey: "tourist" }]), false);
  assert.equal(rules.versionText(null), "Not published yet");
  assert.equal(rules.versionText(2), "Version 2");
  const countries = [{ code: "AX", name: "Åland Islands" }, { code: "IT", name: "Italy" }, { code: "GB", name: "United Kingdom" }, { code: "UA", name: "Ukraine" }];
  assert.deepEqual(rules.searchCountries(countries, "aland").map((c) => c.code), ["AX"]);
  assert.deepEqual(rules.searchCountries(countries, "gb").map((c) => c.code), ["GB"]);
  assert.deepEqual(rules.searchCountries(countries, "u").map((c) => c.code), ["GB", "UA"]);
  assert.equal(rules.searchCountries(countries, "  ").length, 4);
  assert.deepEqual(rules.searchCountries(countries, "zzz"), []);
  assert.equal(rules.visaTypeKeyFrom("Family visit (short)", []), "familyvisitshort");
  assert.equal(rules.visaTypeKeyFrom("Tourist", ["tourist"]), "tourista");
  assert.equal(rules.visaTypeKeyFrom("سیاحتی", ["type"]), "typea");
  const long = rules.visaTypeKeyFrom("a".repeat(60), ["a".repeat(30)]);
  assert.match(long, /^[a-z]{30}$/);
  assert.notEqual(long, "a".repeat(30));
});

test("HISTORY: keys become the documents' names; a reorder is one line", () => {
  const names = new Map([["docalpha", "Sample alpha"], ["funds", "Bank statement"]]);
  assert.deepEqual(rules.historyDetail("save", "revision 1 to 2. added: docalpha. removed: gone. changed: funds (help, order); docalpha (order). groups changed", names), [
    "Added: “Sample alpha”",
    "Removed: a removed document",
    "Changed: “Bank statement” (help text)",
    "Groups changed",
    "Order changed",
  ]);
  assert.deepEqual(rules.historyDetail("save", "revision 1 to 2. no change", names), ["Saved with no change"]);
  assert.deepEqual(rules.historyDetail("restore", "back to published", names), ["Back to published"]);
  assert.deepEqual(rules.historyDetail("duplicate", "copied from GB/tourist (0123456789abcdef01234567)", names), ["copied from GB/tourist"]);
  assert.equal(rules.actionText("publish"), "Published");
});

// ------------------------------------------------------------------ permission, service, rendering

test("PERMISSION: administrators only", () => {
  for (const role of [1, "1", "admin"]) assert.equal(canAccess({ role }, "documentRequirements"), true);
  assert.equal(canAccess({ role: 0 }, "documentRequirements"), false);
  assert.equal(canAccess(null, "documentRequirements"), false);
  assert.equal(canAccess({ role: 1 }, "somethingElse"), false);
});

test("SERVICE: each change sends the revision to its own route; failures carry code, closed and problems", async () => {
  const calls = [];
  let answer = { status: 200, json: { data: { id: "c1" } } };
  const { module } = loadTsx("services/documentRequirementsService.ts", {
    mocks: {
      "./touristVisaService": {
        request: async (url, method, token, body) => {
          calls.push([method, url, body]);
          return answer;
        },
        isFeatureClosed: (status, json) => status === 404 && json?.code === "FEATURE_CLOSED",
      },
    },
  });
  const service = module.documentRequirementsService;
  for (const action of ["publish", "unpublish", "archive", "restore"]) await service[action]("t", "c1", 5);
  await service.saveDraft("t", "c1", { revision: 5, groups: [], items: [] });
  await service.duplicate("t", "c1", "IT", "visit");
  await service.seedUk("t");
  assert.deepEqual(calls, [
    ...["publish", "unpublish", "archive", "restore"].map((action) => ["POST", `/admin/checklists/c1/${action}`, { revision: 5 }]),
    ["PUT", "/admin/checklists/c1/draft", { revision: 5, groups: [], items: [] }],
    ["POST", "/admin/checklists/c1/duplicate", { countryCode: "IT", visaTypeKey: "visit" }],
    ["POST", "/admin/checklists/seed-uk", undefined],
  ]);

  answer = { status: 400, json: { code: "CHECKLIST_NOT_VALID", message: "Not valid.", problems: ["plain text", { message: "from an object" }, 7] } };
  await assert.rejects(service.list("t"), (error) => error.status === 400 && error.code === "CHECKLIST_NOT_VALID" && !error.closed && error.problems.join("|") === "plain text|from an object");
  answer = { status: 404, json: { code: "FEATURE_CLOSED", message: "Closed." } };
  await assert.rejects(service.list("t"), (error) => error.closed === true);
  answer = { status: 200, json: null };
  await assert.rejects(service.list("t"), (error) => error.status === 502);
});

const renderCard = (more) => {
  const { module } = loadTsx("components/admin/document-requirements/ItemCard.tsx");
  const draft = rules.toEditorDraft({ groups: [], items: [item("passport", { system: true, ...more })] });
  const noop = () => {};
  return renderToStaticMarkup(
    React.createElement(module.ItemCard, { item: draft.items[0], groups: [], open: true, editable: true, canMoveUp: false, canMoveDown: false, onToggle: noop, onChange: noop, onMove: noop, onGroup: noop, onRemove: noop })
  );
};

test("CARD: labels and help are plain text, never markup; the locked controls are disabled", () => {
  const html = renderCard({ label: '<img src=x onerror="alert(1)">', help: "<b>bold</b>" });
  assert.doesNotMatch(html, /<img|<b>/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, />Locked</);
  assert.match(html, /<input(?=[^>]*value="pdf")(?=[^>]*disabled)[^>]*>/);
  assert.doesNotMatch(html, /<input(?=[^>]*value="jpg")(?=[^>]*disabled)[^>]*>/);
  assert.match(html, /<fieldset disabled=""><legend[^>]*>The applicant must upload it/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Archive document</);
});

test("PLAIN TEXT: nothing on these pages renders HTML from a string", () => {
  const folders = ["components/admin/document-requirements", "app/admin/document-requirements", "app/admin/document-requirements/[id]"];
  const files = folders.flatMap((folder) => fs.readdirSync(path.join(SRC, folder)).filter((f) => f.endsWith(".tsx")).map((f) => path.join(SRC, folder, f)));
  assert.ok(files.length >= 10);
  for (const file of files) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /dangerouslySetInnerHTML|innerHTML/, file);
});
