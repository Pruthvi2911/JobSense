const express = require('express');
const jobController = require('./job.controller');

const router = express.Router();

// POST /api/v1/jobs/scrape[?source=RemoteOK_API] - fetch new jobs and embed them
router.post('/scrape', jobController.scrapeJobsController);

// GET /api/v1/jobs?isRemote=true&searchTerm=developer&page=1&limit=20
router.get('/', jobController.getJobsController);

module.exports = router;
