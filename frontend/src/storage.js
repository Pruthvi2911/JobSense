// Everything the app remembers between visits, under one versioned localStorage key.
// Data that is corrupt or from another version is dropped instead of crashing the page.
export const KEY = 'jobsense:v1';
const VERSION = 1;

export const EMPTY = {
  resume: null, // { resumeId | null, filename, text, sample? }
  filters: { tags: '', postedWithin: 0 },
  results: [],
  llmStatus: null,
  saved: [], // job snapshots plus savedAt, newest last
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const CHECKS = {
  resume: (v) => v === null || (isObject(v) && typeof v.text === 'string'),
  filters: (v) => isObject(v) && typeof v.tags === 'string' && typeof v.postedWithin === 'number',
  results: Array.isArray,
  llmStatus: (v) => v === null || typeof v === 'string',
  saved: Array.isArray,
};

export function load() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(KEY));
  } catch {
    return EMPTY;
  }
  if (!isObject(data) || data.version !== VERSION) return EMPTY;

  const out = { ...EMPTY };
  for (const [field, ok] of Object.entries(CHECKS)) {
    if (field in data && ok(data[field])) out[field] = data[field];
  }
  return out;
}

export function save(state) {
  const data = { version: VERSION };
  for (const field of Object.keys(EMPTY)) data[field] = state[field];
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage full or disabled (private mode): the app still works, it just won't remember.
  }
}
