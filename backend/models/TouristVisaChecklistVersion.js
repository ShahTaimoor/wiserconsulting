/**
 * A published version of a document checklist. Written once, never edited or removed by the application: a newer
 * version supersedes it. `sha256` is the fingerprint of its groups and items.
 */

const mongoose = require("mongoose");
const appendOnly = require("./appendOnly");
const { groupSchema, itemSchema } = require("./touristVisaChecklistSchemas");

const schema = new mongoose.Schema(
  {
    checklistId: { type: mongoose.Schema.Types.ObjectId, ref: "TouristVisaChecklist", required: true, immutable: true },
    version: { type: Number, required: true, immutable: true },
    groups: { type: [groupSchema], default: [] },
    items: { type: [itemSchema], default: [] },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    publishedAt: { type: Date, required: true, immutable: true },
    sha256: { type: String, required: true, immutable: true },
  },
  { versionKey: false, collection: "touristvisachecklistversions" }
);

schema.index({ checklistId: 1, version: 1 }, { unique: true });
schema.plugin(appendOnly, "A published checklist version cannot be changed or removed.");

module.exports = mongoose.model("TouristVisaChecklistVersion", schema);
