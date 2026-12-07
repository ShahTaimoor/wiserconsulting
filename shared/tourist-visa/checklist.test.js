'use strict';

// Document checklists (nothing in the app uses checklist.js yet). Tests 1 and 2 are the two proofs about today's form:
//   1. the checklist read from the form rebuilds the form exactly;
//   2. the seeded keys are the 22 slot ids files are already stored under.
// The rest is what a checklist may hold that today's form does not, and what is refused. Everything made up here is invented for the test.

const test = require('node:test');
const assert = require('node:assert/strict');

const engine = require('./engine');
const rawConfig = require('./questions.json');
const { checklistFromConfig, composeConfig } = require('./checklist');

test('1: composeConfig(base, checklistFromConfig(base)) is deep-equal to base', () => {
  // The config the app uses (with the "Other" companions) and the file as it is written.
  for (const base of [engine.config, rawConfig]) {
    const before = JSON.stringify(base);
    const checklist = checklistFromConfig(base);
    // A checklist will be stored as plain data, so it goes through JSON first.
    const stored = JSON.parse(JSON.stringify(checklist));

    const composed = composeConfig(base, stored);
    assert.deepStrictEqual(composed, base);
    // The same text too (the same key order), so a snapshot of it would have the same fingerprint.
    assert.equal(JSON.stringify(composed), before);
    assert.equal(JSON.stringify(base), before, 'base is not changed');

    // The documents really are rebuilt from the checklist, not carried over from base.
    const withoutDocuments = { ...base, questions: base.questions.filter((q) => q.type !== 'FILE') };
    assert.equal(withoutDocuments.questions.length, base.questions.length - 22);
    assert.deepStrictEqual(composeConfig(withoutDocuments, stored), base);
  }

  // What the app reads from the documents is the same: ids, numbers, order, conditions and limits.
  const composed = composeConfig(engine.config, checklistFromConfig(engine.config));
  const facts = (cfg) => engine.getFileQuestions(cfg).map((q) => [q.slot, q.id, q.number, q.maxFiles, q.required, q.showWhen, q.requiredWhen]);
  assert.deepStrictEqual(facts(composed), facts(engine.config));
  assert.deepStrictEqual(composed.limits, engine.config.limits);
  assert.deepEqual(engine.validateConfig(composed), []);
});

test('2: the 22 seeded keys are the slot ids of today, in the order of the form', () => {
  // Written out on purpose: files are stored under these ids, so a change here must be a decision, never a side effect.
  const SLOTS = [
    'hotels', 'flight', 'marriage', 'familyspouse', 'familyparents', 'formb', 'school', 'businessreg', 'chambercard', 'appointment', 'confirmation',
    'noc', 'salary', 'taxpayer', 'funds', 'businessbank', 'property', 'passport', 'oldpassports', 'nic', 'sponsorship', 'other',
  ];
  assert.equal(SLOTS.length, 22);
  assert.deepStrictEqual(checklistFromConfig(engine.config).items.map((item) => item.key), SLOTS);
});

// ---------------------------------------------------------------------------
// Beyond today's form
// ---------------------------------------------------------------------------

/** Today's checklist, a fresh copy each time. */
const seeded = () => checklistFromConfig(engine.config);

/** A made-up item, the same as today's form in every optional way. `n` is its number in the range for new items. */
const madeUpItem = (changes = {}, n = 501) => ({
  key: 'sampleletter',
  questionId: `q10_${n}`,
  number: `10.${n}`,
  label: 'Sample letter',
  help: 'A made-up document for the test.',
  fileLabel: 'Document',
  required: 'required',
  showWhen: [],
  requiredWhen: [],
  expiryNotice: { on: false, text: '' },
  fileTypes: ['pdf', 'jpg', 'png'],
  maxFiles: 2,
  group: null,
  order: 100,
  archived: false,
  system: false,
  ...changes,
});

/** Today's checklist plus made-up items (and groups). */
const withItems = (items, groups = []) => {
  const checklist = seeded();
  return { groups, items: [...checklist.items, ...items] };
};

const documentsOf = (checklist) => engine.getFileQuestions(composeConfig(engine.config, checklist));
const documentOf = (checklist, slot) => documentsOf(checklist).find((q) => q.slot === slot);
const EXTRA_PROPERTIES = ['docGroup', 'expiryNotice', 'fileTypes', 'fileLabel'];
const extrasOf = (question) => EXTRA_PROPERTIES.filter((name) => name in question);
const problemsOf = (checklist) => engine.validateConfig(composeConfig(engine.config, checklist));

test('archived items are left out of the composed config, and the checklist keeps them', () => {
  const checklist = withItems([madeUpItem({ archived: true })]);
  checklist.items.find((item) => item.key === 'hotels').archived = true;

  const slots = documentsOf(checklist).map((q) => q.slot);
  assert.equal(slots.length, 21);
  assert.ok(!slots.includes('hotels') && !slots.includes('sampleletter'));
  assert.equal(checklist.items.length, 23, 'the checklist given in is not changed');
  assert.deepEqual(problemsOf(checklist), []);
});

test('documents follow "order", not the place of the item in the list', () => {
  const checklist = withItems([madeUpItem({ order: -1 })]);
  const before = checklist.items.map((item) => item.key);

  const slots = documentsOf(checklist).map((q) => q.slot);
  assert.equal(slots[0], 'sampleletter');
  assert.equal(slots[1], 'hotels');
  assert.deepEqual(checklist.items.map((item) => item.key), before, 'the list given in is not re-sorted');
});

test('extra properties appear on a question only when an item differs from today\'s form', () => {
  // None of today's 22 items has one.
  for (const q of documentsOf(seeded())) assert.deepEqual(extrasOf(q), [], q.slot);

  // A new item that differs in nothing has none either (the order of the file types does not matter, and a notice that is off is not one).
  const plain = madeUpItem({ fileTypes: ['png', 'pdf', 'jpg'], expiryNotice: { on: false, text: 'Not shown' } });
  assert.deepEqual(extrasOf(documentOf(withItems([plain]), 'sampleletter')), []);
});

test('a group gives its heading to its items only', () => {
  const checklist = withItems([madeUpItem({ group: 'trip' })], [{ key: 'trip', label: 'Your trip' }]);

  const question = documentOf(checklist, 'sampleletter');
  assert.equal(question.docGroup, 'Your trip');
  assert.deepEqual(extrasOf(question), ['docGroup']);
  assert.ok(!('group' in question), 'the engine keeps "group" for repeating questions');
  assert.deepEqual(extrasOf(documentOf(checklist, 'passport')), []);
  assert.deepEqual(problemsOf(checklist), []);
});

test('an expiry notice that is on is carried with its text', () => {
  const checklist = withItems([madeUpItem({ expiryNotice: { on: true, text: 'Check the date on this letter.' } })]);

  const question = documentOf(checklist, 'sampleletter');
  assert.deepStrictEqual(question.expiryNotice, { on: true, text: 'Check the date on this letter.' });
  assert.deepEqual(extrasOf(question), ['expiryNotice']);
  assert.deepEqual(problemsOf(checklist), []);
});

test('narrower file types are carried per item, in one fixed order', () => {
  const checklist = withItems([
    madeUpItem({ fileTypes: ['pdf'] }),
    madeUpItem({ key: 'samplephoto', fileTypes: ['png', 'jpg'] }, 502),
  ]);

  assert.deepStrictEqual(documentOf(checklist, 'sampleletter').fileTypes, ['pdf']);
  assert.deepStrictEqual(documentOf(checklist, 'samplephoto').fileTypes, ['jpg', 'png']);
  assert.deepEqual(extrasOf(documentOf(checklist, 'sampleletter')), ['fileTypes']);
  assert.deepEqual(extrasOf(documentOf(checklist, 'passport')), []);
  assert.deepEqual(problemsOf(checklist), []);
});

test('a file label of its own is carried, for a new item and for a changed one of today', () => {
  const checklist = withItems([madeUpItem({ fileLabel: 'Sample-Letter' })]);
  checklist.items.find((item) => item.key === 'passport').fileLabel = 'Travel-Passport';

  assert.equal(documentOf(checklist, 'sampleletter').fileLabel, 'Sample-Letter');
  assert.equal(documentOf(checklist, 'passport').fileLabel, 'Travel-Passport');
  assert.deepEqual(extrasOf(documentOf(checklist, 'passport')), ['fileLabel']);
  assert.deepEqual(extrasOf(documentOf(checklist, 'funds')), []);
  assert.deepEqual(problemsOf(checklist), []);
});

test('conditions are lists of preset names, "any of": one is the condition itself, several become "any"', () => {
  const item = madeUpItem({ required: 'when', showWhen: ['employed', 'self_employed'], requiredWhen: ['someone_pays'] });
  const checklist = withItems([item]);

  const question = documentOf(checklist, 'sampleletter');
  assert.deepStrictEqual(question.showWhen, { any: [{ q: 'q5_1', eq: 'employed' }, { q: 'q5_1', eq: 'self_employed' }] });
  assert.deepStrictEqual(question.requiredWhen, { q: 'q6_5', eq: true });
  assert.equal(question.required, false);
  assert.deepEqual(problemsOf(checklist), []);

  // The engine reads them: either answer shows the document, and it is needed only when someone else pays.
  const cfg = composeConfig(engine.config, checklist);
  const shown = (answers) => engine.getVisibleFileQuestions(cfg, answers).some((q) => q.slot === 'sampleletter');
  assert.equal(shown({ q5_1: 'employed' }), true);
  assert.equal(shown({ q5_1: 'self_employed' }), true);
  assert.equal(shown({}), false);
  assert.equal(engine.isFileRequired(cfg, question, { q6_5: true }), true);
  assert.equal(engine.isFileRequired(cfg, question, { q6_5: false }), false);

  // And back: a composed config reads into the same preset lists.
  const again = checklistFromConfig(cfg).items.find((i) => i.key === 'sampleletter');
  assert.deepStrictEqual([again.showWhen, again.requiredWhen, again.required], [['employed', 'self_employed'], ['someone_pays'], 'when']);
});

test('refused: no checklist', () => {
  for (const missing of [undefined, null, {}, { items: 'none' }]) {
    assert.throws(() => composeConfig(engine.config, missing), /needs a checklist with items/);
  }
});

test('refused: a country overlay, until it is supported', () => {
  for (const overlay of [{}, { hide: ['q2_30'] }, 'IT', false]) {
    assert.throws(() => composeConfig(engine.config, seeded(), overlay), /overlay is not supported yet/);
  }
  assert.doesNotThrow(() => composeConfig(engine.config, seeded(), null));
});

test('refused: an unknown condition preset, in either list', () => {
  for (const changes of [{ showWhen: ['retired'] }, { required: 'when', requiredWhen: ['married', 'retired'] }, { showWhen: ['constructor'] }]) {
    assert.throws(() => composeConfig(engine.config, withItems([madeUpItem(changes)])), /unknown condition preset/);
  }
});

test('refused: an unknown "required" value, "when" with no condition, a group that does not exist', () => {
  const refused = (changes, message) => assert.throws(() => composeConfig(engine.config, withItems([madeUpItem(changes)])), message);
  refused({ required: 'maybe' }, /unknown "required" value/);
  refused({ required: 'when', requiredWhen: [] }, /with no condition/);
  refused({ group: 'gone' }, /group that does not exist/);
});

test('refused: a file type that is not supported, alone or beside a supported one', () => {
  const refused = (fileTypes, message) => assert.throws(() => composeConfig(engine.config, withItems([madeUpItem({ fileTypes })])), message);
  refused(['docx'], /item sampleletter has an unsupported file type: docx/);
  refused(['pdf', 'docx'], /item sampleletter has an unsupported file type: docx/);
  refused(['pdf', 'jpg', 'png', 'gif'], /unsupported file type: gif/);
  refused(['PDF'], /unsupported file type: PDF/);
});

test('refused: an empty or missing list of file types', () => {
  for (const fileTypes of [[], undefined, null, 'pdf']) {
    assert.throws(() => composeConfig(engine.config, withItems([madeUpItem({ fileTypes })])), /item sampleletter needs a non-empty list of file types/);
  }
});

test('refused when reading a form: a condition that is not a preset, a document outside section 10D', () => {
  const changed = (changes) => ({ ...engine.config, questions: engine.config.questions.map((q) => (q.slot === 'salary' ? { ...q, ...changes } : q)) });
  assert.throws(() => checklistFromConfig(changed({ showWhen: { q: 'q5_1', eq: 'retired' } })), /not a preset/);
  assert.throws(() => checklistFromConfig(changed({ showWhen: { all: [{ q: 'q5_1', eq: 'employed' }] } })), /not a preset/);
  assert.throws(() => checklistFromConfig(changed({ section: '10E' })), /outside section 10D/);
});

// composeConfig does not check ids itself: whoever publishes a checklist runs engine.validateConfig on the result, and that is what refuses these.
test('refused by validateConfig: a question id used twice, or a slot used twice', () => {
  const has = (checklist, pattern) => assert.ok(problemsOf(checklist).some((p) => pattern.test(p)), `${pattern}: ${JSON.stringify(problemsOf(checklist))}`);

  // two new items with one id, a new item with the id of a document of today, and of an ordinary question
  has(withItems([madeUpItem(), madeUpItem({ key: 'samplephoto' })]), /Duplicate question id q10_501/);
  has(withItems([madeUpItem({ questionId: 'q10_6', number: '10.6' })]), /Duplicate question id q10_6/);
  has(withItems([madeUpItem({ questionId: 'q2_13', number: '2.13' })]), /Duplicate question id q2_13/);
  has(withItems([madeUpItem({ key: 'passport' })]), /slot passport is already used/);
});

test('refused by validateConfig: an item id that is not shaped like q10_38, or a number that does not match it', () => {
  for (const questionId of ['doc_sampleletter', 'q10-501', 'q10_', 'q10_501_a', 'Q10_501', '10_501', '', undefined]) {
    const problems = problemsOf(withItems([madeUpItem({ questionId })]));
    assert.ok(problems.some((p) => /id must look like q2_3 or q2_3a/.test(p)), `${questionId}: ${JSON.stringify(problems)}`);
  }
  const mismatch = problemsOf(withItems([madeUpItem({ number: '10.999' })]));
  assert.ok(mismatch.some((p) => /number 10\.999 does not match id/.test(p)), JSON.stringify(mismatch));
});
