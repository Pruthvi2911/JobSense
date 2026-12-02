const crypto = require('crypto');

// Only short, plain ids are trusted from the client; anything else could inject junk into logs.
const SAFE_ID = /^[\w-]{1,64}$/;

/**
 * Gives every request an id (the caller's X-Request-Id if it's safe, otherwise a new UUID),
 * exposes it as req.id and echoes it in the response, so one request can be traced
 * through Node's logs and the AI service's logs.
 */
const requestId = (req, res, next) => {
  const incoming = req.get('X-Request-Id');
  req.id = incoming && SAFE_ID.test(incoming) ? incoming : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  next();
};

module.exports = requestId;
