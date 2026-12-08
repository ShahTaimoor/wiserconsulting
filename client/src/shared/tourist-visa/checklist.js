'use strict';

// Canonical source: shared/tourist-visa/. Run `node scripts/sync-shared.js` after changing this file.
//
// Document checklists as data (nothing in the app uses this yet). A checklist is { groups: [{ key, label }], items: [...] }, where one item is
// one document slot. checklistFromConfig reads the FILE questions of a form config into that shape; composeConfig puts the items of a
// checklist back into a config as FILE questions, so that everything that already reads a config (upload rules, submit checks, review) can
// read a checklist too. Pure: no I/O, no clock, no server code, and the config given in is never changed.
//
// Item:
//   key           the slot id (lower-case letters). Files are stored under it, so it is never renamed or used again.
//   questionId    the id of the FILE question
//   number        the number of the FILE question
//   label, help   what the applicant reads
//   fileLabel     what the files of this slot are called in a file name
//   required      'required' | 'optional' | 'when' (needed only while requiredWhen is met)
//   showWhen      preset names (below), any of them; [] = always on the applicant's list
//   requiredWhen  preset names, any of them; only with required 'when'
//   expiryNotice  { on, text }
//   fileTypes     which of FILE_TYPES this slot takes: at least one, and nothing else
//   maxFiles      how many files the slot may hold
//   group         the key of a group, or null
//   order         the position in the list
//   archived      true = left out of the composed config
//   system        true = an admin may not remove this item

const { slotFileLabel } = require('./documentNames');

/** The section every document question belongs to. */
const DOCUMENTS_SECTION = '10D';

/** The only file types the server can check from a file's first bytes. */
const FILE_TYPES = Object.freeze(['pdf', 'jpg', 'png']);

/** The slots every checklist keeps. */
const SYSTEM_SLOTS = Object.freeze(['passport', 'funds']);

const REQUIRED_VALUES = Object.freeze(['required', 'optional', 'when']);

/** The only conditions a document may have, each written exactly as the form writes it. */
const PRESETS = Object.freeze({
  married: () => ({ q: 'q2_13', in: ['married', 'civil_partnership'] }),
  has_children: () => ({ q: 'q4_7', eq: true }),
  employed: () => ({ q: 'q5_1', eq: 'employed' }),
  self_employed: () => ({ q: 'q5_1', eq: 'self_employed' }),
  someone_pays: () => ({ q: 'q6_5', eq: true }),
});

const PRESET_NAMES = Object.freeze(Object.keys(PRESETS));

/** Preset names -> the condition of a question: one name is the condition itself, several are "any of". */
function conditionOf(names) {
  const parts = names.map((name) => {
    if (!Object.prototype.hasOwnProperty.call(PRESETS, name)) throw new Error(`checklist: unknown condition preset ${name}`);
    return PRESETS[name]();
  });
  return parts.length === 1 ? parts[0] : { any: parts };
}

/** A condition of a question -> preset names. Throws for any condition that is not made of presets, so nothing is lost without notice. */
function presetsOf(condition, where) {
  if (condition === undefined) return [];
  const parts = condition && Array.isArray(condition.any) && Object.keys(condition).length === 1 ? condition.any : [condition];
  return parts.map((part) => {
    const text = JSON.stringify(part);
    const name = PRESET_NAMES.find((candidate) => JSON.stringify(PRESETS[candidate]()) === text);
    if (!name) throw new Error(`checklist: ${where} uses a condition that is not a preset: ${text}`);
    return name;
  });
}

/** One FILE question -> one item. */
function itemOf(question, order) {
  const where = `question ${question.id}`;
  if (question.section !== DOCUMENTS_SECTION) throw new Error(`checklist: ${where} is a document outside section ${DOCUMENTS_SECTION}`);
  let required = question.required === false ? 'optional' : 'required';
  if (question.requiredWhen !== undefined) required = 'when';
  return {
    key: question.slot,
    questionId: question.id,
    number: question.number,
    label: question.label,
    help: question.help || '',
    fileLabel: slotFileLabel(question.slot),
    required,
    showWhen: presetsOf(question.showWhen, `${where}.showWhen`),
    requiredWhen: presetsOf(question.requiredWhen, `${where}.requiredWhen`),
    expiryNotice: { on: false, text: '' },
    fileTypes: [...FILE_TYPES],
    maxFiles: question.maxFiles,
    group: null,
    order,
    archived: false,
    system: SYSTEM_SLOTS.includes(question.slot),
  };
}

/** The checklist of a form config: one item per FILE question, in the order of the form. */
function checklistFromConfig(cfg) {
  return { groups: [], items: cfg.questions.filter((q) => q.type === 'FILE').map((q, index) => itemOf(q, index)) };
}

/**
 * One item -> one FILE question, its keys in the order questions.json writes them. What the form has no word for yet (a heading, an expiry
 * notice, fewer file types, a file name label of its own) is added only when the item has it.
 */
function questionOf(item, groupLabels) {
  if (!REQUIRED_VALUES.includes(item.required)) throw new Error(`checklist: item ${item.key} has an unknown "required" value`);
  if (item.required === 'when' && !(item.requiredWhen && item.requiredWhen.length)) throw new Error(`checklist: item ${item.key} is required "when" with no condition`);
  if (!Array.isArray(item.fileTypes) || item.fileTypes.length === 0) throw new Error(`checklist: item ${item.key} needs a non-empty list of file types`);
  const unsupported = item.fileTypes.filter((type) => !FILE_TYPES.includes(type));
  if (unsupported.length) throw new Error(`checklist: item ${item.key} has an unsupported file type: ${unsupported.join(', ')}`);
  const question = {
    id: item.questionId,
    number: item.number,
    section: DOCUMENTS_SECTION,
    label: item.label,
    type: 'FILE',
    slot: item.key,
    maxFiles: item.maxFiles,
  };
  if (item.showWhen && item.showWhen.length) question.showWhen = conditionOf(item.showWhen);
  question.required = item.required === 'required';
  if (item.required === 'when') question.requiredWhen = conditionOf(item.requiredWhen);
  if (item.help) question.help = item.help;
  if (item.group) {
    if (!groupLabels.has(item.group)) throw new Error(`checklist: item ${item.key} is in a group that does not exist`);
    question.docGroup = groupLabels.get(item.group);
  }
  if (item.expiryNotice && item.expiryNotice.on) question.expiryNotice = { on: true, text: item.expiryNotice.text };
  if (!FILE_TYPES.every((type) => item.fileTypes.includes(type))) question.fileTypes = FILE_TYPES.filter((type) => item.fileTypes.includes(type));
  if (item.fileLabel && item.fileLabel !== slotFileLabel(item.key)) question.fileLabel = item.fileLabel;
  return question;
}

/**
 * A new config: `base` with its FILE questions replaced by the checklist's items (archived ones left out, sorted by `order`), where the
 * documents stand in `base`. Everything else of `base` is kept as it is. The result is not validated here: use engine.validateConfig.
 *
 * `overlay` (wording for other countries) is not supported yet; giving one is an error, so that it can never be ignored without notice.
 * A missing checklist is an error too: the caller decides what an application without one is shown.
 */
function composeConfig(base, checklist, overlay) {
  if (overlay !== undefined && overlay !== null) throw new Error('checklist: a country overlay is not supported yet');
  if (!checklist || !Array.isArray(checklist.items)) throw new Error('checklist: composeConfig needs a checklist with items');
  const groupLabels = new Map((checklist.groups || []).map((group) => [group.key, group.label]));
  const documents = checklist.items
    .filter((item) => !item.archived)
    .sort((a, b) => a.order - b.order)
    .map((item) => questionOf(item, groupLabels));

  const first = base.questions.findIndex((q) => q.type === 'FILE');
  const others = base.questions.filter((q) => q.type !== 'FILE');
  const at = first === -1 ? others.length : first;
  return { ...base, questions: [...others.slice(0, at), ...documents, ...others.slice(at)] };
}

module.exports = { DOCUMENTS_SECTION, FILE_TYPES, SYSTEM_SLOTS, REQUIRED_VALUES, PRESET_NAMES, checklistFromConfig, composeConfig };
