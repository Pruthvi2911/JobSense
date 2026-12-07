import { describe, expect, test } from 'vitest';
import { displayLocation, firstSentence, percent, postedLabel, safeUrl, timeAgo } from './format.js';
import { validatePdf } from './files.js';

const NOW = Date.parse('2026-12-07T12:00:00Z');

describe('format', () => {
  test('timeAgo', () => {
    expect(timeAgo('2026-12-07T11:59:40Z', NOW)).toBe('just now');
    expect(timeAgo('2026-12-07T11:15:00Z', NOW)).toBe('45m ago');
    expect(timeAgo('2026-12-07T10:00:00Z', NOW)).toBe('2h ago');
    expect(timeAgo('2026-12-04T12:00:00Z', NOW)).toBe('3d ago');
    expect(timeAgo('not a date', NOW)).toBe('');
  });

  test('postedLabel', () => {
    expect(postedLabel(0, NOW)).toBe('–');
    expect(postedLabel(NOW / 1000 - 3600, NOW)).toBe('Today');
    expect(postedLabel(NOW / 1000 - 5 * 86400, NOW)).toBe('5d ago');
  });

  test('firstSentence keeps decimals and stops at the first sentence end', () => {
    expect(firstSentence('Uses Node.js 18 daily. Also React.')).toBe('Uses Node.js 18 daily.');
    expect(firstSentence('No full stop here')).toBe('No full stop here');
    expect(firstSentence(null)).toBe('');
  });

  test('percent clamps and rounds', () => {
    expect(percent(0.8734)).toBe(87);
    expect(percent(1.2)).toBe(100);
    expect(percent(-0.1)).toBe(0);
  });

  test('displayLocation', () => {
    expect(displayLocation('remote, eu')).toBe('Remote, EU');
    expect(displayLocation('worldwide')).toBe('Worldwide');
    expect(displayLocation('')).toBe('Remote');
    expect(displayLocation('san francisco')).toBe('San Francisco');
    expect(displayLocation('us only')).toBe('US Only');
    expect(displayLocation('usa, emea')).toBe('USA, EMEA');
  });

  test('safeUrl only allows http and https', () => {
    expect(safeUrl('https://remoteok.com/x')).toBe('https://remoteok.com/x');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl(undefined)).toBeNull();
  });
});

describe('validatePdf', () => {
  test('accepts a PDF under 5 MB', () => {
    expect(validatePdf(new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' }))).toBeNull();
  });
  test('rejects other types', () => {
    expect(validatePdf(new File(['hi'], 'cv.docx', { type: 'application/msword' }))).toMatch(/not a PDF/);
  });
  test('rejects files over 5 MB', () => {
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'cv.pdf', { type: 'application/pdf' });
    expect(validatePdf(big)).toMatch(/over 5 MB/);
  });
});
