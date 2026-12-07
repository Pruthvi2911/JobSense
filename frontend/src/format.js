// Small display helpers. Pure functions, so they're easy to test.

export const pad2 = (n) => String(n).padStart(2, '0');

export const formatCount = (n) => Number(n || 0).toLocaleString('en-US');

/** 0.8734 → 87, clamped to 0..100. */
export const percent = (similarity) => Math.max(0, Math.min(100, Math.round((similarity || 0) * 100)));

/** "2h ago" style label for an ISO date (or a Date). */
export function timeAgo(when, now = Date.now()) {
  const t = new Date(when).getTime();
  if (!Number.isFinite(t)) return '';
  const minutes = Math.max(0, Math.floor((now - t) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Posted label from epoch seconds; 0 means the source didn't say. */
export function postedLabel(epochSeconds, now = Date.now()) {
  if (!epochSeconds) return '–';
  const days = Math.floor((now - epochSeconds * 1000) / 86400000);
  if (days <= 0) return 'Today';
  return `${days}d ago`;
}

/** The first sentence, for the one-line "why it fits" in a row. */
export function firstSentence(text) {
  if (!text) return '';
  const m = text.match(/^.*?[.!?](?=\s|$)/s);
  return (m ? m[0] : text).trim();
}

// The AI service stores locations lowercased. Short region codes go back to capitals.
const UPPER = new Set(['us', 'uk', 'eu', 'usa', 'emea', 'apac', 'latam', 'utc']);

/** "remote, eu" → "Remote, EU"; "san francisco" → "San Francisco". */
export function displayLocation(location) {
  if (!location) return 'Remote';
  return location.replace(/[a-z]+/gi, (w) =>
    UPPER.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)
  );
}

/** Only http(s) links are rendered, so a scraped "javascript:" URL can never run. */
export const safeUrl = (url) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null);
