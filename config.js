'use strict';

const path = require('path');

// Load .env in non-test environments unless already loaded
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config();
}

function loadConfig(overrides = {}) {
  const jwtSecret = overrides.jwtSecret || process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.trim().length < 8) {
    throw new Error(
      'FATAL: JWT_SECRET environment variable is missing or too short (min 8 chars). Refusing to start.'
    );
  }

  const port = Number(overrides.port || process.env.PORT || 3000);
  const nodeEnv = overrides.nodeEnv || process.env.NODE_ENV || 'development';
  const dbPathRaw = overrides.databasePath || process.env.DATABASE_PATH || './data/scholartrack.db';
  const databasePath = dbPathRaw === ':memory:' ? ':memory:' : path.resolve(dbPathRaw);

  const scrapeIntervalHours = Math.max(
    1,
    Number(overrides.scrapeIntervalHours || process.env.SCRAPE_INTERVAL_HOURS || 6)
  );
  const scrapeDelayMs = Math.max(
    0,
    Number(
      overrides.scrapeDelayMs !== undefined
        ? overrides.scrapeDelayMs
        : process.env.SCRAPE_DELAY_MS || 2200
    )
  );

  return {
    port,
    nodeEnv,
    isProduction: nodeEnv === 'production',
    jwtSecret,
    adminEmail: (overrides.adminEmail || process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    databasePath,
    scrapeIntervalHours,
    scrapeDelayMs,
    scrapeOnStart:
      overrides.scrapeOnStart !== undefined
        ? Boolean(overrides.scrapeOnStart)
        : process.env.SCRAPE_ON_START !== 'false',
    userAgent: 'ScholarTrackBot/1.0 (student project; public-page monitoring)',
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
      from: process.env.SMTP_FROM || 'ScholarTrack <noreply@scholartrack.local>',
    },
  };
}

module.exports = { loadConfig };
