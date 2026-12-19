'use strict';

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const cron = require('node-cron');

const { loadConfig } = require('./config');
const { initDatabase } = require('./db/database');
const { createAuthMiddleware } = require('./middleware/auth');
const { createMailer } = require('./services/mailer');
const { createScraperRunner } = require('./scraper/runner');
const { createAuthRouter } = require('./routes/auth');
const { createNoticesRouter } = require('./routes/notices');
const { createAlertsRouter } = require('./routes/alerts');
const { createOperatorRouter } = require('./routes/operator');

function createApp(options = {}) {
  const config = loadConfig(options.configOverrides || {});
  const db = options.db || initDatabase(config.databasePath);
  const mailer = options.mailer || createMailer(config);
  const runner = options.runner || createScraperRunner(db, config, mailer);
  const authMiddleware = createAuthMiddleware(config, db);

  const app = express();
  const startedAt = Date.now();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
        },
      },
    })
  );
  app.use(express.json({ limit: '512kb' }));
  app.use(cookieParser());
  app.use(authMiddleware.attachUser);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
  });

  app.get('/health', (_req, res) => {
    try {
      const countRow = db.prepare('SELECT COUNT(*) AS count FROM notices').get();
      res.json({
        status: 'ok',
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        database: 'connected',
        noticesCount: countRow.count,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ status: 'error', error: err.message });
    }
  });

  app.use('/api/auth', createAuthRouter(db, config, authMiddleware, authLimiter));
  app.use('/api/notices', createNoticesRouter(db, authMiddleware));
  app.use('/api/alerts', createAlertsRouter(db, authMiddleware));
  app.use('/api/operator', createOperatorRouter(db, config, authMiddleware, runner, mailer));

  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir));

  // SPA / multi-route fallback for clean client URLs and proper 404 page for unknown API/asset routes
  const knownPages = new Set([
    '/',
    '/login',
    '/signup',
    '/dashboard',
    '/saved',
    '/alerts',
    '/operator',
  ]);

  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    if (knownPages.has(req.path) || /^\/notice\/\d+$/.test(req.path)) {
      return res.sendFile(path.join(publicDir, 'index.html'));
    }
    return res.status(404).sendFile(path.join(publicDir, '404.html'));
  });

  return { app, db, config, runner, mailer };
}

function startScheduler(runner, config) {
  const hours = config.scrapeIntervalHours;
  const cronExpr = hours >= 24 ? '0 2 * * *' : `0 */${hours} * * *`;

  if (config.scrapeOnStart) {
    setImmediate(() => {
      console.log('Running initial first-run scrape on startup...');
      runner.runAll().catch((err) => console.error('Initial scrape error:', err.message));
    });
  }

  return cron.schedule(cronExpr, () => {
    console.log(`Scheduled scrape triggered (every ${hours}h)...`);
    runner.runAll().catch((err) => console.error('Scheduled scrape error:', err.message));
  });
}

if (require.main === module) {
  const { app, db, config, runner } = createApp();
  const server = app.listen(config.port, () => {
    console.log(`ScholarTrack listening on http://localhost:${config.port} (${config.nodeEnv})`);
  });
  const cronTask = startScheduler(runner, config);

  const shutdown = () => {
    cronTask.stop();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp, startScheduler };
