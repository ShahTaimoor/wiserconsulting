const mongoose = require("mongoose");

/** A text document written in the admin panel. The country and visa category are optional. */
const adminDocumentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    content: { type: String, default: "" }, // plain text; it is never rendered as HTML
    country: { type: mongoose.Schema.Types.ObjectId, ref: "Country", default: null },
    visaCategory: { type: mongoose.Schema.Types.ObjectId, ref: "VisaCategory", default: null },
  },
  { timestamps: true },
);

adminDocumentSchema.index({ updatedAt: -1 });
adminDocumentSchema.index({ country: 1 });
adminDocumentSchema.index({ visaCategory: 1 });

module.exports = mongoose.model("AdminDocument", adminDocumentSchema);
