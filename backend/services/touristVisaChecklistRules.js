/**
 * The rules of a checklist's content that need no database: used when a draft is saved and again before it is published.
 */

const crypto = require("crypto");
const engine = require("../shared/tourist-visa/engine");
const { FILE_TYPES, SYSTEM_SLOTS, checklistFromConfig, composeConfig } = require("../shared/tourist-visa/checklist");
const { safeNamePart } = require("../shared/tourist-visa/documentNames");
const { CHECKLIST_LIMITS: MAX } = require("../config/touristVisaChecklists");
const TouristVisaChecklist = require("../models/TouristVisaChecklist");

const FIRST_NUMBER = TouristVisaChecklist.FIRST_GENERATED_NUMBER;
// Question ids of the form itself (the documents excepted: a checklist replaces them).
const FORM_QUESTION_IDS = new Set(engine.config.questions.filter((q) => q.type !== "FILE").map((q) => q.id));

/** The checklist of today's form. */
const formChecklist = () => checklistFromConfig(engine.config);

/** The document slots of today's form. Applications already hold files under these keys, so they count as published. */
const FORM_SLOTS = new Set(formChecklist().items.map((item) => item.key));

/** Two labels are the same when they differ only in case, spacing or compatible characters. */
const sameText = (text) => text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

const firstRepeat = (values) => {
  const seen = new Set();
  for (const value of values) {
    if (seen.has(value)) return value;
    seen.add(value);
  }
  return undefined;
};

/** A new slot key: lower-case letters, not one of `taken`. */
function newKey(taken) {
  let key;
  do {
    key = "doc";
    for (let i = 0; i < 10; i += 1) key += String.fromCharCode(97 + crypto.randomInt(26));
  } while (taken.has(key));
  return key;
}

/** The next free generated question id from `from` upwards: { questionId, number, next }. A number is never handed out twice. */
function newQuestionId(from, takenIds) {
  let n = Math.max(from, FIRST_NUMBER);
  while (takenIds.has(`q10_${n}`) || FORM_QUESTION_IDS.has(`q10_${n}`)) n += 1;
  return { questionId: `q10_${n}`, number: `10.${n}`, next: n + 1 };
}

/** What a new item's files are called: made from its label once, then fixed. `taken` holds lower-case labels. */
function newFileLabel(label, taken) {
  const base = safeNamePart(label) || "Document";
  let candidate = base;
  for (let i = 2; taken.has(candidate.toLowerCase()); i += 1) {
    const suffix = `-${i}`;
    candidate = `${base.slice(0, 60 - suffix.length).replace(/-+$/, "")}${suffix}`;
  }
  return candidate;
}

/** Every problem with a checklist's content, as { code, message }. Empty = fine. */
function contentProblems({ groups, items }) {
  const problems = [];
  const add = (code, message) => problems.push({ code, message });
  const active = items.filter((item) => !item.archived);

  if (groups.length > MAX.groups) add("CHECKLIST_TOO_MANY_GROUPS", `At most ${MAX.groups} groups.`);
  if (items.length > MAX.totalItems) add("CHECKLIST_TOO_MANY_ITEMS", `At most ${MAX.totalItems} items, archived ones included.`);
  if (active.length > MAX.activeItems) add("CHECKLIST_TOO_MANY_ITEMS", `At most ${MAX.activeItems} active items.`);

  if (firstRepeat(groups.map((g) => g.key)) !== undefined) add("CHECKLIST_DUPLICATE_GROUP", "Two groups have the same key.");
  if (firstRepeat(groups.map((g) => sameText(g.label))) !== undefined) add("CHECKLIST_DUPLICATE_GROUP", "Two groups have the same label.");
  if (firstRepeat(items.map((i) => i.key)) !== undefined) add("CHECKLIST_DUPLICATE_ITEM", "The same item is listed twice.");
  if (firstRepeat(items.map((i) => i.questionId)) !== undefined) add("CHECKLIST_DUPLICATE_ITEM", "Two items have the same question id.");
  if (firstRepeat(items.map((i) => i.fileLabel.toLowerCase())) !== undefined) add("CHECKLIST_DUPLICATE_FILE_LABEL", "Two items have the same file label.");
  const repeated = firstRepeat(active.map((i) => sameText(i.label)));
  if (repeated !== undefined) add("CHECKLIST_DUPLICATE_LABEL", `Two items have the same label: "${repeated}".`);

  const groupKeys = new Set(groups.map((g) => g.key));
  for (const item of items) {
    const name = `"${item.label}"`;
    if (item.group && !groupKeys.has(item.group)) add("CHECKLIST_UNKNOWN_GROUP", `${name} is in a group that does not exist.`);
    if ((item.required === "when") !== item.requiredWhen.length > 0) add("CHECKLIST_BAD_CONDITION", `${name}: choose conditions for "Required when", and only then.`);
    if (item.expiryNotice.on && !item.expiryNotice.text) add("CHECKLIST_EXPIRY_TEXT", `${name}: write the expiry notice or switch it off.`);
    if (!item.fileTypes.length || !item.fileTypes.every((type) => FILE_TYPES.includes(type))) add("CHECKLIST_FILE_TYPES", `${name}: choose from ${FILE_TYPES.join(", ")}.`);
    if (item.maxFiles < 1 || item.maxFiles > MAX.maxFiles) add("CHECKLIST_MAX_FILES", `${name}: from 1 to ${MAX.maxFiles} files.`);
  }

  for (const slot of SYSTEM_SLOTS) {
    const item = items.find((i) => i.key === slot);
    if (item && !item.fileTypes.includes("pdf")) add("CHECKLIST_SYSTEM_ITEM", `The ${slot} item must always accept PDF: other types may be added or removed.`);
    if (!item) {
      add("CHECKLIST_SYSTEM_ITEM", `The ${slot} item cannot be removed.`);
    } else if (item.archived || !item.system || item.required !== "required" || item.showWhen.length || item.requiredWhen.length) {
      add("CHECKLIST_SYSTEM_ITEM", `The ${slot} item is always asked for and always required: it cannot be archived, made optional or given a condition.`);
    }
  }
  return problems;
}

/** What the engine says about the form this checklist would make. Empty = valid. */
function engineProblems(checklist) {
  try {
    return engine.validateConfig(composeConfig(engine.config, checklist));
  } catch (error) {
    return [error.message];
  }
}

/** JSON with the keys of every object in order, so the same content always gives the same text. */
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

const fingerprint = ({ groups, items }) => crypto.createHash("sha256").update(stable({ groups, items })).digest("hex");

/** A short text for the change log: which items were added, removed or changed, by key. */
function describeSave(before, after) {
  const old = new Map(before.items.map((item) => [item.key, item]));
  const kept = new Set(after.items.map((item) => item.key));
  const added = after.items.filter((item) => !old.has(item.key)).map((item) => item.key);
  const removed = before.items.filter((item) => !kept.has(item.key)).map((item) => item.key);
  const changed = [];
  for (const item of after.items) {
    if (!old.has(item.key)) continue;
    const fields = Object.keys(item).filter((field) => stable(item[field]) !== stable(old.get(item.key)[field]));
    if (fields.length) changed.push(`${item.key} (${fields.join(", ")})`);
  }
  const parts = [];
  if (added.length) parts.push(`added: ${added.join(", ")}`);
  if (removed.length) parts.push(`removed: ${removed.join(", ")}`);
  if (changed.length) parts.push(`changed: ${changed.join("; ")}`);
  if (stable(before.groups) !== stable(after.groups)) parts.push("groups changed");
  return (parts.join(". ") || "no change").slice(0, 4000);
}

module.exports = {
  FORM_SLOTS,
  formChecklist,
  sameText,
  newKey,
  newQuestionId,
  newFileLabel,
  contentProblems,
  engineProblems,
  fingerprint,
  describeSave,
};
