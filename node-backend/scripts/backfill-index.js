/**
 * Makes ChromaDB match MongoDB: indexes every job Chroma is missing and removes
 * ids Chroma has that MongoDB doesn't. Safe to run any time; the server also does
 * this automatically after each scheduled scrape.
 *
 * Usage (from node-backend/):  npm run backfill-index
 */
const mongoose = require('mongoose');
const config = require('../src/config');
const aiClient = require('../src/aiClient/ai.client');
const { syncIndex } = require('../src/jobs/indexSync');
const Job = require('../src/db/models/Job.model');

const run = async () => {
  await mongoose.connect(config.mongo.uri);
  const { indexed, removed } = await syncIndex();
  const [mongoCount, chromaCount] = await Promise.all([Job.countDocuments(), aiClient.getIndexCount()]);
  console.log(`Indexed ${indexed} missing jobs, removed ${removed} orphans.`);
  console.log(`Mongo: ${mongoCount}, Chroma: ${chromaCount} -> ${mongoCount === chromaCount ? 'in sync' : 'counts DIFFER'}`);
  await mongoose.disconnect();
  process.exit(mongoCount === chromaCount ? 0 : 1);
};

run().catch(async (err) => {
  console.error('Backfill failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
