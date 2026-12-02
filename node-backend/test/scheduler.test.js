require('./setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createScrapeScheduler } = require('../src/jobs/scheduler');

test('runNow returns "skipped" while a run is in progress', async () => {
  let finish;
  let calls = 0;
  const scheduler = createScrapeScheduler({
    intervalMs: 1000,
    runScrape: () => {
      calls++;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });

  const first = scheduler.runNow();
  assert.equal(await scheduler.runNow(), 'skipped');
  finish();
  assert.equal(await first, 'ran');
  assert.equal(calls, 1);
});

test('start schedules runNow every intervalMs and stop clears it', async () => {
  const scheduled = [];
  const cleared = [];
  let calls = 0;
  const scheduler = createScrapeScheduler({
    intervalMs: 3_600_000,
    runScrape: async () => {
      calls++;
    },
    setIntervalFn: (fn, ms) => {
      scheduled.push({ fn, ms });
      return 'handle-1';
    },
    clearIntervalFn: (handle) => cleared.push(handle),
  });

  scheduler.start();
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].ms, 3_600_000);

  await scheduled[0].fn();
  assert.equal(calls, 1);

  scheduler.stop();
  assert.deepEqual(cleared, ['handle-1']);
});

test('a failing scrape does not block the next one', async () => {
  let attempt = 0;
  const scheduler = createScrapeScheduler({
    intervalMs: 1000,
    runScrape: async () => {
      attempt++;
      if (attempt === 1) throw new Error('RemoteOK down');
    },
  });

  assert.equal(await scheduler.runNow(), 'ran');
  assert.equal(await scheduler.runNow(), 'ran');
  assert.equal(attempt, 2);
});
