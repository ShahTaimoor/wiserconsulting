/**
 * Tourist Visa visa type (document checklists). Our own key and label, nothing to do with other country or visa lists.
 * The key is fixed once made: checklists point at it. A type is archived, never deleted.
 */

const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, immutable: true, match: /^[a-z]+$/ },
    label: { type: String, required: true },
    order: { type: Number, required: true, default: 0 },
    archived: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, versionKey: false, collection: "touristvisavisatypes" }
);

module.exports = mongoose.model("TouristVisaVisaType", schema);
