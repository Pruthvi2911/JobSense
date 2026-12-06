require('./setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildJobQuery, triggerScraping } = require('../src/jobs/job.service');
const { summarizeScrapeResults } = require('../src/jobs/job.controller');
const { htmlToText, mapRemoteOkEntry, SOURCE_NAME } = require('../src/scrapers/remoteOkClient');

test('buildJobQuery: empty filters give an empty query', () => {
  assert.deepEqual(buildJobQuery({}), {});
});

test('buildJobQuery: escapes regex characters and keeps isRemote=false', () => {
  const query = buildJobQuery({ title: 'C++', isRemote: false, searchTerm: 'node.js' });
  assert.deepEqual(query.$and[0], { isRemote: false });
  assert.deepEqual(query.$and[1], { title: { $regex: 'C\\+\\+', $options: 'i' } });
  assert.equal(query.$and[2].$or.length, 4);
  assert.equal(query.$and[2].$or[0].title.$regex, 'node\\.js');
});

test('triggerScraping: reports success, failure and unknown sources', async () => {
  const scrapers = {
    good: async () => ({ jobsAdded: 3 }),
    bad: async () => {
      throw new Error('upstream down');
    },
  };

  const results = await triggerScraping(undefined, scrapers);
  assert.deepEqual(results, [
    { jobsAdded: 3, source: 'good', status: 'success' },
    { source: 'bad', status: 'failed', error: 'upstream down' },
  ]);

  const [missing] = await triggerScraping('nope', scrapers);
  assert.equal(missing.status, 'not_found');
});

test('summarizeScrapeResults: maps outcomes to HTTP statuses', () => {
  assert.equal(summarizeScrapeResults([{ status: 'success' }]).httpStatus, 200);
  assert.equal(summarizeScrapeResults([{ status: 'success' }, { status: 'failed' }]).httpStatus, 207);
  assert.equal(summarizeScrapeResults([{ status: 'failed' }]).httpStatus, 502);
  assert.equal(summarizeScrapeResults([{ status: 'not_found' }]).httpStatus, 404);
});

test('htmlToText: strips tags, scripts and extra whitespace', () => {
  const html = '<p>Build  <b>APIs</b></p>\n<script>alert(1)</script><style>p{}</style><ul><li>Node</li></ul>';
  assert.equal(htmlToText(html), 'Build APIs Node');
  assert.equal(htmlToText(''), '');
});

test('mapRemoteOkEntry: maps a valid entry and rejects incomplete ones', () => {
  const entry = {
    id: 42,
    position: 'Backend Engineer',
    company: 'Acme',
    url: 'https://remoteok.com/l/42',
    description: '<p>Write Go</p>',
    tags: ['go'],
    epoch: 1700000000,
  };

  const job = mapRemoteOkEntry(entry);
  assert.equal(job.title, 'Backend Engineer');
  assert.equal(job.parsedDescription, 'Write Go');
  assert.equal(job.location, 'Remote');
  assert.equal(job.source, SOURCE_NAME);
  assert.equal(job.isRemote, true);
  assert.equal(job.postedDate.getTime(), 1700000000 * 1000);

  assert.equal(mapRemoteOkEntry({ ...entry, url: undefined }), null);
  assert.equal(mapRemoteOkEntry({ legal: 'notice' }), null);
});

const { isFresh } = require('../src/scrapers/remoteOkClient');

test('isFresh: jobs posted before the max age are skipped, so prune and scrape do not fight', () => {
  const now = new Date('2026-12-06T00:00:00Z');
  const daysAgo = (d) => ({ postedDate: new Date(now.getTime() - d * 86400000) });
  assert.equal(isFresh(daysAgo(10), { maxAgeDays: 45, now }), true);
  assert.equal(isFresh(daysAgo(44.9), { maxAgeDays: 45, now }), true);
  assert.equal(isFresh(daysAgo(46), { maxAgeDays: 45, now }), false);
  assert.equal(isFresh(daysAgo(400), { maxAgeDays: 0, now }), true); // 0 = keep forever
});
