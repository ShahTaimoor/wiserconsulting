/**
 * Database access for document checklists, their versions, the visa types and the change log. No rules live here.
 * Every change and its change-log row are written in ONE transaction (the database must be a replica set, as for
 * the corrections of step 8f), so a change can never exist without its record.
 */

const mongoose = require("mongoose");
const TouristVisaVisaType = require("../models/TouristVisaVisaType");
const TouristVisaChecklist = require("../models/TouristVisaChecklist");
const TouristVisaChecklistVersion = require("../models/TouristVisaChecklistVersion");
const TouristVisaChecklistChange = require("../models/TouristVisaChecklistChange");
const { AppError } = require("../middleware/errorHandler");
const logger = require("../utils/logger");

class TouristVisaChecklistRepository {
  /** Runs `work(session)` in a transaction and resolves its result. The driver may run `work` again after a passing conflict. */
  async inTransaction(work) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } catch (error) {
      if (error && (error.codeName === "IllegalOperation" || /Transaction numbers are only allowed/.test(String(error.message)))) {
        logger.error("Tourist Visa checklists need a database that supports transactions");
        throw new AppError("Checklists need a database that supports transactions (a replica set).", 503, "TRANSACTIONS_UNAVAILABLE");
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  // Visa types
  listVisaTypes() {
    return TouristVisaVisaType.find().sort({ order: 1, key: 1 }).lean();
  }

  findVisaType(key, session = null) {
    return TouristVisaVisaType.findOne({ key }).session(session).lean();
  }

  async createVisaType(data, session) {
    const [row] = await TouristVisaVisaType.create([data], { session });
    return row.toObject();
  }

  updateVisaType(key, fields, session) {
    return TouristVisaVisaType.findOneAndUpdate({ key }, { $set: fields }, { new: true, session, runValidators: true }).lean();
  }

  // Checklists
  listChecklists() {
    return TouristVisaChecklist.find().sort({ countryCode: 1, visaTypeKey: 1 }).lean();
  }

  findChecklist(id, session = null) {
    return TouristVisaChecklist.findById(id).session(session).lean();
  }

  findChecklistByPair(countryCode, visaTypeKey, session = null) {
    return TouristVisaChecklist.findOne({ countryCode, visaTypeKey }).session(session).lean();
  }

  async createChecklist(data, session) {
    const [row] = await TouristVisaChecklist.create([data], { session });
    return row.toObject();
  }

  /** Changes a checklist only if it still matches `expected`; resolves the new row, or null when it no longer matches. */
  updateChecklist(id, expected, fields, session) {
    return TouristVisaChecklist.findOneAndUpdate({ ...expected, _id: id }, { $set: fields }, { new: true, session, runValidators: true }).lean();
  }

  // Versions
  async createVersion(data, session) {
    const [row] = await TouristVisaChecklistVersion.create([data], { session });
    return row.toObject();
  }

  listVersions(checklistId) {
    return TouristVisaChecklistVersion.find({ checklistId }, { version: 1, publishedBy: 1, publishedAt: 1, sha256: 1 })
      .sort({ version: -1 })
      .lean();
  }

  findVersion(checklistId, version, session = null) {
    return TouristVisaChecklistVersion.findOne({ checklistId, version }).session(session).lean();
  }

  /** The keys of every item that is in any published version of this checklist. */
  publishedKeys(checklistId, session = null) {
    return TouristVisaChecklistVersion.distinct("items.key", { checklistId }).session(session);
  }

  // Change log
  async addChange(data, session) {
    await TouristVisaChecklistChange.create([data], { session });
  }

  listChanges(checklistId, limit) {
    return TouristVisaChecklistChange.find({ checklistId })
      .sort({ at: -1, _id: -1 })
      .limit(limit)
      .populate("adminId", "name")
      .lean();
  }
}

module.exports = new TouristVisaChecklistRepository();
