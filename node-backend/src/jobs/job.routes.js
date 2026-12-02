const express = require('express');
const jobController = require('./job.controller');
const requireAdmin = require('../middlewares/requireAdmin');

const router = express.Router();

// POST /api/v1/jobs/scrape[?source=RemoteOK_API] - fetch and index new jobs.
// Admin only (X-Admin-Token); normally the server's scheduler does this.
router.post('/scrape', requireAdmin, jobController.scrapeJobsController);

// GET /api/v1/jobs/stats - { totalJobs, lastUpdated } for the site header
router.get('/stats', jobController.getStatsController);

// GET /api/v1/jobs/recent?limit=20 (max 50) - newest jobs for the home page ticker
router.get('/recent', jobController.getRecentController);

// GET /api/v1/jobs?isRemote=true&searchTerm=developer&page=1&limit=20
router.get('/', jobController.getJobsController);

module.exports = router;
