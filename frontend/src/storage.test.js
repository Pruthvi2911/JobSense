import { describe, expect, test } from 'vitest';
import { EMPTY, KEY, load, save } from './storage.js';

describe('storage', () => {
  test('loads the empty state when nothing is stored', () => {
    expect(load()).toEqual(EMPTY);
  });

  test('round-trips what was saved', () => {
    const state = {
      resume: { resumeId: 'abc', filename: 'cv.pdf', text: 'Python dev' },
      filters: { tags: 'python', postedWithin: 7 },
      results: [{ job_id: 'j1', title: 'Backend' }],
      llmStatus: 'ok',
      saved: [{ job_id: 'j2', title: 'Saved one', savedAt: 1 }],
    };
    save(state);
    expect(load()).toEqual(state);
  });

  test('ignores keys that are not part of the stored state', () => {
    save({ ...EMPTY, view: 'saved', loading: true });
    expect(load()).toEqual(EMPTY);
  });

  test('discards corrupt JSON', () => {
    localStorage.setItem(KEY, '{not json');
    expect(load()).toEqual(EMPTY);
  });

  test('discards data from another version', () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 0, saved: [{ job_id: 'x' }] }));
    expect(load()).toEqual(EMPTY);
  });

  test('discards fields with the wrong shape but keeps the rest', () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, saved: 'oops', results: [{ job_id: 'j1' }] }));
    expect(load()).toEqual({ ...EMPTY, results: [{ job_id: 'j1' }] });
  });
});
