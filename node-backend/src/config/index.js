const dotenv = require('dotenv');
const path = require('path');

// Load .env file from the root of node-backend
dotenv.config({ path: path.resolve(__dirname, '..', '..', '.env') });

const env = process.env.NODE_ENV || 'development';

const numberFromEnv = (name, fallback) => {
  const raw = process.env[name];
  const n = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
};

const config = {
  env,
  // Required header value for POST /jobs/scrape. Empty means manual scraping is disabled.
  adminToken: process.env.ADMIN_TOKEN || '',
  // Hours between automatic RemoteOK scrapes. 0 turns the scheduler off.
  scrapeIntervalHours: numberFromEnv('SCRAPE_INTERVAL_HOURS', env === 'production' ? 6 : 0),
  // Jobs older than this many days are deleted (RemoteOK listings expire).
  jobMaxAgeDays: numberFromEnv('JOB_MAX_AGE_DAYS', 45),
  // Allowed browser origin for CORS (e.g. https://jobsense.example.com). Empty allows any origin.
  corsOrigin: process.env.CORS_ORIGIN || '',
  // Per-IP request limits. Uploads parse PDFs; matches call the LLM, which costs money.
  rateLimits: {
    upload: { windowMs: 15 * 60 * 1000, max: numberFromEnv('RATE_LIMIT_UPLOAD_MAX', 10) },
    match: { windowMs: 15 * 60 * 1000, max: numberFromEnv('RATE_LIMIT_MATCH_MAX', 30) },
  },
  port: process.env.PORT || 3000,
  mongo: {
    uri: process.env.MONGO_URI,
    options: {
      // useNewUrlParser: true, // Deprecated in Mongoose 6+
      // useUnifiedTopology: true, // Deprecated in Mongoose 6+
      // useCreateIndex: true, // Deprecated
      // useFindAndModify: false, // Deprecated
    },
  },
  aiService: {
    // Base URL of the FastAPI service, e.g. http://localhost:8001 (paths are added in code)
    url: (process.env.AI_SERVICE_URL || '').replace(/\/+$/, ''),
  },
  email: {
    smtp: {
      host: process.env.EMAIL_HOST,
      port: parseInt(process.env.EMAIL_PORT, 10),
      secure: (process.env.EMAIL_PORT === '465'), // true for 465, false for other ports
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    },
    from: process.env.EMAIL_FROM,
  },
  // Add other configurations as needed
};

// Validate essential configurations
if (!config.mongo.uri) {
  throw new Error('FATAL ERROR: MONGO_URI is not defined in .env file');
}
if (!config.aiService.url) {
  throw new Error('FATAL ERROR: AI_SERVICE_URL is not defined in .env file');
}

module.exports = config;