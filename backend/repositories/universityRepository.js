const University = require("../models/University");

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Letter case is ignored when asking whether two entries are the same university (see the index in the model).
const IGNORE_CASE = { locale: "en", strength: 2 };
const FIELDS = "-__v -createdAt -updatedAt";

class UniversityRepository {
  create(data) {
    return University.create(data);
  }
  /** `world` true: only the world-list entries (no requirements); false: the rest. */
  listFilter({ world = false, country = "", q = "" } = {}) {
    const filter = { requirementsUnknown: world ? true : { $ne: true } };
    if (country) filter.country = country;
    if (q) {
      const match = new RegExp(escapeRegex(q), "i");
      // The world list is searched by name only; the team's own list also by city and country.
      if (world) filter.name = match;
      else filter.$or = [{ name: match }, { city: match }, { country: match }];
    }
    return filter;
  }
  /** One page of the list. */
  findPage({ skip = 0, limit = 50, ...options }) {
    return University.find(this.listFilter(options), FIELDS).sort({ country: 1, name: 1 }).skip(skip).limit(limit).lean();
  }
  count(options) {
    return University.countDocuments(this.listFilter(options));
  }
  /** Every active university that has requirements. */
  findReady() {
    return University.find({ isActive: true, requirementsUnknown: { $ne: true } }, FIELDS).lean();
  }
  /** Active world-list entries, at most `limit`, with how many there are in all. */
  async findUnknown({ country = "", limit = 300 } = {}) {
    const filter = { isActive: true, requirementsUnknown: true };
    if (country) filter.country = new RegExp(`^${escapeRegex(country)}$`, "i");
    const [rows, total] = await Promise.all([University.find(filter, FIELDS).sort({ name: 1 }).limit(limit).lean(), University.countDocuments(filter)]);
    return { rows, total };
  }
  /** [{ _id: country, total, ready }] for every country in the list. */
  countries() {
    return University.aggregate([
      { $group: { _id: "$country", total: { $sum: 1 }, ready: { $sum: { $cond: [{ $eq: ["$requirementsUnknown", true] }, 0, 1] } } } },
      { $sort: { _id: 1 } },
    ]);
  }
  /** One query for the stored entries with any of these names: a Map of "name|country" (lower case) -> entry. */
  async findByNames(names) {
    const found = await University.find({ name: { $in: names } }, "name country requirementsUnknown").collation(IGNORE_CASE).lean();
    return new Map(found.map((entry) => [this.key(entry), entry]));
  }
  key({ name, country }) {
    return `${name}|${country}`.toLowerCase();
  }
  insertMany(rows) {
    return University.insertMany(rows, { ordered: false });
  }
  /** `inserts`: new entries; `updates`: [{ id, data }]. Sent to the database together. */
  async saveMany({ inserts = [], updates = [] }) {
    const operations = [
      ...inserts.map((document) => ({ insertOne: { document } })),
      ...updates.map(({ id, data }) => ({ updateOne: { filter: { _id: id }, update: { $set: data } } })),
    ];
    if (operations.length > 0) await University.bulkWrite(operations);
  }
  findByIds(ids) {
    return University.find({ _id: { $in: ids } }, FIELDS).lean();
  }
  findById(id) {
    return University.findById(id, FIELDS).lean();
  }
  /** Same name in the same country (letter case ignored). */
  findByNameCountry(name, country) {
    return University.findOne({ name, country }, "name country").collation(IGNORE_CASE).lean();
  }
  update(id, data) {
    return University.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  }
  remove(id) {
    return University.findByIdAndDelete(id);
  }
}

module.exports = new UniversityRepository();
