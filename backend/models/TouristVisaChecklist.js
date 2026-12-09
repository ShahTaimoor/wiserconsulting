/**
 * Tourist Visa document checklist: one per country (ISO code from shared/tourist-visa/countries.json) and visa type.
 * `draft` is what an administrator edits; what is published is copied into TouristVisaChecklistVersion and never edited.
 * `revision` moves with every change (save, publish, unpublish, archive,
 * restore); a change asked for with an old number is refused. `publishedVersion` is the number of the newest
 * published version, kept when the checklist is unpublished so numbers are never used twice. `stateBeforeArchive` is what
 * a restore goes back to. `nextQuestionNumber` is the
 * next free number of the generated question ids (q10_500 upwards); it only goes up.
 * Nothing on the client's side reads these yet.
 */

const mongoose = require("mongoose");
const { groupSchema, itemSchema } = require("./touristVisaChecklistSchemas");

const STATES = Object.freeze(["draft", "published", "archived"]);
const FIRST_GENERATED_NUMBER = 500;

const schema = new mongoose.Schema(
  {
    countryCode: { type: String, required: true, immutable: true, match: /^[A-Z]{2}$/ },
    visaTypeKey: { type: String, required: true, immutable: true, match: /^[a-z]+$/ },
    state: { type: String, required: true, enum: STATES, default: "draft" },
    draft: {
      groups: { type: [groupSchema], default: [] },
      items: { type: [itemSchema], default: [] },
    },
    stateBeforeArchive: { type: String, enum: ["draft", "published"], default: null },
    revision: { type: Number, required: true, default: 1 },
    publishedVersion: { type: Number, default: null },
    nextQuestionNumber: { type: Number, required: true, default: FIRST_GENERATED_NUMBER },
  },
  { timestamps: true, versionKey: false, collection: "touristvisachecklists" }
);

// One checklist per country and visa type, an archived one included.
schema.index({ countryCode: 1, visaTypeKey: 1 }, { unique: true });

schema.statics.STATES = STATES;
schema.statics.FIRST_GENERATED_NUMBER = FIRST_GENERATED_NUMBER;

module.exports = mongoose.model("TouristVisaChecklist", schema);
