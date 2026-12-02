require('./setup');
const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const config = require('../src/config');
const requireAdmin = require('../src/middlewares/requireAdmin');
const { errorConverter, errorHandler } = require('../src/middlewares/errorHandler');

// A tiny app with only the guard and a stub handler, so no real scrape ever runs.
const app = express();
app.post('/scrape', requireAdmin, (req, res) => res.json({ ok: true }));
app.use(errorConverter);
app.use(errorHandler);

let server;
let url;
const originalToken = config.adminToken;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${server.address().port}/scrape`;
});
after(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => {
  config.adminToken = originalToken;
});

const post = (headers = {}) => fetch(url, { method: 'POST', headers });

test('scrape is disabled (403) when ADMIN_TOKEN is not set', async () => {
  config.adminToken = '';
  assert.equal((await post({ 'X-Admin-Token': '' })).status, 403);
  assert.equal((await post()).status, 403);
});

test('scrape rejects a missing, empty or wrong token', async () => {
  config.adminToken = 's3cret-token';
  assert.equal((await post()).status, 403);
  assert.equal((await post({ 'X-Admin-Token': '' })).status, 403);
  assert.equal((await post({ 'X-Admin-Token': 'wrong' })).status, 403);
  assert.equal((await post({ 'X-Admin-Token': 's3cret-tokenX' })).status, 403);
});

test('scrape runs with the right token', async () => {
  config.adminToken = 's3cret-token';
  const res = await post({ 'X-Admin-Token': 's3cret-token' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});
