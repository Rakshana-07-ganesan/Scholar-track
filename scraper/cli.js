'use strict';

const { loadConfig } = require('../config');
const { initDatabase } = require('../db/database');
const { createMailer } = require('../services/mailer');
const { createScraperRunner } = require('./runner');

async function main() {
  const config = loadConfig();
  const db = initDatabase(config.databasePath);
  const mailer = createMailer(config);
  const runner = createScraperRunner(db, config, mailer);

  console.log('Starting ScholarTrack manual scrape run...');
  const results = await runner.runAll();

  console.log('\n=== Scrape Summary ===');
  for (const r of results) {
    console.log(`- [${r.status.toUpperCase()}] ${r.name}: ${r.noticesFound} notices (${r.message})`);
  }

  const totalRow = db.prepare('SELECT COUNT(*) AS count FROM notices').get();
  console.log(`Total notices in database: ${totalRow.count}`);
  db.close();
}

main().catch((err) => {
  console.error('Scrape CLI failed:', err);
  process.exit(1);
});
