import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError, getRecent, getStats, matchJobs, uploadResume } from './api.js';

const reply = (status, body) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => vi.unstubAllGlobals());

describe('api', () => {
  test('matchJobs posts JSON and returns the data and llmStatus', async () => {
    const fetchMock = vi.fn(() => reply(200, { success: true, llmStatus: 'ok', data: [{ job_id: 'j1' }] }));
    vi.stubGlobal('fetch', fetchMock);

    const out = await matchJobs({ resumeText: 'Python developer', filters: { tags: ['python'] } });

    expect(out).toEqual({ llmStatus: 'ok', results: [{ job_id: 'j1' }] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/match/jobs');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ resumeText: 'Python developer', filters: { tags: ['python'] } });
  });

  test('uploadResume sends multipart form data under resumeFile', async () => {
    const fetchMock = vi.fn(() => reply(200, { data: { resumeId: 'r1', originalFilename: 'cv.pdf', parsedText: 'hi' } }));
    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' });
    const out = await uploadResume(file);

    expect(out).toEqual({ resumeId: 'r1', originalFilename: 'cv.pdf', parsedText: 'hi' });
    const body = fetchMock.mock.calls[0][1].body;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('resumeFile').name).toBe('cv.pdf');
  });

  test('a non-2xx reply throws ApiError with the server message and status', async () => {
    vi.stubGlobal('fetch', vi.fn(() => reply(429, { success: false, message: 'Too many requests.' })));
    const err = await matchJobs({ resumeText: 'x'.repeat(20) }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(429);
    expect(err.message).toBe('Too many requests.');
  });

  test('a reply that is not JSON still throws a readable ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('<html>Bad Gateway</html>', { status: 502 }))));
    const err = await getStats().catch((e) => e);
    expect(err.status).toBe(502);
    expect(err.message).toMatch(/502/);
  });

  test('a network failure throws ApiError with status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const err = await getRecent(5).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });

  test('getRecent asks for the given limit', async () => {
    const fetchMock = vi.fn(() => reply(200, { data: [{ title: 'Dev', company: 'Co', url: 'u' }] }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await getRecent(20)).toEqual([{ title: 'Dev', company: 'Co', url: 'u' }]);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/jobs/recent?limit=20');
  });
});
