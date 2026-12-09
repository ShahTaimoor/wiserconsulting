'use strict';

// Document checklists, the admin API: who may use it, what it refuses, versions, revisions, the UK seed and the change log.
// The real Tourist Visa router over an in-memory MongoDB replica set (changes are transactions). Made-up data only.

const crypto = require('node:crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-jwt-secret-not-real';
process.env.TOURIST_VISA_ENABLED = 'true';
process.env.FIELD_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64');

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const VisaType = require('../models/TouristVisaVisaType');
const Checklist = require('../models/TouristVisaChecklist');
const Version = require('../models/TouristVisaChecklistVersion');
const Change = require('../models/TouristVisaChecklistChange');
const repository = require('../repositories/touristVisaChecklistRepository');
const { PUBLISHABLE_COUNTRY_CODES } = require('../config/touristVisaChecklists');
const { PERMISSIONS, hasPermission, requirePermission } = require('../middleware/requirePermission');
const engine = require('../shared/tourist-visa/engine');
const { composeConfig, checklistFromConfig } = require('../shared/tourist-visa/checklist');

const SEEDED_KEYS = [
  'hotels', 'flight', 'marriage', 'familyspouse', 'familyparents', 'formb', 'school', 'businessreg', 'chambercard', 'appointment', 'confirmation',
  'noc', 'salary', 'taxpayer', 'funds', 'businessbank', 'property', 'passport', 'oldpassports', 'nic', 'sponsorship', 'other',
];

let replSet;
let server;
let base;
let admin;
let secondAdmin;
let customer;

before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replSet.getUri());
  await Promise.all([User, VisaType, Checklist, Version, Change].map((model) => model.init()));

  const app = express();
  app.use('/api/tourist-visa', require('../middleware/touristVisaBodyParser'));
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/tourist-visa', require('../routes/touristVisaRoutes'));
  app.use(require('../middleware/errorHandler').errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/tourist-visa/admin`;

  const make = async (name, email, role) => {
    const user = await User.create({ name, email, password: 'not-a-real-password', role });
    return { id: String(user._id), name, token: jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '1h' }) };
  };
  admin = await make('Made Up Admin', 'made.up.admin@example.com', 1);
  secondAdmin = await make('Second Admin', 'second.admin@example.com', 1);
  customer = await make('Made Up Customer', 'made.up.customer@example.com', 0);
});

after(async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

// Every test starts empty. The collections are emptied directly: the models themselves refuse to remove versions and log rows.
beforeEach(async () => {
  await Promise.all([VisaType, Checklist, Version, Change].map((model) => model.collection.deleteMany({})));
});

async function call(method, path, { body, as = admin } = {}) {
  const headers = {};
  if (as) headers.Authorization = `Bearer ${as.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await response.json().catch(() => null);
  return { status: response.status, json, data: json?.data, code: json?.code, headers: response.headers };
}

const ok = async (method, path, options, status = 200) => {
  const answer = await call(method, path, options);
  assert.equal(answer.status, status, `${method} ${path}: ${JSON.stringify(answer.json)}`);
  return answer.data;
};

const refused = async (method, path, options, status, code) => {
  const answer = await call(method, path, options);
  assert.equal(answer.status, status, `${method} ${path}: ${JSON.stringify(answer.json)}`);
  assert.equal(answer.code, code, JSON.stringify(answer.json));
  assert.equal(answer.json.success, false);
  return answer;
};

const seed = async () => (await call('POST', '/checklists/seed-uk')).data.checklist;

/** What an administrator sends for a stored item: the server's own fields left out. */
const editable = (item) => {
  const { questionId, number, fileLabel, order, system, ...rest } = item;
  return structuredClone(rest);
};
const bodyOf = (checklist) => ({ revision: checklist.revision, groups: structuredClone(checklist.draft.groups), items: checklist.draft.items.map(editable) });
const newItem = (label, more = {}) => ({
  label,
  help: '',
  required: 'optional',
  showWhen: [],
  requiredWhen: [],
  expiryNotice: { on: false, text: '' },
  fileTypes: ['pdf'],
  maxFiles: 1,
  group: null,
  archived: false,
  ...more,
});
const save = (checklist, change, options = {}) => {
  const body = bodyOf(checklist);
  change(body);
  return call('PUT', `/checklists/${checklist.id}/draft`, { body, ...options });
};
const saved = async (checklist, change) => {
  const answer = await save(checklist, change);
  assert.equal(answer.status, 200, JSON.stringify(answer.json));
  return answer.data;
};
const publish = (checklist) => call('POST', `/checklists/${checklist.id}/publish`, { body: { revision: checklist.revision } });
const find = (checklist, key) => checklist.draft.items.find((item) => item.key === key);
const byLabel = (checklist, label) => checklist.draft.items.find((item) => item.label === label);

/** A made-up second checklist (Italy), with its visa type. */
const italy = async () => {
  await call('POST', '/visa-types', { body: { key: 'shortstay', label: 'Short stay (sample)' } });
  return ok('POST', '/checklists', { body: { countryCode: 'IT', visaTypeKey: 'shortstay' } }, 201);
};

// ------------------------------------------------------------------ access

const ID = '0123456789abcdef01234567';
const ROUTES = [
  ['GET', '/visa-types'],
  ['POST', '/visa-types', { key: 'sample', label: 'Sample' }],
  ['PATCH', '/visa-types/sample', { label: 'Changed' }],
  ['GET', '/checklists'],
  ['POST', '/checklists', { countryCode: 'IT', visaTypeKey: 'sample' }],
  ['POST', '/checklists/seed-uk'],
  ['GET', `/checklists/${ID}`],
  ['GET', `/checklists/${ID}/history`],
  ['GET', `/checklists/${ID}/versions/1`],
  ['PUT', `/checklists/${ID}/draft`, { revision: 1, groups: [], items: [] }],
  ['POST', `/checklists/${ID}/publish`, { revision: 1 }],
  ['POST', `/checklists/${ID}/unpublish`, { revision: 1 }],
  ['POST', `/checklists/${ID}/archive`, { revision: 1 }],
  ['POST', `/checklists/${ID}/restore`, { revision: 1 }],
  ['POST', `/checklists/${ID}/duplicate`, { countryCode: 'FR', visaTypeKey: 'sample' }],
];

test('every route: signed out is 401, a customer is 403, and nothing is written', async () => {
  for (const [method, path, body] of ROUTES) {
    assert.equal((await call(method, path, { body, as: null })).status, 401, `${method} ${path} signed out`);
    const asCustomer = await call(method, path, { body, as: customer });
    assert.equal(asCustomer.status, 403, `${method} ${path} customer`);
    assert.equal(asCustomer.headers.get('cache-control'), 'no-store');
  }
  for (const model of [VisaType, Checklist, Version, Change]) assert.equal(await model.countDocuments(), 0, model.modelName);
});

test('the route list above is the whole router', () => {
  const router = require('../routes/touristVisaChecklistRoutes');
  const routes = router.stack.filter((layer) => layer.route);
  assert.equal(routes.length, ROUTES.length);
  // Each has the permission check in front of everything else.
  for (const layer of routes) assert.equal(layer.route.stack[0].handle, routes[0].route.stack[0].handle, layer.route.path);
});

test('the permission middleware: admins only today, unknown names refused, another check can be plugged in', () => {
  assert.equal(hasPermission({ role: 1 }, PERMISSIONS.documentRequirements), true);
  assert.equal(hasPermission({ role: 0 }, PERMISSIONS.documentRequirements), false);
  assert.equal(hasPermission(null, PERMISSIONS.documentRequirements), false);
  assert.equal(hasPermission({ role: 1 }, 'somethingElse'), false);
  assert.throws(() => requirePermission('documentRequirement'), /unknown permission/);

  const run = (middleware, user) => {
    let error = 'not called';
    middleware({ user }, {}, (e) => { error = e; });
    return error;
  };
  const check = requirePermission(PERMISSIONS.documentRequirements);
  assert.equal(run(check, undefined).statusCode, 401);
  assert.equal(run(check, { role: 0 }).statusCode, 403);
  assert.equal(run(check, { role: 1 }), undefined);
  const staff = requirePermission(PERMISSIONS.documentRequirements, (user) => user.permissions.includes('documentRequirements'));
  assert.equal(run(staff, { role: 0, permissions: ['documentRequirements'] }), undefined);
});

// ------------------------------------------------------------------ visa types

test('visa types: create, list, change, archive; a repeated key or label and unknown fields are refused', async () => {
  await ok('POST', '/visa-types', { body: { key: 'visit', label: 'Family visit (sample)' } }, 201);
  await refused('POST', '/visa-types', { body: { key: 'visit', label: 'Another' } }, 409, 'VISA_TYPE_EXISTS');
  await refused('POST', '/visa-types', { body: { key: 'other', label: '  family VISIT (sample) ' } }, 409, 'VISA_TYPE_LABEL_EXISTS');
  for (const body of [
    { key: 'Bad Key', label: 'x' },
    { key: 'ok', label: '' },
    { key: 'ok', label: '<b>x</b>' },
    { key: 'ok', label: 'x'.repeat(61) },
    { key: 'ok', label: 'x', role: 1 },
    { key: 'ok', label: 'x', archived: true },
  ]) {
    await refused('POST', '/visa-types', { body }, 400, 'CHECKLIST_INVALID_REQUEST');
  }
  assert.equal(await VisaType.countDocuments(), 1);

  const changed = await ok('PATCH', '/visa-types/visit', { body: { label: 'Visit', order: 3, archived: true } });
  assert.deepEqual(changed, { key: 'visit', label: 'Visit', order: 3, archived: true });
  await refused('PATCH', '/visa-types/visit', { body: { key: 'renamed' } }, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('PATCH', '/visa-types/visit', { body: {} }, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('PATCH', '/visa-types/missing', { body: { label: 'x' } }, 404, 'VISA_TYPE_NOT_FOUND');
  assert.deepEqual(await ok('GET', '/visa-types'), [changed]);

  const log = await Change.find().sort({ at: 1 }).lean();
  assert.deepEqual(log.map((row) => [row.action, row.visaTypeKey, String(row.adminId), row.checklistId]), [
    ['visa_type_create', 'visit', admin.id, null],
    ['visa_type_update', 'visit', admin.id, null],
  ]);
});

// ------------------------------------------------------------------ the UK seed

test('seeding twice gives the same single UK checklist', async () => {
  const first = await ok('POST', '/checklists/seed-uk', {}, 201);
  const second = await ok('POST', '/checklists/seed-uk', { as: secondAdmin });
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.deepEqual(second.checklist, first.checklist);
  assert.equal(await Checklist.countDocuments(), 1);
  assert.equal(await Change.countDocuments({ action: 'seed' }), 1);
  assert.deepEqual((await ok('GET', '/visa-types')).map((type) => type.key), ['tourist']);
  const { countryCode, visaTypeKey, state, revision, publishedVersion } = first.checklist;
  assert.deepEqual({ countryCode, visaTypeKey, state, revision, publishedVersion }, { countryCode: 'GB', visaTypeKey: 'tourist', state: 'draft', revision: 1, publishedVersion: null });
});

test('several seeds at the same moment still make one checklist', async () => {
  const answers = await Promise.all([1, 2, 3].map(() => call('POST', '/checklists/seed-uk')));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 200, 201]);
  assert.equal(await Checklist.countDocuments(), 1);
  assert.equal(await VisaType.countDocuments(), 1);
});

test('the stored UK checklist rebuilds today\'s form exactly, with the same 22 keys', async () => {
  const { id } = await seed();
  const stored = await Checklist.findById(id).lean();
  assert.deepEqual(stored.draft.items.map((item) => item.key), SEEDED_KEYS);
  assert.deepEqual(stored.draft, checklistFromConfig(engine.config));
  const composed = composeConfig(engine.config, stored.draft);
  assert.deepEqual(composed, engine.config);
  assert.deepEqual(engine.validateConfig(composed), []);
});

test('the seeded checklist can be saved back unchanged: today\'s texts and limits pass the rules', async () => {
  const checklist = await seed();
  const after = await saved(checklist, () => {});
  assert.deepEqual(after.draft, checklist.draft);
  assert.equal(after.revision, 2);
});

// ------------------------------------------------------------------ publishing and versions

test('publish makes numbered versions that never change; unpublish keeps them', async () => {
  const checklist = await seed();
  const first = (await publish(checklist)).data;
  assert.equal(first.state, 'published');
  assert.equal(first.publishedVersion, 1);
  await refused('POST', `/checklists/${checklist.id}/publish`, { body: { revision: first.revision } }, 409, 'CHECKLIST_NO_CHANGES');

  const edited = await saved(first, (body) => { body.items[2].label = 'A new label (sample)'; });
  assert.equal(edited.state, 'published');
  assert.equal(await Version.countDocuments(), 1);
  const second = (await publish(edited)).data;
  assert.equal(second.publishedVersion, 2);

  const one = await ok('GET', `/checklists/${checklist.id}/versions/1`);
  const two = await ok('GET', `/checklists/${checklist.id}/versions/2`);
  assert.deepEqual(one.items, checklist.draft.items);
  assert.equal(two.items[2].label, 'A new label (sample)');
  assert.notEqual(one.sha256, two.sha256);
  assert.equal(one.publishedBy, admin.id);
  assert.deepEqual(composeConfig(engine.config, { groups: one.groups, items: one.items }), engine.config);

  const withdrawn = await ok('POST', `/checklists/${checklist.id}/unpublish`, { body: { revision: second.revision } });
  assert.equal(withdrawn.state, 'draft');
  assert.equal(withdrawn.publishedVersion, 2);
  await refused('POST', `/checklists/${checklist.id}/unpublish`, { body: { revision: withdrawn.revision } }, 409, 'CHECKLIST_NOT_PUBLISHED');
  const third = (await publish(withdrawn)).data;
  assert.equal(third.publishedVersion, 3);
  assert.deepEqual(third.versions.map((v) => v.version), [3, 2, 1]);
  assert.deepEqual(await ok('GET', `/checklists/${checklist.id}/versions/1`), one);
  await refused('GET', `/checklists/${checklist.id}/versions/4`, {}, 404, 'CHECKLIST_VERSION_NOT_FOUND');
});

test('versions and the change log refuse every change and removal', async () => {
  await publish(await seed());
  await assert.rejects(() => Version.updateOne({}, { $set: { version: 9 } }), /cannot be changed/);
  await assert.rejects(() => Version.deleteMany({}), /cannot be changed/);
  await assert.rejects(async () => { const row = await Version.findOne(); row.groups = [{ key: 'a', label: 'A' }]; await row.save(); }, /cannot be changed/);
  await assert.rejects(() => Change.updateMany({}, { $set: { summary: 'x' } }), /cannot be changed/);
  await assert.rejects(() => Change.deleteOne({}), /cannot be changed/);
});

test('the form is checked by the engine before publishing', async () => {
  const checklist = await seed();
  // Something no request can store, put into the database directly.
  await Checklist.collection.updateOne({}, { $set: { 'draft.items.2.questionId': 'not-an-id' } });
  const answer = await refused('POST', `/checklists/${checklist.id}/publish`, { body: { revision: 1 } }, 400, 'CHECKLIST_NOT_VALID');
  assert.ok(answer.json.problems.some((problem) => /not-an-id/.test(problem)));
  assert.equal(await Version.countDocuments(), 0);
  assert.equal((await Checklist.findById(checklist.id).lean()).state, 'draft');
});

test('only the United Kingdom can be published; other countries stay drafts', async () => {
  assert.deepEqual([...PUBLISHABLE_COUNTRY_CODES], ['GB']);
  const checklist = await italy();
  assert.equal(checklist.publishable, false);
  assert.equal(checklist.countryName, 'Italy');
  const answer = await refused('POST', `/checklists/${checklist.id}/publish`, { body: { revision: 1 } }, 409, 'CHECKLIST_COUNTRY_NOT_PUBLISHABLE');
  assert.match(answer.json.message, /United Kingdom/);
  assert.equal(await Version.countDocuments(), 0);
  assert.equal((await Checklist.findById(checklist.id).lean()).state, 'draft');
  // Editing the draft is still possible.
  await saved(checklist, (body) => body.items.push(newItem('Sample travel insurance letter')));
});

// ------------------------------------------------------------------ revisions

test('every change moves the revision, and an old one is refused for every change', async () => {
  const checklist = await seed();
  await saved(checklist, (body) => { body.items[2].help = 'First change'; });
  const stale = await save(checklist, (body) => { body.items[2].help = 'Second change'; }, { as: secondAdmin });
  assert.equal(stale.status, 409);
  assert.equal(stale.code, 'CHECKLIST_REVISION_CONFLICT');
  assert.equal(stale.json.revision, 2);
  await refused('POST', `/checklists/${checklist.id}/publish`, { body: { revision: 1 } }, 409, 'CHECKLIST_REVISION_CONFLICT');
  const now = await ok('GET', `/checklists/${checklist.id}`);
  assert.equal(now.draft.items[2].help, 'First change');
  assert.equal(now.revision, 2);
  assert.equal(await Change.countDocuments({ action: 'save' }), 1);


  // Both admins are looking at revision 2. The first publishes, so the second can no longer archive or unpublish.
  const url = (action) => `/checklists/${checklist.id}/${action}`;
  const seen = { revision: now.revision };
  const published = await ok('POST', url('publish'), { body: seen });
  assert.equal(published.revision, 3);
  for (const action of ['archive', 'unpublish']) {
    const answer = await refused('POST', url(action), { body: seen, as: secondAdmin }, 409, 'CHECKLIST_REVISION_CONFLICT');
    assert.equal(answer.json.revision, 3);
    await refused('POST', url(action), {}, 400, 'CHECKLIST_INVALID_REQUEST');
  }
  assert.equal((await Checklist.findById(checklist.id).lean()).state, 'published');
  assert.equal(await Change.countDocuments({ action: { $in: ['unpublish', 'archive'] } }), 0);

  // Unpublish after another state change: the first unpublishes and publishes again.
  const withdrawn = await ok('POST', url('unpublish'), { body: { revision: 3 } });
  const again = await ok('POST', url('publish'), { body: { revision: withdrawn.revision } });
  assert.deepEqual([withdrawn.revision, again.revision], [4, 5]);
  await refused('POST', url('unpublish'), { body: { revision: 3 }, as: secondAdmin }, 409, 'CHECKLIST_REVISION_CONFLICT');
  // A save from before those changes is refused too.
  assert.equal((await save(published, () => {}, { as: secondAdmin })).code, 'CHECKLIST_REVISION_CONFLICT');

  // Restore after another state change: archived, restored and archived again by the first.
  const archived = await ok('POST', url('archive'), { body: { revision: 5 } });
  const restored = await ok('POST', url('restore'), { body: { revision: archived.revision } });
  const rearchived = await ok('POST', url('archive'), { body: { revision: restored.revision } });
  assert.deepEqual([archived.revision, restored.revision, rearchived.revision], [6, 7, 8]);
  const late = await refused('POST', url('restore'), { body: { revision: archived.revision }, as: secondAdmin }, 409, 'CHECKLIST_REVISION_CONFLICT');
  assert.equal(late.json.revision, 8);
  assert.equal((await Checklist.findById(checklist.id).lean()).state, 'archived');
});

test('two saves at the same moment: one wins, the other is refused', async () => {
  const checklist = await seed();
  const answers = await Promise.all(['One', 'Two'].map((help) => save(checklist, (body) => { body.items[2].help = help; })));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
  assert.equal((await ok('GET', `/checklists/${checklist.id}`)).revision, 2);
});

test('if the log row cannot be written, the change is not made either', async (t) => {
  const checklist = await seed();
  t.mock.method(repository, 'addChange', async () => { throw new Error('made-up failure'); });
  const answer = await save(checklist, (body) => { body.items[2].help = 'Never stored'; });
  assert.equal(answer.status, 500);
  assert.equal((await publish(checklist)).status, 500);
  const stored = await Checklist.findById(checklist.id).lean();
  assert.equal(stored.revision, 1);
  assert.equal(stored.state, 'draft');
  assert.equal(stored.draft.items[2].help, checklist.draft.items[2].help);
  assert.equal(await Version.countDocuments(), 0);
});

// ------------------------------------------------------------------ items

test('new items get their own key, ids from q10_500 and a file label; a number is never used twice', async () => {
  const checklist = await seed();
  const one = await saved(checklist, (body) => {
    body.items.push(newItem('Sample bank letter'), newItem('Sample: bank letter?'), newItem('صرف نمونہ'));
  });
  const [a, b, c] = one.draft.items.slice(-3);
  assert.deepEqual([a.questionId, b.questionId, c.questionId], ['q10_500', 'q10_501', 'q10_502']);
  assert.deepEqual([a.number, b.number, c.number], ['10.500', '10.501', '10.502']);
  for (const item of [a, b, c]) {
    assert.match(item.key, /^[a-z]+$/);
    assert.equal(item.system, false);
  }
  assert.equal(new Set(one.draft.items.map((item) => item.key)).size, 25);
  assert.deepEqual([a.fileLabel, b.fileLabel, c.fileLabel], ['Sample-bank-letter', 'Sample-bank-letter-2', 'Document']);
  assert.deepEqual(engine.validateConfig(composeConfig(engine.config, one.draft)), []);

  // Never published, so it may be removed. The next new item still takes the next number.
  const two = await saved(one, (body) => {
    body.items = body.items.filter((item) => item.key !== c.key);
    body.items.push(newItem('Another sample'));
  });
  assert.equal(two.draft.items.at(-1).questionId, 'q10_503');
  // The file label does not follow a new label.
  const three = await saved(two, (body) => { body.items.find((item) => item.key === a.key).label = 'Renamed sample'; });
  assert.equal(find(three, a.key).fileLabel, 'Sample-bank-letter');
  assert.equal((await publish(three)).status, 200);
});

test('no question of the form uses the generated range', () => {
  const taken = engine.config.questions.map((q) => /^q10_(\d+)/.exec(q.id)).filter(Boolean).map((match) => Number(match[1]));
  assert.ok(taken.every((n) => n < Checklist.FIRST_GENERATED_NUMBER));
});

test('a published item can be archived but never removed', async () => {
  const added = await saved(await seed(), (body) => body.items.push(newItem('Sample employer note')));
  const key = byLabel(added, 'Sample employer note').key;
  const published = (await publish(added)).data;

  const removal = await save(published, (body) => { body.items = body.items.filter((item) => item.key !== key); });
  assert.equal(removal.status, 400);
  assert.equal(removal.code, 'CHECKLIST_ITEM_PUBLISHED');

  const archived = await saved(published, (body) => { body.items.find((item) => item.key === key).archived = true; });
  assert.equal(find(archived, key).archived, true);
  assert.equal(archived.activeItems, 22);
  const next = (await publish(archived)).data;
  assert.equal(next.publishedVersion, 2);
  assert.equal((await ok('GET', `/checklists/${added.id}/versions/2`)).items.length, 23);
  assert.ok(!composeConfig(engine.config, next.draft).questions.some((q) => q.slot === key));
});

test('an item of today\'s form cannot be removed even before the first publish', async () => {
  const checklist = await seed();
  const answer = await save(checklist, (body) => { body.items = body.items.filter((item) => item.key !== 'flight'); });
  assert.equal(answer.code, 'CHECKLIST_ITEM_PUBLISHED');
});

test('the passport and bank statement items cannot be removed, archived, made optional or given a condition', async () => {
  const checklist = await seed();
  for (const slot of ['passport', 'funds']) {
    const attempts = [
      (body) => { body.items = body.items.filter((item) => item.key !== slot); },
      (body) => { body.items.find((item) => item.key === slot).archived = true; },
      (body) => { body.items.find((item) => item.key === slot).required = 'optional'; },
      (body) => { Object.assign(body.items.find((item) => item.key === slot), { required: 'when', requiredWhen: ['employed'] }); },
      (body) => { body.items.find((item) => item.key === slot).showWhen = ['married']; },
    ];
    for (const attempt of attempts) {
      const answer = await save(checklist, attempt);
      assert.equal(answer.status, 400, `${slot}: ${attempt}`);
      assert.equal(answer.code, 'CHECKLIST_SYSTEM_ITEM', `${slot}: ${attempt}`);
    }
  }
  for (const slot of ['passport', 'funds']) {
    const answer = await save(checklist, (body) => { body.items.find((item) => item.key === slot).fileTypes = ['jpg', 'png']; });
    assert.equal(answer.status, 400, slot);
    assert.equal(answer.code, 'CHECKLIST_SYSTEM_ITEM', slot);
    assert.match(answer.json.message, /PDF/);
  }
  assert.equal((await ok('GET', `/checklists/${checklist.id}`)).revision, 1);
  // PDF alone is fine, and types may be added to it again.
  const narrow = await saved(checklist, (body) => { body.items.find((item) => item.key === 'funds').fileTypes = ['pdf']; });
  const wide = await saved(narrow, (body) => { body.items.find((item) => item.key === 'funds').fileTypes = ['pdf', 'png']; });
  assert.deepEqual(find(wide, 'funds').fileTypes, ['pdf', 'png']);
  const after = await saved(wide, (body) => {
    Object.assign(body.items.find((item) => item.key === 'passport'), { label: 'Passport (sample wording)', help: 'Sample help', maxFiles: 2 });
  });
  assert.equal(find(after, 'passport').label, 'Passport (sample wording)');
  assert.equal(find(after, 'passport').system, true);
});

test('what a save refuses', async () => {
  const checklist = await seed();
  const added = (more) => (body) => body.items.push(newItem('Sample item', more));
  const cases = [
    ['CHECKLIST_INVALID_REQUEST', added({ label: 'x'.repeat(151) })],
    ['CHECKLIST_INVALID_REQUEST', added({ label: '   ' })],
    ['CHECKLIST_INVALID_REQUEST', added({ label: 'A <script>' })],
    ['CHECKLIST_INVALID_REQUEST', added({ label: 'Two\nlines' })],
    ['CHECKLIST_INVALID_REQUEST', added({ label: 'Turned ‮ around' })],
    ['CHECKLIST_INVALID_REQUEST', added({ help: 'x'.repeat(601) })],
    ['CHECKLIST_INVALID_REQUEST', added({ help: 'a > b' })],
    ['CHECKLIST_INVALID_REQUEST', added({ fileTypes: [] })],
    ['CHECKLIST_INVALID_REQUEST', added({ fileTypes: ['exe'] })],
    ['CHECKLIST_INVALID_REQUEST', added({ fileTypes: ['pdf', 'docx'] })],
    ['CHECKLIST_INVALID_REQUEST', added({ fileTypes: ['pdf', 'pdf'] })],
    ['CHECKLIST_INVALID_REQUEST', added({ maxFiles: 0 })],
    ['CHECKLIST_INVALID_REQUEST', added({ maxFiles: 11 })],
    ['CHECKLIST_INVALID_REQUEST', added({ maxFiles: '2' })],
    ['CHECKLIST_INVALID_REQUEST', added({ required: 'sometimes' })],
    ['CHECKLIST_INVALID_REQUEST', added({ showWhen: ['retired'] })],
    ['CHECKLIST_INVALID_REQUEST', added({ expiryNotice: { on: true, text: 'x'.repeat(301) } })],
    // Server fields and unknown fields are not accepted from a caller.
    ['CHECKLIST_INVALID_REQUEST', added({ questionId: 'q10_9' })],
    ['CHECKLIST_INVALID_REQUEST', added({ system: true })],
    ['CHECKLIST_INVALID_REQUEST', added({ fileLabel: 'Passport' })],
    ['CHECKLIST_INVALID_REQUEST', added({ role: 1 })],
    ['CHECKLIST_INVALID_REQUEST', (body) => { body.state = 'published'; }],
    ['CHECKLIST_INVALID_REQUEST', (body) => { body.role = 1; }],
    ['CHECKLIST_INVALID_REQUEST', (body) => { delete body.revision; }],
    ['CHECKLIST_UNKNOWN_ITEM', added({ key: 'chosenbycaller' })],
    ['CHECKLIST_DUPLICATE_ITEM', (body) => { body.items.push({ ...body.items[2], label: 'Copy' }); }],
    ['CHECKLIST_DUPLICATE_LABEL', (body) => body.items.push(newItem(`  ${body.items[2].label.toUpperCase()} `))],
    ['CHECKLIST_DUPLICATE_LABEL', (body) => body.items.push(newItem('Same sample'), newItem('same  SAMPLE'))],
    ['CHECKLIST_BAD_CONDITION', added({ required: 'when' })],
    ['CHECKLIST_BAD_CONDITION', added({ required: 'optional', requiredWhen: ['married'] })],
    ['CHECKLIST_EXPIRY_TEXT', added({ expiryNotice: { on: true, text: '  ' } })],
    ['CHECKLIST_UNKNOWN_GROUP', added({ group: 'nothere' })],
    ['CHECKLIST_DUPLICATE_GROUP', (body) => { body.groups = [{ key: 'a', label: 'Trip' }, { key: 'b', label: 'trip' }]; }],
    ['CHECKLIST_DUPLICATE_GROUP', (body) => { body.groups = [{ key: 'a', label: 'Trip' }, { key: 'a', label: 'Home' }]; }],
    ['CHECKLIST_INVALID_REQUEST', (body) => { body.groups = Array.from({ length: 11 }, (_, i) => ({ key: `g${'a'.repeat(i + 1)}`, label: `Group ${i}` })); }],
    ['CHECKLIST_TOO_MANY_ITEMS', (body) => { for (let i = 0; i < 19; i += 1) body.items.push(newItem(`Sample ${i}`)); }],
    ['CHECKLIST_INVALID_REQUEST', (body) => { for (let i = 0; i < 79; i += 1) body.items.push(newItem(`Sample ${i}`, { archived: true })); }],
  ];
  for (const [code, change] of cases) {
    const answer = await save(checklist, change);
    assert.equal(answer.status, 400, `${change}: ${JSON.stringify(answer.json)}`);
    assert.equal(answer.code, code, `${change}: ${JSON.stringify(answer.json)}`);
  }
  const stored = await Checklist.findById(checklist.id).lean();
  assert.equal(stored.revision, 1);
  assert.equal(stored.nextQuestionNumber, 500);
  assert.equal(stored.role, undefined);
  assert.equal(await Change.countDocuments({ action: 'save' }), 0);
});

test('the limits themselves are accepted: 40 active items, 150 and 600 characters, groups and an expiry notice', async () => {
  const checklist = await seed();
  const after = await saved(checklist, (body) => {
    body.groups = [{ key: 'identity', label: 'Identity (sample)' }];
    body.items[0].group = 'identity';
    body.items.push(newItem('L'.repeat(150), { help: 'h'.repeat(600), maxFiles: 10, fileTypes: ['jpg', 'png'], expiryNotice: { on: true, text: 'Check the date (sample)' } }));
    body.items.push(newItem('Needed when employed (sample)', { required: 'when', requiredWhen: ['employed', 'self_employed'], showWhen: ['married'] }));
    for (let i = 0; i < 16; i += 1) body.items.push(newItem(`Sample ${i}`));
  });
  assert.equal(after.activeItems, 40);
  const composed = composeConfig(engine.config, after.draft);
  assert.deepEqual(engine.validateConfig(composed), []);
  const published = (await publish(after)).data;
  const version = await ok('GET', `/checklists/${checklist.id}/versions/${published.publishedVersion}`);
  assert.deepEqual(version.items, after.draft.items);
  assert.deepEqual(version.groups, after.draft.groups);
});

// ------------------------------------------------------------------ create, duplicate, archive

test('create: a draft with the two system items; bad input and taken pairs are refused', async () => {
  const checklist = await italy();
  assert.deepEqual(checklist.draft.items.map((item) => [item.key, item.system, item.required, item.order]), [['funds', true, 'required', 0], ['passport', true, 'required', 1]]);
  assert.equal(checklist.state, 'draft');

  await refused('POST', '/checklists', { body: { countryCode: 'IT', visaTypeKey: 'shortstay' } }, 409, 'CHECKLIST_EXISTS');
  await refused('POST', '/checklists', { body: { countryCode: 'XX', visaTypeKey: 'shortstay' } }, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('POST', '/checklists', { body: { countryCode: 'Italy', visaTypeKey: 'shortstay' } }, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('POST', '/checklists', { body: { countryCode: 'FR', visaTypeKey: 'shortstay', state: 'published' } }, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('POST', '/checklists', { body: { countryCode: 'FR', visaTypeKey: 'missing' } }, 400, 'VISA_TYPE_NOT_FOUND');
  await call('POST', '/visa-types', { body: { key: 'tourist', label: 'Tourist' } });
  await refused('POST', '/checklists', { body: { countryCode: 'GB', visaTypeKey: 'tourist' } }, 409, 'CHECKLIST_USE_SEED');
  await ok('PATCH', '/visa-types/shortstay', { body: { archived: true } });
  await refused('POST', '/checklists', { body: { countryCode: 'FR', visaTypeKey: 'shortstay' } }, 409, 'VISA_TYPE_ARCHIVED');
  assert.equal(await Checklist.countDocuments(), 1);
  assert.deepEqual((await ok('GET', '/checklists')).map((row) => row.countryCode), ['IT']);
});

test('a GB checklist of an archived visa type cannot be published', async () => {
  const checklist = await seed();
  await ok('PATCH', '/visa-types/tourist', { body: { archived: true } });
  await refused('POST', `/checklists/${checklist.id}/publish`, { body: { revision: 1 } }, 409, 'VISA_TYPE_ARCHIVED');
});

test('duplicate: a new draft with the same keys and ids; the source is untouched', async () => {
  const source = (await publish(await saved(await seed(), (body) => body.items.push(newItem('Sample extra'))))).data;
  const copy = await ok('POST', `/checklists/${source.id}/duplicate`, { body: { countryCode: 'IT', visaTypeKey: 'tourist' } }, 201);
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.state, 'draft');
  assert.equal(copy.revision, 1);
  assert.equal(copy.publishedVersion, null);
  assert.deepEqual(copy.versions, []);
  assert.deepEqual(copy.draft, source.draft);
  const more = await saved(copy, (body) => body.items.push(newItem('Sample only in the copy')));
  assert.equal(more.draft.items.at(-1).questionId, 'q10_501');
  assert.deepEqual((await ok('GET', `/checklists/${source.id}`)).draft, source.draft);
  await refused('POST', `/checklists/${source.id}/duplicate`, { body: { countryCode: 'IT', visaTypeKey: 'tourist' } }, 409, 'CHECKLIST_EXISTS');
  await refused('POST', `/checklists/${ID}/duplicate`, { body: { countryCode: 'FR', visaTypeKey: 'tourist' } }, 404, 'CHECKLIST_NOT_FOUND');
});

test('archive and restore: nothing is deleted, nothing changes while archived, and restore goes back to the state before', async () => {
  const checklist = (await publish(await seed())).data;
  const url = (action) => `/checklists/${checklist.id}/${action}`;
  const body = { revision: checklist.revision };
  await refused('POST', url('restore'), { body }, 409, 'CHECKLIST_NOT_ARCHIVED');

  const archived = await ok('POST', url('archive'), { body });
  assert.equal(archived.state, 'archived');
  assert.equal(archived.revision, checklist.revision + 1);
  const current = { revision: archived.revision };
  assert.equal((await save(archived, () => {})).code, 'CHECKLIST_ARCHIVED');
  for (const action of ['publish', 'unpublish', 'archive']) await refused('POST', url(action), { body }, 409, 'CHECKLIST_ARCHIVED');
  await refused('POST', url('archive'), { body: { ...body, role: 1 } }, 400, 'CHECKLIST_INVALID_REQUEST');
  assert.equal(await Checklist.countDocuments(), 1);
  assert.equal(await Version.countDocuments(), 1);
  assert.equal((await ok('GET', url('versions/1'))).items.length, 22);
  const again = await ok('POST', '/checklists/seed-uk');
  assert.equal(again.created, false);
  assert.equal(again.checklist.state, 'archived');

  // A stale revision and extra fields do not restore it.
  const stale = await refused('POST', url('restore'), { body }, 409, 'CHECKLIST_REVISION_CONFLICT');
  assert.equal(stale.json.revision, archived.revision);
  await refused('POST', url('restore'), { body: { ...current, state: 'published' } }, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('POST', url('restore'), {}, 400, 'CHECKLIST_INVALID_REQUEST');
  assert.equal((await Checklist.findById(checklist.id).lean()).state, 'archived');

  // Published before, so published again, with the same version and no new one.
  const restored = await ok('POST', url('restore'), { body: current, as: secondAdmin });
  assert.equal(restored.state, 'published');
  assert.equal(restored.revision, archived.revision + 1);
  await refused('POST', url('publish'), { body: { revision: restored.revision } }, 409, 'CHECKLIST_NO_CHANGES');
  assert.equal(restored.publishedVersion, 1);
  assert.equal(await Version.countDocuments(), 1);
  assert.deepEqual(restored.draft, checklist.draft);
  await refused('POST', url('restore'), { body }, 409, 'CHECKLIST_NOT_ARCHIVED');
  const history = await ok('GET', url('history'));
  assert.deepEqual([history[0].action, history[0].admin.name, history[0].summary], ['restore', secondAdmin.name, 'back to published']);

  // A draft goes back to draft.
  const withdrawn = await ok('POST', url('unpublish'), { body: { revision: restored.revision } });
  const shelved = await ok('POST', url('archive'), { body: { revision: withdrawn.revision } });
  const back = await ok('POST', url('restore'), { body: { revision: shelved.revision } });
  assert.equal(back.state, 'draft');
  await saved(back, () => {});
});

test('unknown and badly formed ids', async () => {
  await refused('GET', `/checklists/${ID}`, {}, 404, 'CHECKLIST_NOT_FOUND');
  await refused('GET', `/checklists/${ID}/history`, {}, 404, 'CHECKLIST_NOT_FOUND');
  for (const action of ['unpublish', 'archive', 'restore']) {
    await refused('POST', `/checklists/${ID}/${action}`, { body: { revision: 1 } }, 404, 'CHECKLIST_NOT_FOUND');
  }
  await refused('GET', '/checklists/not-an-id', {}, 400, 'CHECKLIST_INVALID_REQUEST');
  await refused('GET', `/checklists/${ID}/versions/0`, {}, 400, 'CHECKLIST_INVALID_REQUEST');
});

// ------------------------------------------------------------------ change log

test('the change log says who did what and when', async () => {
  const started = Date.now();
  const checklist = await seed();
  const edited = (await save(checklist, (body) => {
    body.items[2].help = 'Changed help';
    body.items.push(newItem('Logged sample'));
  }, { as: secondAdmin })).data;
  let latest = (await publish(edited)).data;
  for (const [action, as] of [['unpublish', secondAdmin], ['archive', admin], ['restore', secondAdmin]]) {
    latest = await ok('POST', `/checklists/${checklist.id}/${action}`, { body: { revision: latest.revision }, as });
  }
  const copy = await ok('POST', `/checklists/${checklist.id}/duplicate`, { body: { countryCode: 'IT', visaTypeKey: 'tourist' } }, 201);

  const history = await ok('GET', `/checklists/${checklist.id}/history`);
  assert.deepEqual(history.map((row) => [row.action, row.admin.name]).reverse(), [
    ['seed', admin.name],
    ['save', secondAdmin.name],
    ['publish', admin.name],
    ['unpublish', secondAdmin.name],
    ['archive', admin.name],
    ['restore', secondAdmin.name],
  ]);
  for (const row of history) assert.ok(new Date(row.at).getTime() >= started - 1000);
  const saveRow = history.find((row) => row.action === 'save');
  assert.equal(saveRow.admin.id, secondAdmin.id);
  assert.match(saveRow.summary, /^revision 1 to 2\./);
  assert.match(saveRow.summary, new RegExp(`added: ${byLabel(edited, 'Logged sample').key}`));
  assert.match(saveRow.summary, /changed: marriage \(help\)/);
  assert.deepEqual((await ok('GET', `/checklists/${copy.id}/history`)).map((row) => row.action), ['duplicate']);
});
