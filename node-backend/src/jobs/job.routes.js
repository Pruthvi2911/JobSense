const express = require('express');
const jobController = require('./job.controller');
const requireAdmin = require('../middlewares/requireAdmin');

const router = express.Router();

// POST /api/v1/jobs/scrape[?source=RemoteOK_API] - fetch and index new jobs.
// Admin only (X-Admin-Token); normally the server's scheduler does this.
router.post('/scrape', requireAdmin, jobController.scrapeJobsController);

// GET /api/v1/jobs?isRemote=true&searchTerm=developer&page=1&limit=20
router.get('/', jobController.getJobsController);

module.exports = router;
