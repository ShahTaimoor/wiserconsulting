const repository = require("../repositories/universityRepository");
const { TESTS, PAGE_SIZE, evaluate, matchUniversities, pageResults } = require("./universityMatching");
const { STARTER_UNIVERSITIES } = require("./universityStarterData");
const { getWorldRows } = require("./worldUniversitySource");
const ratesService = require("./touristVisaRatesService");
const { buildUniversityReport } = require("../utils/universityReportPdf");
const createTtlCache = require("../utils/ttlCache");
const { getPaginationParams } = require("../utils/pagination");
const { AppError } = require("../middleware/errorHandler");

// The country list, the counts and the universities the finder matches against. Emptied after every change.
const cache = createTtlCache(5 * 60 * 1000);

const REQUIREMENT_FIELDS = ["minFscPercent", ...Object.values(TESTS).map(([field]) => field)];
const hasRequirement = (data) => REQUIREMENT_FIELDS.some((field) => data[field] > 0);

/**
 * A world-list entry leaves the world list only when a requirement is filled in. Without one, nothing may mark it as
 * "requirements known", or it would be shown as open to every student.
 */
function changesFor(existing, data) {
  const changes = { ...data };
  if (hasRequirement(changes)) changes.requirementsUnknown = false;
  else if (existing.requirementsUnknown && changes.requirementsUnknown === false) delete changes.requirementsUnknown;
  return changes;
}

/** Exchange rates for a budget, or none when no budget was given or the rates cannot be had (the answer then says so). */
async function ratesFor({ maxBudget }) {
  if (!maxBudget) return { rates: undefined, ratesUnavailable: false };
  try {
    return { rates: (await ratesService.get()).rates, ratesUnavailable: false };
  } catch {
    return { rates: undefined, ratesUnavailable: true };
  }
}

class UniversityService {
  /** One page (50) of the list: `world` "true" gives the world-list entries, otherwise the ones with requirements. */
  async getAll({ world = "false", country = "", q = "", page = 1 } = {}) {
    const options = { world: world === "true", country, q };
    const { skip, limit } = getPaginationParams({ query: { page, limit: PAGE_SIZE } });
    const count = () => repository.count(options);
    // A count for a search text is not kept: there is no end to the texts that can be typed.
    const [rows, total] = await Promise.all([repository.findPage({ ...options, skip, limit }), q ? count() : cache.get(`count:${world}:${country}`, count)]);
    return { rows, total, page, pageSize: limit };
  }

  countries() {
    return cache.get("countries", async () => (await repository.countries()).map((row) => ({ country: row._id, total: row.total, ready: row.ready })));
  }

  async create(data) {
    if (await repository.findByNameCountry(data.name, data.country)) {
      throw new AppError("This university is already in the list", 409);
    }
    const created = await repository.create(hasRequirement(data) ? { ...data, requirementsUnknown: false } : data);
    cache.clear();
    return created;
  }

  async update(id, data) {
    const existing = await repository.findById(id);
    if (!existing) throw new AppError("University not found", 404);
    if (data.name !== undefined || data.country !== undefined) {
      const same = await repository.findByNameCountry(data.name ?? existing.name, data.country ?? existing.country);
      if (same && String(same._id) !== String(existing._id)) throw new AppError("This university is already in the list", 409);
    }
    const updated = await repository.update(id, changesFor(existing, data));
    if (!updated) throw new AppError("University not found", 404);
    cache.clear();
    return updated;
  }

  async remove(id) {
    const removed = await repository.remove(id);
    if (!removed) throw new AppError("University not found", 404);
    cache.clear();
  }

  /** Rows from a spreadsheet: a university already in the list (same name and country) is updated, the rest are added. */
  async importRows(rows) {
    const stored = await repository.findByNames(rows.map((row) => row.name));
    const inserts = new Map();
    const updates = new Map();
    let repeated = 0;
    for (const row of rows) {
      const key = repository.key(row);
      const existing = stored.get(key);
      if (existing) {
        updates.set(key, { id: existing._id, data: { ...updates.get(key)?.data, ...changesFor(existing, row) } });
        repeated += 1;
      } else if (inserts.has(key)) {
        Object.assign(inserts.get(key), row);
        repeated += 1;
      } else {
        inserts.set(key, { ...row });
      }
    }
    try {
      await repository.saveMany({ inserts: [...inserts.values()], updates: [...updates.values()] });
    } finally {
      cache.clear();
    }
    return { added: inserts.size, updated: repeated };
  }

  /**
   * The built-in starter list, a part at a time so the page can show how far it has got. A new one is added; one that is only
   * known from the world list gets the starter estimates; anything that already has requirements is not touched.
   */
  async loadStarter({ offset = 0, limit = 40 } = {}) {
    const total = STARTER_UNIVERSITIES.length;
    const start = Math.min(offset, total);
    const end = Math.min(total, start + Math.min(limit, 100));
    const part = STARTER_UNIVERSITIES.slice(start, end);
    const stored = await repository.findByNames(part.map((row) => row.name));
    const inserts = [];
    const updates = [];
    for (const row of part) {
      const existing = stored.get(repository.key(row));
      if (!existing) inserts.push(row);
      else if (existing.requirementsUnknown) updates.push({ id: existing._id, data: { ...row, requirementsUnknown: false } });
    }
    try {
      await repository.saveMany({ inserts, updates });
    } finally {
      cache.clear();
    }
    return { added: inserts.length, updated: updates.length, skipped: part.length - inserts.length - updates.length, total, next: end, done: end >= total };
  }

  /** The world list, a part at a time (so the page can show progress). Only the ones not already stored are added. */
  async loadWorld({ offset = 0, limit = 500 } = {}) {
    const rows = await getWorldRows();
    const total = rows.length;
    const start = Math.min(offset, total);
    const end = Math.min(total, start + limit);
    const part = rows.slice(start, end);
    const stored = await repository.findByNames(part.map((row) => row.name));
    const fresh = part.filter((row) => !stored.has(repository.key(row)));
    if (fresh.length > 0) {
      try {
        await repository.insertMany(fresh);
      } finally {
        cache.clear();
      }
    }
    return { added: fresh.length, skipped: part.length - fresh.length, total, next: end, done: end >= total };
  }

  /** The student's marks are used for this answer only; they are not stored. */
  async match({ includeNotEligible, includeUnknown, status, page, ...student }) {
    const ready = await cache.get("ready", () => repository.findReady());
    const unknown = includeUnknown ? await repository.findUnknown({ country: student.country }) : { rows: [], total: 0 };
    const { rates, ratesUnavailable } = await ratesFor(student);
    const results = matchUniversities([...ready, ...unknown.rows], student, { includeNotEligible, includeUnknown, rates });
    return { ...pageResults(results, { status, page }), unknownTotal: unknown.total, unknownShown: unknown.rows.length, ratesUnavailable };
  }

  /** A PDF of the universities the admin picked, in the order picked. The student's details go into the file and nowhere else. */
  async report({ ids, studentName, ...student }) {
    const found = new Map((await repository.findByIds(ids)).map((entry) => [String(entry._id), entry]));
    const picked = [...new Set(ids)].map((id) => found.get(id)).filter(Boolean);
    if (picked.length === 0) throw new AppError("University not found", 404);
    const { rates } = await ratesFor(student);
    return buildUniversityReport({ studentName, student, results: picked.map((entry) => evaluate(entry, student, rates)) });
  }
}

module.exports = new UniversityService();
module.exports.changesFor = changesFor;
module.exports.clearCache = () => cache.clear();
