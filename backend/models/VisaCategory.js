const mongoose = require("mongoose");

/** One kind of visa offered for a country, e.g. "Visit Visa" for the United Kingdom. */
const visaCategorySchema = new mongoose.Schema(
  {
    country: { type: mongoose.Schema.Types.ObjectId, ref: "Country", required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    processingTime: { type: String, trim: true, default: "" }, // free text, e.g. "3 weeks"
    fee: { type: String, trim: true, default: "" }, // free text, e.g. "GBP 127"
    requirements: { type: [String], default: [] },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

visaCategorySchema.index({ country: 1, name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

module.exports = mongoose.model("VisaCategory", visaCategorySchema);
