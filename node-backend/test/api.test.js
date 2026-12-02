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
  assert.deepEqual(match.mock.calls[0].arguments, [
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
