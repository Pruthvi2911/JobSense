import { describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JobList from './JobList.jsx';
import ResultsBar, { TAGS_DEBOUNCE_MS } from './ResultsBar.jsx';
import { sortJobs } from '../jobs.js';

const job = (over = {}) => ({
  job_id: 'j1',
  title: 'Backend Engineer',
  company: 'Ledgerline',
  url: 'https://remoteok.com/remote-jobs/1',
  location: 'remote, eu',
  tags: ['python', 'django'],
  posted_date: 0,
  similarity: 0.87,
  fit_explanation: 'Your Django work maps onto their API. Second sentence.',
  missing_skills: ['Kafka', 'Terraform'],
  ...over,
});

const list = (jobs, props = {}) =>
  render(<JobList title="Matches" jobs={jobs} savedIds={new Set()} onSave={() => {}} empty="None." {...props} />);

describe('JobList', () => {
  test('shows rank, title, the first sentence of why it fits, missing skills and match %', () => {
    list([job()]);
    const row = screen.getByRole('listitem');
    expect(row).toHaveTextContent('(01)');
    expect(row).toHaveTextContent('Your Django work maps onto their API.');
    expect(row).not.toHaveTextContent('Second sentence.');
    expect(row).toHaveTextContent('− Kafka');
    expect(row).toHaveTextContent('87%');
    expect(row).toHaveTextContent('Remote, EU');
  });

  test('HTML in scraped job text shows as text, not markup', () => {
    const { container } = list([job({ title: '<img src=x onerror=alert(1)>Dev', company: '<b>Co</b>' })]);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>Dev')).toBeInTheDocument();
  });

  test('clicking the title expands the detail and sets aria-expanded', async () => {
    list([job()]);
    const title = screen.getByRole('button', { name: 'Backend Engineer' });
    expect(title).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(title);
    expect(title).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Second sentence\./)).toBeInTheDocument();
    const apply = screen.getByRole('link', { name: /apply on remote ok/i });
    expect(apply).toHaveAttribute('href', 'https://remoteok.com/remote-jobs/1');
    expect(apply).toHaveAttribute('rel', 'noopener noreferrer');
    await userEvent.click(title);
    expect(title).toHaveAttribute('aria-expanded', 'false');
  });

  test('a job with an unsafe URL gets no apply link', async () => {
    list([job({ url: 'javascript:alert(1)' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Backend Engineer' }));
    expect(screen.queryByRole('link', { name: /apply/i })).toBeNull();
  });

  test('without an explanation the row still shows the match and the detail says why', async () => {
    list([job({ fit_explanation: null, missing_skills: [] })]);
    expect(screen.getByRole('listitem')).toHaveTextContent('87%');
    await userEvent.click(screen.getByRole('button', { name: 'Backend Engineer' }));
    expect(screen.getByText(/No explanation right now/)).toBeInTheDocument();
  });

  test('Save calls onSave without expanding the row', async () => {
    const onSave = vi.fn();
    list([job()], { onSave });
    await userEvent.click(screen.getByRole('button', { name: 'Save: Backend Engineer' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ job_id: 'j1' }));
    expect(screen.getByRole('button', { name: 'Backend Engineer' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('a saved job shows as pressed', () => {
    list([job()], { savedIds: new Set(['j1']) });
    expect(screen.getByRole('button', { name: 'Saved: Backend Engineer' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('shows the empty message when there are no jobs', () => {
    list([]);
    expect(screen.getByText('None.')).toBeInTheDocument();
  });
});

describe('sortJobs', () => {
  const jobs = [job({ job_id: 'a', posted_date: 100 }), job({ job_id: 'b', posted_date: 0 }), job({ job_id: 'c', posted_date: 300 })];
  test('best match keeps the server order', () => {
    expect(sortJobs(jobs, 'match').map((j) => j.job_id)).toEqual(['a', 'b', 'c']);
  });
  test('newest first, unknown dates last', () => {
    expect(sortJobs(jobs, 'new').map((j) => j.job_id)).toEqual(['c', 'a', 'b']);
  });
});

describe('ResultsBar', () => {
  const bar = (props = {}) =>
    render(
      <ResultsBar
        resume={{ filename: 'cv.pdf', text: 'Python developer' }}
        filters={{ tags: '', postedWithin: 0 }}
        sort="match"
        onFilters={() => {}}
        onSort={() => {}}
        onReplace={() => {}}
        onReplaceError={() => {}}
        onStartOver={() => {}}
        {...props}
      />
    );

  test('tags re-match only after typing pauses', () => {
    vi.useFakeTimers();
    try {
      const onFilters = vi.fn();
      bar({ onFilters });
      const input = screen.getByRole('textbox', { name: /tags/i });
      fireEvent.change(input, { target: { value: 'pyth' } });
      act(() => vi.advanceTimersByTime(TAGS_DEBOUNCE_MS - 100));
      fireEvent.change(input, { target: { value: 'python' } });
      act(() => vi.advanceTimersByTime(TAGS_DEBOUNCE_MS - 100));
      expect(onFilters).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(100));
      expect(onFilters).toHaveBeenCalledTimes(1);
      expect(onFilters).toHaveBeenCalledWith({ tags: 'python' });
    } finally {
      vi.useRealTimers();
    }
  });

  test('the posted filter re-matches at once', async () => {
    const onFilters = vi.fn();
    bar({ onFilters });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /posted/i }), '7');
    expect(onFilters).toHaveBeenCalledWith({ postedWithin: 7 });
  });

  test('View text shows the parsed resume', async () => {
    bar();
    await userEvent.click(screen.getByRole('button', { name: 'View text' }));
    expect(screen.getByText('Python developer')).toBeInTheDocument();
  });

  test('Replace with a non-PDF reports an error instead of uploading', () => {
    const onReplace = vi.fn();
    const onReplaceError = vi.fn();
    bar({ onReplace, onReplaceError });
    fireEvent.change(screen.getByTestId('replace-input'), {
      target: { files: [new File(['x'], 'cv.png', { type: 'image/png' })] },
    });
    expect(onReplace).not.toHaveBeenCalled();
    expect(onReplaceError).toHaveBeenCalledWith(expect.stringMatching(/not a PDF/));
  });

  test('Start over calls onStartOver', async () => {
    const onStartOver = vi.fn();
    bar({ onStartOver });
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(onStartOver).toHaveBeenCalled();
  });
});
