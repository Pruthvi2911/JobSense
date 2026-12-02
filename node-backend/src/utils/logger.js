const winston = require('winston');
const config = require('../config');

const enumerateErrorFormat = winston.format((info) => {
  if (info instanceof Error) {
    Object.assign(info, { message: info.stack });
  }
  return info;
});

const logger = winston.createLogger({
  level: config.env === 'development' ? 'debug' : 'info',
  silent: config.env === 'test',
  format: winston.format.combine(
    enumerateErrorFormat(),
    winston.format.splat(),
    // Production logs are JSON so a log platform can search and filter them.
    config.env === 'production'
      ? winston.format.combine(winston.format.timestamp(), winston.format.json())
      : winston.format.combine(
          config.env === 'development' ? winston.format.colorize() : winston.format.uncolorize(),
          winston.format.printf(({ level, message }) => `${level}: ${message}`)
        )
  ),
  transports: [new winston.transports.Console({ stderrLevels: ['error'] })],
});

module.exports = logger;
