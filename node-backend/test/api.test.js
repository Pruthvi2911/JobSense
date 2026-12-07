require('./setup');
const { test, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const Resume = require('../src/db/models/Resume.model');
const aiClient = require('../src/aiClient/ai.client');

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => mock.restoreAll());

const postJson = (path, body) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const RESUME_TEXT = 'Senior Python developer, 5 years of Django and AWS.';
const AI_RESULT = {
  llm_status: 'ok',
  results: [{ job_id: 'j1', title: 'Python Dev', similarity: 0.8, fit_explanation: 'Fits.', missing_skills: [] }],
};

test('GET /health returns 200', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
});

test('unknown routes return a JSON 404', async () => {
  const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).success, false);
});

test('POST /match/jobs with resumeText forwards text and filters to the AI service', async () => {
  const match = mock.method(aiClient, 'matchResume', async () => AI_RESULT);

  const res = await postJson('/api/v1/match/jobs', {
    resumeText: RESUME_TEXT,
    filters: { tags: 'python, django', postedAfter: 1790000000 },
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.llmStatus, 'ok');
  assert.equal(body.data[0].title, 'Python Dev');
  assert.deepEqual(match.mock.calls[0].arguments.slice(0, 2), [
    RESUME_TEXT,
    { tags: ['python', 'django'], posted_after: 1790000000 },
  ]);
});

test('POST /match/jobs with resumeId loads the saved resume text', async () => {
  const id = '665f00000000000000000001';
  mock.method(Resume, 'findById', (requested) => ({
    lean: async () => (String(requested) === id ? { text: RESUME_TEXT } : null),
  }));
  const match = mock.method(aiClient, 'matchResume', async () => ({ llm_status: 'fallback', results: [] }));

  const res = await postJson('/api/v1/match/jobs', { resumeId: id });
  assert.equal(res.status, 200);
  assert.equal(match.mock.calls[0].arguments[0], RESUME_TEXT);
  assert.match((await res.json()).message, /No matching jobs/);

  const missing = await postJson('/api/v1/match/jobs', { resumeId: '665f00000000000000000002' });
  assert.equal(missing.status, 404);
});

test('POST /match/jobs validates its input', async () => {
  const cases = [
    [{}, 400],
    [{ resumeText: 'short' }, 400],
    [{ resumeId: 'not-an-id' }, 400],
    [{ resumeText: RESUME_TEXT, filters: { postedAfter: 'whenever' } }, 400],
  ];
  for (const [body, status] of cases) {
    const res = await postJson('/api/v1/match/jobs', body);
    assert.equal(res.status, status, JSON.stringify(body));
  }
});

test('POST /match/jobs maps AI service failures to 502 / 503', async () => {
  mock.method(aiClient, 'matchResume', async () => {
    throw Object.assign(new Error('boom'), { response: { status: 500 } });
  });
  assert.equal((await postJson('/api/v1/match/jobs', { resumeText: RESUME_TEXT })).status, 502);

  mock.restoreAll();
  mock.method(aiClient, 'matchResume', async () => {
    throw new Error('connect ECONNREFUSED');
  });
  assert.equal((await postJson('/api/v1/match/jobs', { resumeText: RESUME_TEXT })).status, 503);
});

test('POST /resume/upload without a file returns 400', async () => {
  const res = await fetch(`${baseUrl}/api/v1/resume/upload`, { method: 'POST', body: new FormData() });
  assert.equal(res.status, 400);
});

test('POST /resume/upload rejects non-PDF files', async () => {
  const form = new FormData();
  form.append('resumeFile', new Blob(['hello'], { type: 'text/plain' }), 'resume.txt');
  const res = await fetch(`${baseUrl}/api/v1/resume/upload`, { method: 'POST', body: form });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /Only PDF/);
});

test('POST /resume/upload rejects a corrupted PDF with 400, not 500', async () => {
  const form = new FormData();
  form.append('resumeFile', new Blob(['not really a pdf'], { type: 'application/pdf' }), 'resume.pdf');
  const res = await fetch(`${baseUrl}/api/v1/resume/upload`, { method: 'POST', body: form });
  assert.equal(res.status, 400);
});

// ---------- job stats and recent jobs (for the header and the ticker) ----------
const Job = require('../src/db/models/Job.model');

/** Records every call in a Mongoose-style query chain and resolves to `result` on .lean(). */
const chain = (result, calls = {}) => {
  const q = {};
  for (const name of ['sort', 'select', 'limit']) {
    q[name] = (arg) => {
      calls[name] = arg;
      return q;
    };
  }
  q.lean = async () => result;
  return q;
};

test('GET /jobs/stats returns the job count and the newest scrapedAt', async () => {
  mock.method(Job, 'estimatedDocumentCount', async () => 1284);
  mock.method(Job, 'findOne', () => chain({ scrapedAt: new Date('2026-12-01T10:00:00Z') }));

  const res = await fetch(`${baseUrl}/api/v1/jobs/stats`);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { totalJobs: 1284, lastUpdated: '2026-12-01T10:00:00.000Z' });
});

test('GET /jobs/stats with no jobs returns lastUpdated null', async () => {
  mock.method(Job, 'estimatedDocumentCount', async () => 0);
  mock.method(Job, 'findOne', () => chain(null));

  const body = await (await fetch(`${baseUrl}/api/v1/jobs/stats`)).json();
  assert.deepEqual(body.data, { totalJobs: 0, lastUpdated: null });
});

test('GET /jobs/recent returns title, company and url, newest first', async () => {
  const calls = {};
  const rows = [{ title: 'Backend Engineer', company: 'Acme', url: 'https://remoteok.com/1' }];
  mock.method(Job, 'find', () => chain(rows, calls));

  const res = await fetch(`${baseUrl}/api/v1/jobs/recent?limit=5`);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, rows);
  assert.equal(calls.limit, 5);
  assert.deepEqual(calls.sort, { scrapedAt: -1 });
  assert.equal(calls.select, 'title company url -_id');
});

test('GET /jobs/recent defaults a bad limit to 20 and caps a huge one at 50', async () => {
  for (const [query, expected] of [['?limit=abc', 20], ['', 20], ['?limit=100000', 50], ['?limit=-3', 20]]) {
    const calls = {};
    mock.method(Job, 'find', () => chain([], calls));
    const res = await fetch(`${baseUrl}/api/v1/jobs/recent${query}`);
    assert.equal(res.status, 200, query);
    assert.equal(calls.limit, expected, query);
    mock.restoreAll();
  }
});

// ---------- hardening: topK, helmet, rate limits, trust proxy ----------
const { createApp } = require('../src/app');

/** Starts a throwaway app with the given overrides; returns its base URL and a close function. */
const startApp = async (overrides) => {
  const s = createApp(overrides).listen(0);
  await new Promise((resolve) => s.once('listening', resolve));
  return { url: `http://127.0.0.1:${s.address().port}`, close: () => new Promise((r) => s.close(r)) };
};

test('POST /match/jobs forwards topK to the AI service', async () => {
  const match = mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  const res = await postJson('/api/v1/match/jobs', { resumeText: RESUME_TEXT, topK: 3 });
  assert.equal(res.status, 200);
  assert.equal(match.mock.calls[0].arguments[2], 3);
});

test('POST /match/jobs defaults topK to 10 and rejects 11 with 400', async () => {
  const match = mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  await postJson('/api/v1/match/jobs', { resumeText: RESUME_TEXT });
  assert.equal(match.mock.calls[0].arguments[2], 10);

  const res = await postJson('/api/v1/match/jobs', { resumeText: RESUME_TEXT, topK: 11 });
  assert.equal(res.status, 400);
});

test('security headers from helmet are set', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('match rate limit returns a JSON 429 after the limit', async () => {
  mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  const app = await startApp({ rateLimits: { match: { windowMs: 60_000, max: 2 } } });
  try {
    const send = () =>
      fetch(`${app.url}/api/v1/match/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeText: RESUME_TEXT }),
      });
    assert.equal((await send()).status, 200);
    assert.equal((await send()).status, 200);
    const limited = await send();
    assert.equal(limited.status, 429);
    const body = await limited.json();
    assert.equal(body.success, false);
    assert.match(body.message, /Too many requests/);
  } finally {
    await app.close();
  }
});

test('upload rate limit applies to /resume/upload', async () => {
  const app = await startApp({ rateLimits: { upload: { windowMs: 60_000, max: 1 } } });
  try {
    const send = () => fetch(`${app.url}/api/v1/resume/upload`, { method: 'POST', body: new FormData() });
    assert.equal((await send()).status, 400); // no file, but counted
    assert.equal((await send()).status, 429);
  } finally {
    await app.close();
  }
});

test('behind a proxy, the rate limit is per client (X-Forwarded-For), not per proxy', async () => {
  mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  const app = await startApp({ trustProxy: 1, rateLimits: { match: { windowMs: 60_000, max: 1 } } });
  try {
    const send = (ip) =>
      fetch(`${app.url}/api/v1/match/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
        body: JSON.stringify({ resumeText: RESUME_TEXT }),
      });
    assert.equal((await send('203.0.113.1')).status, 200);
    assert.equal((await send('203.0.113.2')).status, 200);
    assert.equal((await send('203.0.113.1')).status, 429);
  } finally {
    await app.close();
  }
});

// ---------- request IDs ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('responses carry a generated X-Request-Id', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.match(res.headers.get('x-request-id'), UUID);
});

test('a valid incoming X-Request-Id is echoed back', async () => {
  const res = await fetch(`${baseUrl}/health`, { headers: { 'X-Request-Id': 'abc-123' } });
  assert.equal(res.headers.get('x-request-id'), 'abc-123');
});

test('an unsafe or oversized incoming X-Request-Id is replaced', async () => {
  for (const bad of ['bad id', 'x'.repeat(65), '<script>']) {
    const res = await fetch(`${baseUrl}/health`, { headers: { 'X-Request-Id': bad } });
    const id = res.headers.get('x-request-id');
    assert.notEqual(id, bad);
    assert.match(id, UUID);
  }
});

test('match forwards the request id to the AI service', async () => {
  const match = mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  await fetch(`${baseUrl}/api/v1/match/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'abc-123' },
    body: JSON.stringify({ resumeText: RESUME_TEXT }),
  });
  assert.equal(match.mock.calls[0].arguments[3], 'abc-123');
});

test('CORS preflight (OPTIONS) requests do not use up the rate limit', async () => {
  mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  const app = await startApp({ rateLimits: { match: { windowMs: 60_000, max: 1 } } });
  try {
    const preflight = await fetch(`${app.url}/api/v1/match/jobs`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5501', 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(preflight.status, 204);
    const res = await fetch(`${app.url}/api/v1/match/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resumeText: RESUME_TEXT }),
    });
    assert.equal(res.status, 200);
  } finally {
    await app.close();
  }
});

// ---------- day 4: deferred fixes ----------

test('a rate limit of 0 turns that limit off', async () => {
  mock.method(aiClient, 'matchResume', async () => AI_RESULT);
  const app = await startApp({ rateLimits: { match: { windowMs: 60_000, max: 0 } } });
  try {
    for (let i = 0; i < 3; i += 1) {
      const res = await fetch(`${app.url}/api/v1/match/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeText: RESUME_TEXT }),
      });
      assert.equal(res.status, 200);
    }
  } finally {
    await app.close();
  }
});

test('POST /match/jobs passes timings and cached through from the AI service', async () => {
  mock.method(aiClient, 'matchResume', async () => ({
    ...AI_RESULT,
    timings: { retrieve_ms: 42.1, llm_ms: 900.5 },
    cached: true,
  }));
  const body = await (await postJson('/api/v1/match/jobs', { resumeText: RESUME_TEXT })).json();
  assert.deepEqual(body.timings, { retrieve_ms: 42.1, llm_ms: 900.5 });
  assert.equal(body.cached, true);
});
