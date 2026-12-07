const mongoose = require('mongoose');
const Resume = require('../db/models/Resume.model');
const aiClient = require('../aiClient/ai.client');
const { ApiError } = require('../middlewares/errorHandler');
const logger = require('../utils/logger');

/**
 * Turn the request's filters into what FastAPI expects. Only filters that were
 * actually given are sent.
 *   tags:        ["python", "react"] or "python, react"
 *   location:    "remote"
 *   postedAfter: "2026-10-01" (date) or 1790000000 (epoch seconds)
 */
const buildFilters = (filters = {}) => {
  const out = {};

  let tags = filters.tags;
  if (typeof tags === 'string') tags = tags.split(',');
  if (Array.isArray(tags)) {
    tags = tags.map((t) => String(t).trim()).filter(Boolean);
    if (tags.length) out.tags = tags;
  }

  if (typeof filters.location === 'string' && filters.location.trim()) {
    out.location = filters.location.trim();
  }

  const posted = filters.postedAfter;
  if (posted !== undefined && posted !== null && posted !== '') {
    const isEpoch = typeof posted === 'number' || /^\d+$/.test(String(posted).trim());
    const seconds = isEpoch ? Number(posted) : Math.floor(Date.parse(posted) / 1000);
    if (!Number.isFinite(seconds) || seconds < 0) throw new ApiError(400, 'filters.postedAfter must be a date or epoch seconds.');
    out.posted_after = seconds;
  }

  return Object.keys(out).length ? out : undefined;
};

const TOP_K_DEFAULT = 10;
const TOP_K_MAX = 10; // the AI service's /match caps top_k at 10

/**
 * How many jobs to return: a whole number from 1 to 10 (numeric strings allowed), default 10.
 * @throws {ApiError} 400 for anything else
 */
const parseTopK = (value) => {
  if (value === undefined || value === null) return TOP_K_DEFAULT;
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(n) || n < 1 || n > TOP_K_MAX) {
    throw new ApiError(400, `topK must be a whole number from 1 to ${TOP_K_MAX}.`);
  }
  return n;
};

// POST /api/v1/match/jobs  body: { resumeId } or { resumeText }, plus optional filters and topK
const matchJobsController = async (req, res) => {
  const { resumeId, resumeText, filters, topK } = req.body || {};
  const k = parseTopK(topK);

  let text = resumeText;
  if (resumeId) {
    if (!mongoose.isValidObjectId(resumeId)) throw new ApiError(400, 'resumeId is not a valid id.');
    const resume = await Resume.findById(resumeId).lean();
    if (!resume) throw new ApiError(404, 'Resume not found.');
    text = resume.text;
  }

  if (typeof text !== 'string' || text.trim().length < 10) {
    throw new ApiError(400, 'Provide a "resumeId" or a "resumeText" of at least 10 characters.');
  }

  const aiFilters = buildFilters(filters);
  logger.info(`Matching resume (${resumeId ? `id ${resumeId}` : 'raw text'}), filters: ${JSON.stringify(aiFilters || {})}`);

  let result;
  try {
    result = await aiClient.matchResume(text, aiFilters, k, req.id);
  } catch (err) {
    logger.error(`AI service /match failed: ${err.message}`);
    if (err.response) throw new ApiError(502, 'The AI service returned an error while matching.');
    throw new ApiError(503, 'The AI service is unavailable or timed out.');
  }

  const results = result.results || [];
  res.status(200).json({
    success: true,
    message: results.length ? `Found ${results.length} matched jobs.` : 'No matching jobs found for these filters.',
    llmStatus: result.llm_status,
    cached: Boolean(result.cached),
    timings: result.timings || null, // { retrieve_ms, llm_ms }: where the time went
    data: results,
  });
};

module.exports = { matchJobsController, buildFilters, parseTopK };
