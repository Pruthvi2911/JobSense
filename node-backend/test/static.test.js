require('./setup');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/app');

// A stand-in for frontend/dist, so the test doesn't need a real Vite build.
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'jobsense-dist-'));
fs.mkdirSync(path.join(dist, 'assets'));
fs.writeFileSync(path.join(dist, 'index.html'), '<!DOCTYPE html><div id="root"></div>');
fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1);');

let server;
let baseUrl;

before(async () => {
  server = createApp({ frontendDir: dist }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  fs.rmSync(dist, { recursive: true, force: true });
  return new Promise((resolve) => server.close(resolve));
});

test('serves index.html at the root', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /id="root"/);
});

test('serves built assets', async () => {
  const res = await fetch(`${baseUrl}/assets/app.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
});

test('falls back to index.html for other page GETs', async () => {
  const res = await fetch(`${baseUrl}/saved`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /id="root"/);
});

test('an unknown /api path is still a JSON 404, not the app', async () => {
  const res = await fetch(`${baseUrl}/api/v1/nope`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.equal((await res.json()).success, false);
});

test('a missing asset is a 404, not index.html', async () => {
  const res = await fetch(`${baseUrl}/assets/missing.js`);
  assert.equal(res.status, 404);
});

test('the health check still answers JSON', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal((await res.json()).status, 'healthy');
});

test('the page is sent with a same-origin script policy', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
});
