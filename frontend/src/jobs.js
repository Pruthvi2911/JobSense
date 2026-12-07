/** Client-side sort. "match" keeps the server's ranking; "new" puts the newest first and unknown dates last. */
export function sortJobs(jobs, sort) {
  if (sort !== 'new') return jobs;
  return [...jobs].sort((a, b) => (b.posted_date || 0) - (a.posted_date || 0));
}
