require('./setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildFilters } = require('../src/match/match.controller');
const { toIndexPayload } = require('../src/aiClient/ai.client');
const { escapeRegex } = require('../src/utils/escapeRegex');

test('buildFilters: returns undefined when nothing useful is given', () => {
  assert.equal(buildFilters(), undefined);
  assert.equal(buildFilters({ tags: ' , ', location: '  ', postedAfter: '' }), undefined);
});

test('buildFilters: accepts tags as an array or a comma-separated string', () => {
  assert.deepEqual(buildFilters({ tags: [' python ', 'react', ''] }), { tags: ['python', 'react'] });
  assert.deepEqual(buildFilters({ tags: 'python, react' }), { tags: ['python', 'react'] });
});

test('buildFilters: postedAfter as a date, epoch number or epoch string', () => {
  assert.deepEqual(buildFilters({ postedAfter: '2026-10-01' }), {
    posted_after: Date.UTC(2026, 9, 1) / 1000,
  });
  assert.deepEqual(buildFilters({ postedAfter: 1790000000 }), { posted_after: 1790000000 });
  assert.deepEqual(buildFilters({ postedAfter: '1790000000' }), { posted_after: 1790000000 });
});

test('buildFilters: rejects an unparseable postedAfter with a 400', () => {
  assert.throws(() => buildFilters({ postedAfter: 'last tuesday' }), (err) => err.statusCode === 400);
});

test('toIndexPayload: maps a Mongo job to the FastAPI /index shape', () => {
  const payload = toIndexPayload({
    _id: { toString: () => '665f00000000000000000001' },
    title: 'Dev',
    company: 'Acme',
    url: 'https://x.test/1',
    parsedDescription: 'Build things',
    postedDate: new Date('2026-01-01T00:00:00Z'),
  });
  assert.deepEqual(payload, {
    job_id: '665f00000000000000000001',
    title: 'Dev',
    company: 'Acme',
    location: 'Remote',
    url: 'https://x.test/1',
    tags: [],
    posted_date: Date.UTC(2026, 0, 1) / 1000,
    description: 'Build things',
  });
});

test('toIndexPayload: posted_date falls back to createdAt, then 0', () => {
  assert.equal(toIndexPayload({ _id: 1, createdAt: new Date(5000) }).posted_date, 5);
  assert.equal(toIndexPayload({ _id: 1 }).posted_date, 0);
});

test('escapeRegex: user input is matched literally', () => {
  const pattern = new RegExp(escapeRegex('C++ (senior)'), 'i');
  assert.ok(pattern.test('Looking for a c++ (Senior) dev'));
  assert.ok(!pattern.test('C (senior)'));
  assert.doesNotThrow(() => new RegExp(escapeRegex('*'), 'i'));
});

const { parseTopK } = require('../src/match/match.controller');

test('parseTopK: defaults to 10 and accepts 1-10 as numbers or numeric strings', () => {
  assert.equal(parseTopK(undefined), 10);
  assert.equal(parseTopK(null), 10);
  assert.equal(parseTopK('5'), 5);
  assert.equal(parseTopK(7), 7);
  assert.equal(parseTopK(1), 1);
  assert.equal(parseTopK(10), 10);
});

test('parseTopK: rejects out-of-range or non-integer values with a 400', () => {
  for (const bad of [0, 11, -1, 'abc', 5.5, '5.5', '']) {
    assert.throws(() => parseTopK(bad), (err) => err.statusCode === 400, String(bad));
  }
});

const Resume = require('../src/db/models/Resume.model');

test('Resume documents expire 30 days after createdAt (TTL index)', () => {
  const ttl = Resume.schema.indexes().find(([fields]) => fields.createdAt === 1);
  assert.ok(ttl, 'expected an index on createdAt');
  assert.equal(ttl[1].expireAfterSeconds, 30 * 24 * 60 * 60);
});
