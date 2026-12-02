const logger = require('../utils/logger');

/**
 * Runs `runScrape` every `intervalMs`, never two at once.
 * A run that fails is logged and doesn't stop later runs.
 * The timer functions are injectable so tests don't have to wait.
 *
 * @param {{ runScrape: () => Promise<any>, intervalMs: number,
 *           setIntervalFn?: Function, clearIntervalFn?: Function }} options
 */
const createScrapeScheduler = ({
  runScrape,
  intervalMs,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
}) => {
  let running = false;
  let handle = null;

  /** @returns {Promise<'ran'|'skipped'>} */
  const runNow = async () => {
    if (running) {
      logger.info('Scheduled scrape skipped: previous run still in progress.');
      return 'skipped';
    }
    running = true;
    try {
      await runScrape();
    } catch (error) {
      logger.error(`Scheduled scrape failed: ${error.message}`);
    } finally {
      running = false;
    }
    return 'ran';
  };

  const start = () => {
    if (handle) return;
    handle = setIntervalFn(runNow, intervalMs);
    if (handle && typeof handle.unref === 'function') handle.unref(); // don't keep the process alive
  };

  const stop = () => {
    if (handle) clearIntervalFn(handle);
    handle = null;
  };

  return { runNow, start, stop };
};

module.exports = { createScrapeScheduler };
