const fs = require('fs');
const path = require('path');
const express = require('express');
// Must load before any routes are defined, so errors thrown in async handlers
// reach the error handler instead of crashing the process.
require('express-async-errors');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const logger = require('./utils/logger');
const { errorConverter, errorHandler, ApiError } = require('./middlewares/errorHandler');
const { createLimiter } = require('./middlewares/rateLimits');
const requestId = require('./middlewares/requestId');
const v1ApiRoutes = require('./routes');

const BUILT_FRONTEND = path.resolve(__dirname, '..', '..', 'frontend', 'dist');

/** In production, Express also serves the built React app (one service to deploy). */
const defaultFrontendDir = () =>
  config.env === 'production' && fs.existsSync(path.join(BUILT_FRONTEND, 'index.html')) ? BUILT_FRONTEND : null;

/**
 * Builds the Express app. `overrides` exists so tests can use tiny rate limits
 * or turn on proxy mode without touching the shared config.
 * @param {{ trustProxy?: number|boolean, rateLimits?: { upload?: object, match?: object }, frontendDir?: string|null }} [overrides]
 */
const createApp = (overrides = {}) => {
  const app = express();
  const limits = {
    upload: { ...config.rateLimits.upload, ...(overrides.rateLimits && overrides.rateLimits.upload) },
    match: { ...config.rateLimits.match, ...(overrides.rateLimits && overrides.rateLimits.match) },
  };

  // Behind a load balancer every request comes from the proxy's IP. Trusting one hop
  // makes req.ip (and so the rate limits) use the real client from X-Forwarded-For.
  app.set('trust proxy', overrides.trustProxy ?? (config.env === 'production' ? 1 : false));

  app.use(requestId);
  app.use(helmet());
  app.use(cors(config.corsOrigin ? { origin: config.corsOrigin } : undefined));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // One log line per finished request: method, path, status, duration and request id.
  // Health checks are skipped: load balancers poll them every few seconds.
  app.use((req, res, next) => {
    if (req.path === '/health') return next();
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(0)}ms id=${req.id}`);
    });
    next();
  });

  const frontendDir = overrides.frontendDir !== undefined ? overrides.frontendDir : defaultFrontendDir();
  if (!frontendDir) {
    app.get('/', (req, res) => {
      res.send(`JobSense Backend API is running in ${config.env} mode.`);
    });
  }

  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() });
  });

  app.use('/api/v1/resume/upload', createLimiter(limits.upload));
  app.use('/api/v1/match', createLimiter(limits.match));
  app.use('/api/v1', v1ApiRoutes);

  if (frontendDir) {
    app.use(express.static(frontendDir));
    // Any other page GET gets the app shell. API paths and missing assets fall through to the JSON 404.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/assets/')) return next();
      res.sendFile(path.join(frontendDir, 'index.html'));
    });
  }

  // 404 for anything unmatched; must come before the error handlers
  app.use((req, res, next) => {
    next(new ApiError(404, 'Resource not found on this server.'));
  });

  app.use(errorConverter);
  app.use(errorHandler);

  return app;
};

const app = createApp();

module.exports = app;
module.exports.createApp = createApp;
