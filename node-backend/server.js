const mongoose = require('mongoose');
const app = require('./src/app');
const config = require('./src/config');
const logger = require('./src/utils/logger');
const connectDB = require('./src/db/connect');
const Job = require('./src/db/models/Job.model');
const jobService = require('./src/jobs/job.service');
const { createScrapeScheduler } = require('./src/jobs/scheduler');
const { pruneStaleJobs, syncIndex } = require('./src/jobs/indexSync');

let server;
let scheduler;

const startScheduler = async () => {
  if (config.scrapeIntervalHours <= 0) {
    logger.info('Scrape scheduler off (SCRAPE_INTERVAL_HOURS is 0).');
    return;
  }
  // Each run: fetch new jobs, drop expired ones, then make the search index match MongoDB.
  const runScrape = async () => {
    await jobService.triggerScraping();
    if (config.jobMaxAgeDays > 0) await pruneStaleJobs({ maxAgeDays: config.jobMaxAgeDays });
    await syncIndex();
  };
  scheduler = createScrapeScheduler({
    runScrape,
    intervalMs: config.scrapeIntervalHours * 60 * 60 * 1000,
  });
  scheduler.start();
  logger.info(`Scraping RemoteOK every ${config.scrapeIntervalHours} h.`);

  // A fresh database has nothing to match against, so fill it right away.
  if ((await Job.estimatedDocumentCount()) === 0) {
    logger.info('No jobs in the database yet: running a first scrape now.');
    scheduler.runNow();
  }
};

const startServer = async () => {
  try {
    await connectDB();
    server = app.listen(config.port, () => {
      logger.info(`Server is running on http://localhost:${config.port}`);
    });
    await startScheduler();
  } catch (error) {
    logger.error(`Failed to start server: ${error.message}`);
    process.exit(1);
  }
};

const shutdown = (exitCode) => {
  if (scheduler) scheduler.stop();
  const closeDb = () =>
    mongoose.connection
      .close()
      .then(() => logger.info('MongoDB connection closed.'))
      .catch((err) => logger.error(`Error closing MongoDB connection: ${err.message}`))
      .finally(() => process.exit(exitCode));

  if (server) server.close(closeDb);
  else closeDb();
};

process.on('uncaughtException', (error) => {
  logger.error(`UNCAUGHT EXCEPTION: ${error.stack || error}`);
  shutdown(1);
});
process.on('unhandledRejection', (reason) => {
  logger.error(`UNHANDLED REJECTION: ${reason && reason.stack ? reason.stack : reason}`);
  shutdown(1);
});
['SIGTERM', 'SIGINT'].forEach((signal) => {
  process.on(signal, () => {
    logger.info(`${signal} received. Shutting down gracefully...`);
    shutdown(0);
  });
});

startServer();
