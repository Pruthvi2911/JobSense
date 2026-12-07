export const MAX_PDF_BYTES = 5 * 1024 * 1024;

/** Checks a picked or dropped file before uploading. Returns an error message, or null when it's fine. */
export function validatePdf(file) {
  if (!file) return 'No file selected.';
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) return 'That file is not a PDF. Export your resume as a PDF and try again.';
  if (file.size > MAX_PDF_BYTES) return 'That PDF is over 5 MB. Try a smaller export.';
  return null;
}
