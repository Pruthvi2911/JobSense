require('./setup');
const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const Job = require('../src/db/models/Job.model');
const aiClient = require('../src/aiClient/ai.client');
const { pruneStaleJobs, syncIndex } = require('../src/jobs/indexSync');

afterEach(() => mock.restoreAll());

/** Job.find(...).select(...).lean() resolving to `rows`; records the query. */
const stubFind = (rowsFor) => {
  const queries = [];
  mock.method(Job, 'find', (query) => {
    queries.push(query);
    const rows = rowsFor(query);
    const q = { select: () => q, lean: async () => rows };
    return q;
  });
  return queries;
};

test('pruneStaleJobs deletes jobs older than the cutoff from Mongo and the index', async () => {
  const now = new Date('2026-12-06T00:00:00Z');
  const queries = stubFind(() => [{ _id: 'old1' }, { _id: 'old2' }]);
  const deleteMany = mock.method(Job, 'deleteMany', async () => ({ deletedCount: 2 }));
  const deleteFromIndex = mock.method(aiClient, 'deleteFromIndex', async () => ({ deleted: 2 }));

  const result = await pruneStaleJobs({ maxAgeDays: 45, now });

  const cutoff = new Date('2026-10-22T00:00:00Z');
  assert.deepEqual(queries[0], {
    $or: [{ postedDate: { $lt: cutoff } }, { postedDate: null, scrapedAt: { $lt: cutoff } }],
  });
  assert.deepEqual(deleteMany.mock.calls[0].arguments[0], { _id: { $in: ['old1', 'old2'] } });
  assert.deepEqual(deleteFromIndex.mock.calls[0].arguments[0], ['old1', 'old2']);
  assert.deepEqual(result, { deleted: 2 });
});

test('pruneStaleJobs does nothing when no job is old enough', async () => {
  stubFind(() => []);
  const deleteMany = mock.method(Job, 'deleteMany', async () => ({}));
  const deleteFromIndex = mock.method(aiClient, 'deleteFromIndex', async () => ({}));

  assert.deepEqual(await pruneStaleJobs({ maxAgeDays: 45 }), { deleted: 0 });
  assert.equal(deleteMany.mock.callCount(), 0);
  assert.equal(deleteFromIndex.mock.callCount(), 0);
});

test('pruneStaleJobs still deletes from Mongo if the AI service is down (sync cleans up later)', async () => {
  stubFind(() => [{ _id: 'old1' }]);
  const deleteMany = mock.method(Job, 'deleteMany', async () => ({}));
  mock.method(aiClient, 'deleteFromIndex', async () => {
    throw new Error('ECONNREFUSED');
  });

  assert.deepEqual(await pruneStaleJobs({ maxAgeDays: 45 }), { deleted: 1 });
  assert.equal(deleteMany.mock.callCount(), 1);
});

test('syncIndex indexes Mongo jobs missing from Chroma and removes orphans', async () => {
  const mongoJobs = [{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }];
  stubFind((query) => (query && query._id ? mongoJobs.filter((j) => query._id.$in.includes(j._id)) : mongoJobs));
  mock.method(aiClient, 'getIndexIds', async () => ['a', 'zombie']);
  const bulk = mock.method(aiClient, 'indexJobsBulk', async (jobs) => ({ indexed: jobs.length }));
  const deleteFromIndex = mock.method(aiClient, 'deleteFromIndex', async () => ({}));

  const result = await syncIndex();

  assert.deepEqual(bulk.mock.calls[0].arguments[0].map((j) => j._id), ['b', 'c']);
  assert.deepEqual(deleteFromIndex.mock.calls[0].arguments[0], ['zombie']);
  assert.deepEqual(result, { indexed: 2, removed: 1 });
});

test('syncIndex sends missing jobs in batches of 100', async () => {
  const mongoJobs = Array.from({ length: 250 }, (_, i) => ({ _id: `j${i}` }));
  stubFind((query) => (query && query._id ? mongoJobs.filter((j) => query._id.$in.includes(j._id)) : mongoJobs));
  mock.method(aiClient, 'getIndexIds', async () => []);
  const bulk = mock.method(aiClient, 'indexJobsBulk', async (jobs) => ({ indexed: jobs.length }));
  mock.method(aiClient, 'deleteFromIndex', async () => ({}));

  const result = await syncIndex();

  assert.deepEqual(bulk.mock.calls.map((c) => c.arguments[0].length), [100, 100, 50]);
  assert.deepEqual(result, { indexed: 250, removed: 0 });
});

test('syncIndex with everything in sync makes no changes', async () => {
  stubFind(() => [{ _id: 'a' }]);
  mock.method(aiClient, 'getIndexIds', async () => ['a']);
  const bulk = mock.method(aiClient, 'indexJobsBulk', async () => ({}));
  const deleteFromIndex = mock.method(aiClient, 'deleteFromIndex', async () => ({}));

  assert.deepEqual(await syncIndex(), { indexed: 0, removed: 0 });
  assert.equal(bulk.mock.callCount(), 0);
  assert.equal(deleteFromIndex.mock.callCount(), 0);
});
