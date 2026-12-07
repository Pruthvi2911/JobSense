export const SCANNED_PDF =
  "We couldn't read any text in that PDF. It looks like a scanned image: export your resume as a text PDF and try again.";

/** Turns an ApiError into one plain sentence for the error notice. */
export function friendlyError(err) {
  const status = err && err.status;
  if (status === 429) return 'Too many tries in a short time. Wait a few minutes, then retry.';
  if (status === 0 || status === 502 || status === 503 || status === 504) {
    return "The matching service isn't responding right now. Try again in a minute.";
  }
  return (err && err.message) || 'Something went wrong. Try again.';
}
