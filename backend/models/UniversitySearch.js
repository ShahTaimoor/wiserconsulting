const mongoose = require("mongoose");

/** A student's marks that an admin chose to keep, so the search can be run again. Admin only. */
const universitySearchSchema = new mongoose.Schema(
  {
    studentName: { type: String, required: true, trim: true },
    criteria: { type: mongoose.Schema.Types.Mixed, required: true }, // checked by saveSearchSchema before it gets here
    eligibleCount: { type: Number, default: 0 },
    createdBy: { type: String, default: "" },
  },
  { timestamps: true },
);

universitySearchSchema.index({ createdAt: -1 });

module.exports = mongoose.model("UniversitySearch", universitySearchSchema);
