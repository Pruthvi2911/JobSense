/**
 * Escapes characters with special meaning in a regular expression so user input
 * is matched literally (avoids crashes on input like "c++" and ReDoS from crafted patterns).
 * @param {string} input
 * @returns {string}
 */
const escapeRegex = (input) => String(input).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { escapeRegex };
