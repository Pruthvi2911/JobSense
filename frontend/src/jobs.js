/** Client-side sort. "match" keeps the server's ranking; "new" puts the newest first and unknown dates last. */
export function sortJobs(jobs, sort) {
  if (sort !== 'new') return jobs;
  return [...jobs].sort((a, b) => (b.posted_date || 0) - (a.posted_date || 0));
}

const DAY_SECONDS = 86400;

/** Request body for POST /match/jobs: the stored resume id when there is one, else the text. */
export function matchInput(resume, filters, now = Date.now()) {
  const input = resume.resumeId ? { resumeId: resume.resumeId } : { resumeText: resume.text };
  const f = {};
  const tags = filters.tags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tags.length) f.tags = tags;
  if (filters.postedWithin) f.postedAfter = Math.floor(now / 1000) - filters.postedWithin * DAY_SECONDS;
  if (Object.keys(f).length) input.filters = f;
  return input;
}

const SNAPSHOT_FIELDS = ['job_id', 'title', 'company', 'url', 'location', 'tags', 'posted_date', 'similarity', 'fit_explanation', 'missing_skills'];

/** What a saved job keeps, so it still shows after it drops out of the results. */
export function snapshot(job, now = Date.now()) {
  const out = { savedAt: now };
  for (const k of SNAPSHOT_FIELDS) out[k] = job[k];
  return out;
}
