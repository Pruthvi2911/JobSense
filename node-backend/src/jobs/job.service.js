const { allScrapers } = require('../scrapers');
const logger = require('../utils/logger');
const Job = require('../db/models/Job.model');
const { ApiError } = require('../middlewares/errorHandler');
const { escapeRegex } = require('../utils/escapeRegex');

/**
 * Runs every registered scraper, or only the one for `sourceName`.
 * A scraper that throws is reported with status 'failed'; the rest with 'success'.
 * @param {string} [sourceName]
 * @param {Record<string, Function>} [scrapers] - injectable for tests
 * @returns {Promise<Array<object>>}
 */
const triggerScraping = async (sourceName, scrapers = allScrapers) => {
  let scrapersToRun;
  if (sourceName) {
    if (!scrapers[sourceName]) {
      logger.warn(`No scraper found for source name: ${sourceName}`);
      return [{ source: sourceName, status: 'not_found', message: 'Scraper for this source does not exist.' }];
    }
    scrapersToRun = [[sourceName, scrapers[sourceName]]];
  } else {
    scrapersToRun = Object.entries(scrapers);
  }

  if (scrapersToRun.length === 0) {
    return [{ status: 'no_scrapers', message: 'No scrapers configured or specified to run.' }];
  }

  const results = [];
  for (const [source, scrapeFn] of scrapersToRun) {
    try {
      const result = await scrapeFn();
      results.push({ ...result, source, status: 'success' });
    } catch (error) {
      logger.error(`Scraper ${source} failed: ${error.message}`);
      results.push({ source, status: 'failed', error: error.message });
    }
  }
  return results;
};

/**
 * Builds a MongoDB query from user-supplied filters. Text filters match
 * case-insensitively and literally (regex metacharacters are escaped).
 * @param {object} filters
 * @returns {object}
 */
const buildJobQuery = (filters = {}) => {
  const { isRemote, searchTerm } = filters;
  const conditions = [];
  const literal = (value) => ({ $regex: escapeRegex(value), $options: 'i' });

  if (typeof isRemote === 'boolean') {
    conditions.push({ isRemote });
  }
  for (const field of ['experienceLevel', 'title', 'company', 'location', 'source']) {
    if (filters[field]) {
      conditions.push({ [field]: literal(filters[field]) });
    }
  }
  if (searchTerm) {
    const term = literal(searchTerm);
    conditions.push({
      $or: [{ title: term }, { company: term }, { parsedDescription: term }, { tags: term }],
    });
  }

  return conditions.length > 0 ? { $and: conditions } : {};
};

/**
 * Gets jobs from the database with filtering and pagination.
 * @returns {Promise<{jobs: Array, totalJobs: number, totalPages: number, currentPage: number, limit: number}>}
 */
const getJobs = async (filters = {}, { page = 1, limit = 10 } = {}) => {
  const query = buildJobQuery(filters);

  try {
    const [jobs, totalJobs] = await Promise.all([
      Job.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-description'),
      Job.countDocuments(query),
    ]);

    return { jobs, totalJobs, totalPages: Math.ceil(totalJobs / limit), currentPage: page, limit };
  } catch (error) {
    logger.error(`Error fetching jobs from database: ${error.message}`);
    throw new ApiError(500, 'Failed to retrieve jobs.');
  }
};

/**
 * Numbers for the site header: how many jobs are indexed and when the newest one was scraped.
 * @returns {Promise<{ totalJobs: number, lastUpdated: string|null }>}
 */
const getStats = async () => {
  const [totalJobs, newest] = await Promise.all([
    Job.estimatedDocumentCount(),
    Job.findOne({}).sort({ scrapedAt: -1 }).select('scrapedAt').lean(),
  ]);
  return { totalJobs, lastUpdated: newest && newest.scrapedAt ? new Date(newest.scrapedAt).toISOString() : null };
};

/**
 * The most recently scraped jobs, for the home page ticker.
 * @param {number} limit
 * @returns {Promise<Array<{ title: string, company: string, url: string }>>}
 */
const getRecent = (limit) =>
  Job.find({}).sort({ scrapedAt: -1 }).limit(limit).select('title company url -_id').lean();

module.exports = { triggerScraping, buildJobQuery, getJobs, getStats, getRecent };
