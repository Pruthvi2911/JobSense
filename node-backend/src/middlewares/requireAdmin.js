const crypto = require('crypto');
const config = require('../config');
const { ApiError } = require('./errorHandler');

/** Constant-time string comparison, so response timing doesn't leak how much of the token matched. */
const safeEqual = (a, b) => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Allows the request only when the X-Admin-Token header matches ADMIN_TOKEN.
 * With no ADMIN_TOKEN configured, the protected route is disabled entirely.
 */
const requireAdmin = (req, res, next) => {
  const expected = config.adminToken;
  const given = req.get('X-Admin-Token') || '';
  if (!expected || !given || !safeEqual(given, expected)) {
    return next(new ApiError(403, 'Admin token required.'));
  }
  return next();
};

module.exports = requireAdmin;
