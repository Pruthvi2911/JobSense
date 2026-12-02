const jobService = require('./job.service');
const logger = require('../utils/logger');

/**
 * Turns per-scraper results into an HTTP status and message.
 * @param {Array<{status: string}>} results
 * @returns {{httpStatus: number, success: boolean, message: string}}
 */
const summarizeScrapeResults = (results) => {
  if (results.every((r) => r.status === 'not_found' || r.status === 'no_scrapers')) {
    return { httpStatus: 404, success: false, message: 'No scrapers found or specified.' };
  }
  const failed = results.filter((r) => r.status === 'failed').length;
  if (failed === results.length) {
    return { httpStatus: 502, success: false, message: 'All scraping attempts failed.' };
  }
  if (failed > 0) {
    return { httpStatus: 207, success: true, message: 'Scraping completed with some errors. See details.' };
  }
  return { httpStatus: 200, success: true, message: 'Scraping process completed.' };
};

const toPositiveInt = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

const scrapeJobsController = async (req, res) => {
  const sourceName = req.query.source;
  logger.info(`Scrape jobs request received. Source: ${sourceName || 'all available'}`);

  const results = await jobService.triggerScraping(sourceName);
  const { httpStatus, success, message } = summarizeScrapeResults(results);

  res.status(httpStatus).json({ success, message, data: results });
};

const getJobsController = async (req, res) => {
  const { isRemote, experienceLevel, title, company, location, source, searchTerm, page, limit } = req.query;

  const filters = { experienceLevel, title, company, location, source, searchTerm };
  if (isRemote !== undefined) {
    filters.isRemote = String(isRemote).toLowerCase() === 'true';
  }

  const pagination = {
    page: toPositiveInt(page, 1),
    limit: Math.min(toPositiveInt(limit, 10), 100),
  };

  const result = await jobService.getJobs(filters, pagination);

  res.status(200).json({
    success: true,
    message: 'Jobs retrieved successfully.',
    data: result.jobs,
    meta: {
      totalItems: result.totalJobs,
      totalPages: result.totalPages,
      currentPage: result.currentPage,
      itemsPerPage: result.limit,
    },
  });
};

const RECENT_DEFAULT = 20;
const RECENT_MAX = 50;

const getStatsController = async (req, res) => {
  res.status(200).json({ success: true, data: await jobService.getStats() });
};

const getRecentController = async (req, res) => {
  const limit = Math.min(toPositiveInt(req.query.limit, RECENT_DEFAULT), RECENT_MAX);
  res.status(200).json({ success: true, data: await jobService.getRecent(limit) });
};

module.exports = {
  scrapeJobsController,
  getJobsController,
  getStatsController,
  getRecentController,
  summarizeScrapeResults,
};
