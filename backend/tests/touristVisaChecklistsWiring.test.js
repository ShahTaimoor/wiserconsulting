'use strict';

// The admin checklist routes through the REAL backend/index.js: they work with the real parsers and guards, they have their own rate
// limit instead of the general one, and they are closed while the Tourist Visa switch is off. Made-up data, in-memory database.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const User = require('../models/User');
const { startIndex, waitUntilUp, rawRequest } = require('./helpers/childApp');

const JWT_SECRET = 'test-only-jwt-secret';
const ORIGIN = 'http://localhost:3000';

let replSet;
let open;
let closed;
let token;

const env = (enabled) => ({
  MONGODB_URI: replSet.getUri(),
  JWT_SECRET,
  FRONTEND_URL: ORIGIN,
  NODE_ENV: 'test',
  SECURITY_LOG: 'off',
  TOURIST_VISA_ENABLED: enabled,
  FIELD_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
});

before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replSet.getUri());
  const user = await User.create({ name: 'Wiring Admin', email: 'wiring.admin@example.com', password: 'not-a-real-password', role: 1 });
  token = jwt.sign({ id: String(user._id) }, JWT_SECRET, { expiresIn: '1h' });
  open = await startIndex(env('true'));
  closed = await startIndex(env('false'));
  await Promise.all([waitUntilUp(open), waitUntilUp(closed)]);
}, { timeout: 120000 });

after(async () => {
  if (open) await open.stop();
  if (closed) await closed.stop();
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

const request = (app, method, path, { auth = true, body } = {}) =>
  rawRequest(app.port, {
    method,
    path: `/api/tourist-visa/admin${path}`,
    headers: {
      Origin: ORIGIN,
      ...(auth ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
    },
    body,
  });

test('an administrator can seed and publish through the real server', async () => {
  const seeded = await request(open, 'POST', '/checklists/seed-uk');
  assert.equal(seeded.status, 201, seeded.text);
  const { id, revision } = seeded.json.data.checklist;
  const published = await request(open, 'POST', `/checklists/${id}/publish`, { body: JSON.stringify({ revision }) });
  assert.equal(published.status, 200, published.text);
  assert.equal(published.headers['cache-control'], 'no-store');
});

test('the checklist paths have their own limit, not the general one, signed in or not', async () => {
  for (const path of ['/checklists', '/visa-types', '/Checklists']) {
    assert.equal((await request(open, 'GET', path)).headers['ratelimit-limit'], '600', path);
  }
  // The other admin routes keep the general limit.
  assert.equal((await request(open, 'GET', '/applications/0123456789abcdef01234567/notes')).headers['ratelimit-limit'], '100');
  // More than the general limit allows, with no token: all 401, none 429.
  const statuses = new Set();
  for (let i = 0; i < 110; i += 1) statuses.add((await request(open, 'GET', '/checklists', { auth: false })).status);
  assert.deepEqual([...statuses], [401]);
  assert.equal((await request(open, 'GET', '/checklists')).status, 200);
});

test('while the Tourist Visa switch is off the checklist routes are closed', async () => {
  for (const [method, path] of [['GET', '/checklists'], ['GET', '/visa-types'], ['POST', '/checklists/seed-uk']]) {
    assert.equal((await request(closed, method, path)).status, 404, `${method} ${path}`);
  }
});
