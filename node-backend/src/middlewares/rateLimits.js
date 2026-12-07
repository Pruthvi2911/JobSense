const { rateLimit } = require('express-rate-limit');

/**
 * Builds a per-IP limiter that answers like the rest of the API: JSON, success:false.
 * A max of 0 turns the limit off (express-rate-limit would otherwise block every request).
 * @param {{ windowMs: number, max: number }} options
 */
const createLimiter = ({ windowMs, max }) => {
  if (!max) return (req, res, next) => next();
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7', // RateLimit-* headers tell clients when they can retry
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({ success: false, message: 'Too many requests. Try again in a few minutes.' });
    },
  });
};

module.exports = { createLimiter };
