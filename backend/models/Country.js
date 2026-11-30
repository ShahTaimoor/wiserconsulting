const mongoose = require("mongoose");

/** A country the consultancy offers visas for. Managed from the admin panel. */
const countrySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: "" }, // ISO 3166 two letters, e.g. "GB"
    description: { type: String, trim: true, default: "" },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

countrySchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

module.exports = mongoose.model("Country", countrySchema);
