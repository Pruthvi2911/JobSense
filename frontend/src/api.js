// Thin fetch client for the Express API. Same origin by default (Vite proxies /api in development).
const BASE = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  /** @param {number} status HTTP status, or 0 when the server could not be reached */
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(path, init) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, (body && body.message) || `The server replied with an error (${res.status}).`);
  }
  return body;
}

/** @returns {Promise<{resumeId: string|null, originalFilename: string, parsedText: string}>} */
export async function uploadResume(file) {
  const form = new FormData();
  form.append('resumeFile', file);
  const body = await request('/resume/upload', { method: 'POST', body: form });
  return body.data;
}

/**
 * @param {{resumeId?: string, resumeText?: string, filters?: object}} input
 * @returns {Promise<{llmStatus: string, results: object[]}>}
 */
export async function matchJobs(input) {
  const body = await request('/match/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return { llmStatus: body.llmStatus, results: body.data || [] };
}

/** @returns {Promise<{totalJobs: number, lastUpdated: string|null}>} */
export async function getStats() {
  return (await request('/jobs/stats')).data;
}

/** @returns {Promise<Array<{title: string, company: string, url: string}>>} */
export async function getRecent(limit) {
  return (await request(`/jobs/recent?limit=${limit}`)).data || [];
}
