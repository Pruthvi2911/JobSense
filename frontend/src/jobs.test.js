import { expect, test } from 'vitest';
import { matchInput, snapshot } from './jobs.js';

const NOW = Date.parse('2026-12-07T00:00:00Z');

test('matchInput uses the resume id when there is one', () => {
  expect(matchInput({ resumeId: 'r1', text: 'x' }, { tags: '', postedWithin: 0 })).toEqual({ resumeId: 'r1' });
});

test('matchInput sends text, split tags and postedAfter in epoch seconds', () => {
  expect(matchInput({ resumeId: null, text: 'cv' }, { tags: ' python, ,react ', postedWithin: 7 }, NOW)).toEqual({
    resumeText: 'cv',
    filters: { tags: ['python', 'react'], postedAfter: NOW / 1000 - 7 * 86400 },
  });
});

test('snapshot keeps only the job fields plus savedAt', () => {
  expect(snapshot({ job_id: 'j', title: 't', extra: 1 }, 5)).toMatchObject({ job_id: 'j', title: 't', savedAt: 5 });
  expect(snapshot({ job_id: 'j', extra: 1 }, 5)).not.toHaveProperty('extra');
});
