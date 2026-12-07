import { afterEach, describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App.jsx';
import { KEY } from './storage.js';
import { SAMPLE_RESUME } from './sample-resume.js';

const JOB = {
  job_id: 'j1',
  title: 'Backend Engineer',
  company: 'Ledgerline',
  url: 'https://remoteok.com/remote-jobs/1',
  location: 'remote',
  tags: ['python'],
  posted_date: 1_790_000_000,
  similarity: 0.82,
  fit_explanation: 'Your Django work maps onto their API.',
  missing_skills: ['Kafka'],
};

const json = (status, body) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

/** Routes fetch by path. `match` may be a function (body) => Response promise. */
function mockApi({ match, upload } = {}) {
  const calls = { match: [], upload: 0 };
  const fetchMock = vi.fn((url, init = {}) => {
    if (url.startsWith('/api/v1/jobs/stats')) return json(200, { data: { totalJobs: 211, lastUpdated: null } });
    if (url.startsWith('/api/v1/jobs/recent')) return json(200, { data: [{ title: 'Data Engineer', company: 'Quanta', url: 'https://x' }] });
    if (url === '/api/v1/match/jobs') {
      const body = JSON.parse(init.body);
      calls.match.push(body);
      return match ? match(body, calls.match.length) : json(200, { llmStatus: 'ok', data: [JOB] });
    }
    if (url === '/api/v1/resume/upload') {
      calls.upload += 1;
      return upload ? upload() : json(200, { data: { resumeId: 'r1', originalFilename: 'cv.pdf', parsedText: 'Python developer, Django.' } });
    }
    return json(404, { message: 'nope' });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const stored = () => JSON.parse(localStorage.getItem(KEY));
const pdf = () => new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' });

afterEach(() => vi.unstubAllGlobals());

describe('App', () => {
  test('first visit shows the hero and the ticker, and runs no match', async () => {
    const calls = mockApi();
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/actually/);
    expect(await screen.findByText('211 jobs indexed')).toBeInTheDocument();
    expect(await screen.findByTestId('ticker')).toHaveTextContent('Data Engineer');
    expect(calls.match).toHaveLength(0);
  });

  test('the sample resume matches with resumeText and shows results', async () => {
    const calls = mockApi();
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));

    expect(await screen.findByRole('button', { name: 'Backend Engineer' })).toBeInTheDocument();
    expect(calls.match[0]).toEqual({ resumeText: SAMPLE_RESUME });
    expect(stored().results).toHaveLength(1);
  });

  test('uploading a PDF matches by resumeId', async () => {
    const calls = mockApi();
    render(<App />);
    await userEvent.upload(screen.getByTestId('file-input'), pdf());
    expect(await screen.findByRole('button', { name: 'Backend Engineer' })).toBeInTheDocument();
    expect(calls.match[0]).toEqual({ resumeId: 'r1' });
    expect(screen.getByText('cv.pdf')).toBeInTheDocument();
  });

  test('a scanned PDF (no text) says so and stays on the home screen', async () => {
    const calls = mockApi({ upload: () => json(200, { data: { resumeId: null, originalFilename: 'scan.pdf', parsedText: '' } }) });
    render(<App />);
    await userEvent.upload(screen.getByTestId('file-input'), pdf());
    expect(await screen.findByRole('alert')).toHaveTextContent(/scanned image/);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(calls.match).toHaveLength(0);
  });

  test('a reload restores the last results without calling match', async () => {
    const calls = mockApi();
    const { unmount } = render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    await screen.findByRole('button', { name: 'Backend Engineer' });
    unmount();

    render(<App />);
    expect(screen.getByRole('button', { name: 'Backend Engineer' })).toBeInTheDocument();
    expect(calls.match).toHaveLength(1);
  });

  test('corrupt storage loads the empty home screen', () => {
    mockApi();
    localStorage.setItem(KEY, '{"version":1,"resume":');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  test('saved jobs survive a reload and Start over', async () => {
    mockApi();
    const { unmount } = render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save: Backend Engineer' }));
    unmount();

    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^saved/i }));
    expect(screen.getByRole('button', { name: 'Backend Engineer' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove: Backend Engineer' }));
    expect(screen.getByText(/Nothing saved yet/)).toBeInTheDocument();
  });

  test('an expired resumeId is retried once with the stored text', async () => {
    const calls = mockApi({
      match: (body) => (body.resumeId ? json(404, { message: 'Resume not found.' }) : json(200, { llmStatus: 'ok', data: [JOB] })),
    });
    localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        resume: { resumeId: 'old', filename: 'cv.pdf', text: 'Python developer, Django.' },
        filters: { tags: '', postedWithin: 0 },
        results: [],
        llmStatus: null,
        saved: [],
      })
    );
    render(<App />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /posted/i }), '30');

    expect(await screen.findByRole('button', { name: 'Backend Engineer' })).toBeInTheDocument();
    expect(calls.match[0].resumeId).toBe('old');
    expect(calls.match[1]).toMatchObject({ resumeText: 'Python developer, Django.' });
    expect(calls.match[1].filters.postedAfter).toEqual(expect.any(Number));
    expect(stored().resume.resumeId).toBeNull();
  });

  test('a rate-limited match shows a plain message and Retry works', async () => {
    const calls = mockApi({
      match: (body, n) => (n === 1 ? json(429, { message: 'Too many requests' }) : json(200, { llmStatus: 'ok', data: [JOB] })),
    });
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many tries/);

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Backend Engineer' })).toBeInTheDocument();
    expect(calls.match).toHaveLength(2);
  });

  test('when the AI service is down the message says so', async () => {
    mockApi({ match: () => json(503, { message: 'The AI service is unavailable or timed out.' }) });
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/isn't responding/);
  });

  test('the LLM fallback shows one quiet line and the jobs', async () => {
    mockApi({ match: () => json(200, { llmStatus: 'fallback', data: [{ ...JOB, fit_explanation: null, missing_skills: [] }] }) });
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    expect(await screen.findByText(/Explanations are unavailable right now/)).toBeInTheDocument();
    expect(screen.getByText('82%')).toBeInTheDocument();
  });

  test('a reply to an older filter change never overwrites a newer one', async () => {
    let releaseFirst;
    mockApi({
      match: (body, n) => {
        if (n === 2) return new Promise((resolve) => (releaseFirst = () => resolve(new Response(JSON.stringify({ llmStatus: 'ok', data: [{ ...JOB, job_id: 'old', title: 'Stale Job' }] }), { status: 200 }))));
        return json(200, { llmStatus: 'ok', data: [{ ...JOB, title: n === 3 ? 'Fresh Job' : JOB.title }] });
      },
    });
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    await screen.findByRole('button', { name: 'Backend Engineer' });

    const posted = screen.getByRole('combobox', { name: /posted/i });
    await userEvent.selectOptions(posted, '7');
    await userEvent.selectOptions(posted, '30');
    expect(await screen.findByRole('button', { name: 'Fresh Job' })).toBeInTheDocument();

    releaseFirst();
    await waitFor(() => expect(screen.queryByText('Stale Job')).toBeNull());
    expect(screen.getByRole('button', { name: 'Fresh Job' })).toBeInTheDocument();
  });
});
