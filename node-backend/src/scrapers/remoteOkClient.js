const axios = require('axios');
const cheerio = require('cheerio');
const Job = require('../db/models/Job.model');
const logger = require('../utils/logger');
const aiClient = require('../aiClient/ai.client');
const config = require('../config');

const SOURCE_NAME = 'RemoteOK_API';
const API_URL = 'https://remoteok.com/api';

/**
 * Strips an HTML job description down to whitespace-normalised plain text.
 * @param {string} html
 * @returns {string}
 */
const htmlToText = (html) => {
  if (!html) return '';
  const $ = cheerio.load(`<body>${html}</body>`);
  $('script, style, a.button, .apply_now, form').remove();
  return $('body').text().replace(/\s+/g, ' ').trim();
};

/**
 * Maps one RemoteOK API entry to Job fields. Returns null when a required field is missing.
 * @param {object} entry
 * @returns {object|null}
 */
const mapRemoteOkEntry = (entry) => {
  if (!entry || !entry.id || !entry.position || !entry.company || !entry.url || !entry.description) {
    return null;
  }

  let postedDate = new Date();
  if (entry.date) postedDate = new Date(entry.date);
  else if (entry.epoch) postedDate = new Date(entry.epoch * 1000);

  return {
    title: entry.position,
    company: entry.company,
    location: entry.location || 'Remote',
    description: entry.description,
    parsedDescription: htmlToText(entry.description),
    url: entry.url,
    source: SOURCE_NAME,
    isRemote: true, // every RemoteOK listing is remote
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    postedDate,
  };
};

/**
 * True if the job is newer than the max age. Older jobs are skipped when scraping,
 * because the scheduled prune would delete them again on the next run.
 * @param {{ postedDate: Date }} job
 * @param {{ maxAgeDays: number, now?: Date }} options  maxAgeDays 0 = keep everything
 */
const isFresh = (job, { maxAgeDays, now = new Date() }) =>
  !maxAgeDays || now.getTime() - job.postedDate.getTime() <= maxAgeDays * 24 * 60 * 60 * 1000;

/**
 * Fetches RemoteOK listings, saves the new ones to MongoDB and indexes them in ChromaDB.
 * Throws if the API request itself fails, so the caller reports the scrape as failed.
 * If indexing fails (AI service down) the job is still saved; `npm run backfill-index` fixes it later.
 */
async function fetchRemoteOkAPI() {
  logger.info(`Starting job fetch for ${SOURCE_NAME} from ${API_URL}`);

  const { data: apiResponse } = await axios.get(API_URL, {
    headers: { 'User-Agent': 'JobSense/1.0 (educational project)' },
    timeout: 20000,
  });

  if (!Array.isArray(apiResponse)) {
    throw new Error('RemoteOK API returned an unexpected payload (expected an array).');
  }

  // The first element of the RemoteOK response is a legal notice, not a job.
  const entries = apiResponse.slice(1);
  const jobs = entries
    .map(mapRemoteOkEntry)
    .filter(Boolean)
    .filter((job) => isFresh(job, { maxAgeDays: config.jobMaxAgeDays }));
  const stats = { jobsFound: entries.length, jobsAdded: 0, jobsAlreadyExisted: 0, jobsFailedToIndex: 0 };

  // One query for all known URLs instead of one findOne per job.
  const existingUrls = new Set(await Job.distinct('url', { url: { $in: jobs.map((j) => j.url) } }));

  for (const fields of jobs) {
    if (existingUrls.has(fields.url)) {
      stats.jobsAlreadyExisted++;
      continue;
    }

    let saved;
    try {
      saved = await Job.create(fields);
      stats.jobsAdded++;
    } catch (error) {
      logger.error(`Failed to save "${fields.title}" (${fields.url}): ${error.message}`);
      continue;
    }

    try {
      await aiClient.indexJob(saved);
    } catch (error) {
      stats.jobsFailedToIndex++;
      logger.error(`Failed to index "${saved.title}" (${saved._id}) in ChromaDB: ${error.message}`);
    }
  }

  logger.info(`${SOURCE_NAME} finished: ${JSON.stringify(stats)}`);
  return { url: API_URL, ...stats };
}

module.exports = { fetchRemoteOkAPI, htmlToText, mapRemoteOkEntry, isFresh, SOURCE_NAME };
