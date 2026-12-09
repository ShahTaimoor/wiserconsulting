/**
 * The change log of document checklists and visa types: who did what, and when. Append only. It is separate from
 * TouristVisaAudit, which is about applications.
 */

const mongoose = require("mongoose");
const appendOnly = require("./appendOnly");

const ACTIONS = Object.freeze([
  "visa_type_create",
  "visa_type_update",
  "create",
  "seed",
  "save",
  "publish",
  "unpublish",
  "archive",
  "restore",
  "duplicate",
]);

const schema = new mongoose.Schema(
  {
    // Null for a change to a visa type, which belongs to no checklist.
    checklistId: { type: mongoose.Schema.Types.ObjectId, ref: "TouristVisaChecklist", default: null, immutable: true },
    countryCode: { type: String, default: null, immutable: true },
    visaTypeKey: { type: String, required: true, immutable: true },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    action: { type: String, required: true, enum: ACTIONS, immutable: true },
    at: { type: Date, required: true, immutable: true },
    summary: { type: String, default: "", immutable: true },
  },
  { versionKey: false, collection: "touristvisachecklistchanges" }
);

schema.index({ checklistId: 1, at: -1 });
schema.plugin(appendOnly, "The checklist change log cannot be changed or removed.");

schema.statics.ACTIONS = ACTIONS;

module.exports = mongoose.model("TouristVisaChecklistChange", schema);
