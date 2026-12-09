/**
 * The shapes shared by a checklist's draft and its published versions. One item is one document slot, with the field names of
 * shared/tourist-visa/checklist.js, so a stored checklist can be given to composeConfig as it is.
 */

const mongoose = require("mongoose");

const groupSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    questionId: { type: String, required: true },
    number: { type: String, required: true },
    label: { type: String, required: true },
    help: { type: String, default: "" },
    fileLabel: { type: String, required: true },
    required: { type: String, required: true, enum: ["required", "optional", "when"] },
    showWhen: { type: [String], default: [] },
    requiredWhen: { type: [String], default: [] },
    // Written as nested paths, not as a schema of its own: "on" is a reserved name for a top-level path.
    expiryNotice: {
      on: { type: Boolean, default: false },
      text: { type: String, default: "" },
    },
    fileTypes: { type: [String], required: true },
    maxFiles: { type: Number, required: true },
    group: { type: String, default: null },
    order: { type: Number, required: true },
    archived: { type: Boolean, default: false },
    system: { type: Boolean, default: false },
  },
  { _id: false }
);

module.exports = { groupSchema, itemSchema };
