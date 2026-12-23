// University Finder over HTTP, with a real (in-memory) database.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.JWT_SECRET = 'university-api-test';
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const University = require('../models/University');
const service = require('../services/universityService');
const source = require('../services/worldUniversitySource');
const { STARTER_UNIVERSITIES } = require('../services/universityStarterData');
const { errorHandler } = require('../middleware/errorHandler');

let mongo;
let server;
let base;
let token;

const api = async (path, method = 'GET', body, auth = token) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, ...(await response.json()) };
};
const reset = async () => {
  await University.deleteMany({});
  service.clearCache();
};

test.before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await University.init();
  const admin = await User.collection.insertOne({ name: 'Admin', email: 'a@example.com', role: 1, isDeleted: false });
  token = jwt.sign({ id: String(admin.insertedId), userId: String(admin.insertedId) }, process.env.JWT_SECRET);
  const app = express();
  app.use(express.json());
  app.use('/api/universities', require('../routes/universityRoutes'));
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api/universities`;
});

test.after(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

test('every route needs a signed-in admin', async () => {
  assert.equal((await api('', 'GET', undefined, null)).status, 401);
  assert.equal((await api('/match', 'POST', { fscPercent: 70 }, null)).status, 401);
});

test('an edit changes only the fields that were sent', async () => {
  await reset();
  const made = await api('', 'POST', { name: 'Alpha', country: 'Canada', city: 'Toronto', minFscPercent: 70, minIelts: 6.5, applySteps: ['Apply'] });
  assert.equal(made.status, 201);
  const edited = await api(`/${made.data._id}`, 'PUT', { tuitionPerYear: 'CAD 1' });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.city, 'Toronto');
  assert.equal(edited.data.minFscPercent, 70);
  assert.deepEqual(edited.data.applySteps, ['Apply']);
  assert.equal((await api(`/${made.data._id}`, 'PUT', { website: 'javascript:alert(1)' })).status, 400);
  assert.equal((await api('/not-an-id', 'DELETE')).status, 400);
});

test('an edit cannot give two universities the same name and country', async () => {
  await reset();
  await api('', 'POST', { name: 'Alpha', country: 'Canada' });
  const beta = await api('', 'POST', { name: 'Beta', country: 'Canada' });
  assert.equal((await api(`/${beta.data._id}`, 'PUT', { name: 'ALPHA' })).status, 409);
});

test('import updates by name and country, and an empty cell keeps the stored value', async () => {
  await reset();
  await api('', 'POST', { name: 'Alpha', country: 'Canada', city: 'Toronto', minFscPercent: 70 });
  const result = await api('/import', 'POST', { rows: [{ name: 'alpha', country: 'canada', city: '', minIelts: '6' }, { name: 'New U', country: 'Italy' }, { name: 'new u', country: 'italy', city: 'Rome' }] });
  assert.deepEqual(result.data, { added: 1, updated: 2 });
  const alpha = await University.findOne({ minIelts: 6 }).lean();
  assert.equal(alpha.city, 'Toronto');
  assert.equal(alpha.minFscPercent, 70);
  assert.equal(await University.countDocuments(), 2);
  assert.equal((await api('/import', 'POST', { rows: [{ name: 'No country' }] })).status, 400);
});

test('a world-list entry stays unknown until a requirement is filled in', async () => {
  await reset();
  await University.create({ name: 'World U', country: 'Peru', requirementsUnknown: true });
  await api('/import', 'POST', { rows: [{ name: 'World U', country: 'Peru', city: 'Lima', requirementsUnknown: 'no' }] });
  let entry = await University.findOne().lean();
  assert.equal(entry.requirementsUnknown, true);
  assert.equal((await api('/match', 'POST', { fscPercent: 99 })).data.total, 0);
  await api(`/${entry._id}`, 'PUT', { minFscPercent: 60 });
  entry = await University.findOne().lean();
  assert.equal(entry.requirementsUnknown, false);
  // the cached list was emptied by the edit
  assert.equal((await api('/match', 'POST', { fscPercent: 99 })).data.counts.eligible, 1);
});

test('the list and the results come 50 at a time', async () => {
  await reset();
  await University.insertMany(Array.from({ length: 120 }, (_, i) => ({ name: `Uni ${String(i).padStart(3, '0')}`, country: 'Canada' })));
  const second = await api('?page=2');
  assert.equal(second.data.rows.length, 50);
  assert.equal(second.data.total, 120);
  assert.equal(second.data.rows[0].name, 'Uni 050');
  assert.equal((await api('?q=Uni%2011')).data.total, 10);
  assert.equal((await api('?q=.*')).data.total, 0);
  assert.equal((await api('?q=canad')).data.total, 120);
  assert.equal((await api('?page=0')).status, 400);
  const first = await api('/match', 'POST', { fscPercent: 80 });
  assert.equal(first.data.total, 120);
  assert.equal(first.data.sections.eligible.rows.length, 50);
  const last = await api('/match', 'POST', { fscPercent: 80, status: 'eligible', page: 3 });
  assert.equal(last.data.sections.eligible.rows.length, 20);
});

test('starter list: adds in parts, fills world-list entries, leaves the rest alone', async () => {
  await reset();
  const [first, second] = STARTER_UNIVERSITIES;
  await University.create({ name: first.name, country: first.country, requirementsUnknown: true });
  await University.create({ name: second.name, country: second.country, minFscPercent: 33 });
  const result = await api('/starter', 'POST', { offset: 0, limit: 40 });
  assert.deepEqual([result.data.added, result.data.updated, result.data.skipped, result.data.next], [38, 1, 1, 40]);
  const filled = await University.findOne({ name: first.name }).lean();
  assert.equal(filled.requirementsUnknown, false);
  assert.equal(filled.needsVerification, true);
  assert.equal((await University.findOne({ name: second.name }).lean()).minFscPercent, 33);
});

test('world list: loading twice adds nothing the second time', async () => {
  await reset();
  source._state.cache = { at: Date.now(), rows: source.mapWorldList([{ name: 'Gamma', country: 'Peru', web_pages: ['https://g.pe'] }]) };
  assert.equal((await api('/world-list', 'POST', {})).data.added, 1);
  assert.equal((await api('/world-list', 'POST', {})).data.added, 0);
  assert.equal((await api('?world=true')).data.total, 1);
  source._state.cache = null;
});

test('report: a PDF of the picked universities; tuition and budget are saved and used', async () => {
  await reset();
  const made = await api('', 'POST', { name: 'Alpha', country: 'Canada', tuitionAmount: '20,000', tuitionCurrency: 'cad', foundationRequired: true, applySteps: ['x'.repeat(300)] });
  assert.equal(made.status, 201);
  assert.equal(made.data.tuitionAmount, 20000);
  assert.equal(made.data.tuitionCurrency, 'CAD');
  assert.equal((await api('/match', 'POST', { fscPercent: 80, maxBudget: 10000, budgetCurrency: 'CAD' })).data.total, 0);
  const found = await api('/match', 'POST', { fscPercent: 80, maxBudget: 30000, budgetCurrency: 'CAD' });
  assert.equal(found.data.sections.eligible.rows[0].foundationRequired, true);
  const response = await fetch(`${base}/report`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fscPercent: 80, studentName: 'Ali Khan \u0639\u0644\u06cc', ids: [made.data._id], maxBudget: 30000, budgetCurrency: 'CAD' }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.match(response.headers.get('content-disposition'), /Ali-Khan.*University-Report\.pdf/);
  assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.equal((await api('/report', 'POST', { fscPercent: 80, ids: [] })).status, 400);
});
