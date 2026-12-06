const Job = require('../db/models/Job.model');
const aiClient = require('../aiClient/ai.client');
const logger = require('../utils/logger');

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 100;

/**
 * Deletes jobs older than `maxAgeDays` (by posted date, or scrape date when the
 * posted date is unknown) from MongoDB and from the search index.
 * If the AI service is down the Mongo delete still happens; syncIndex removes
 * the leftovers from the index on its next run.
 * @returns {Promise<{ deleted: number }>}
 */
const pruneStaleJobs = async ({ maxAgeDays, now = new Date() }) => {
  const cutoff = new Date(now.getTime() - maxAgeDays * DAY_MS);
  const stale = await Job.find({
    $or: [{ postedDate: { $lt: cutoff } }, { postedDate: null, scrapedAt: { $lt: cutoff } }],
  })
    .select('_id')
    .lean();
  const ids = stale.map((j) => String(j._id));
  if (ids.length === 0) return { deleted: 0 };

  await Job.deleteMany({ _id: { $in: ids } });
  try {
    await aiClient.deleteFromIndex(ids);
  } catch (error) {
    logger.warn(`Pruned ${ids.length} jobs from MongoDB but not from the index yet: ${error.message}`);
  }
  logger.info(`Pruned ${ids.length} jobs older than ${maxAgeDays} days.`);
  return { deleted: ids.length };
};

/**
 * Makes ChromaDB match MongoDB (the source of truth): indexes jobs Chroma is
 * missing (e.g. the AI service was down when they were scraped) and removes
 * ids Chroma has that Mongo doesn't.
 * @returns {Promise<{ indexed: number, removed: number }>}
 */
const syncIndex = async () => {
  const [mongoRows, chromaIds] = await Promise.all([Job.find({}).select('_id').lean(), aiClient.getIndexIds()]);
  const mongoIds = new Set(mongoRows.map((j) => String(j._id)));
  const indexed = new Set(chromaIds);

  const missing = [...mongoIds].filter((id) => !indexed.has(id));
  const orphans = [...indexed].filter((id) => !mongoIds.has(id));

  for (let i = 0; i < missing.length; i += BATCH_SIZE) {
    const batchIds = missing.slice(i, i + BATCH_SIZE);
    const jobs = await Job.find({ _id: { $in: batchIds } })
      .select('title company location url tags postedDate createdAt parsedDescription')
      .lean();
    await aiClient.indexJobsBulk(jobs);
  }
  if (orphans.length > 0) {
    await aiClient.deleteFromIndex(orphans);
  }

  if (missing.length || orphans.length) {
    logger.info(`Index sync: indexed ${missing.length} missing jobs, removed ${orphans.length} orphans.`);
  }
  return { indexed: missing.length, removed: orphans.length };
};

module.exports = { pruneStaleJobs, syncIndex };
