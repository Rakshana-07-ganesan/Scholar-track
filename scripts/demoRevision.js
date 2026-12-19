'use strict';

const fs = require('fs');
const path = require('path');

// Safety guard: never run demo revision against production database
if (process.env.NODE_ENV === 'production') {
  console.error('REFUSING TO RUN: demo:revision is strictly for test/local fixture verification.');
  process.exit(1);
}

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-demo-revision-secret-123456';

const { initDatabase } = require('../db/database');
const { createMailer } = require('../services/mailer');
const { createChangeDetector } = require('../services/changeDetector');
const nspSchemes = require('../scraper/adapters/nspSchemes');

async function runDemoRevision() {
  const db = initDatabase(':memory:');
  const mailer = createMailer({
    smtp: { host: '', port: 587, secure: false, user: '', pass: '', from: 'demo@local' },
  });
  const detector = createChangeDetector(db, mailer);

  const source = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_schemes'").get();
  const initialHtml = fs.readFileSync(
    path.join(__dirname, '..', 'tests', 'fixtures', 'nsp_schemes_initial.html'),
    'utf8'
  );
  const revisedHtml = fs.readFileSync(
    path.join(__dirname, '..', 'tests', 'fixtures', 'nsp_schemes_revised.html'),
    'utf8'
  );

  const initialNotices = nspSchemes.normalize(nspSchemes.parse(initialHtml));
  const firstPass = await detector.processSourceNotices(source.source_id, initialNotices);
  console.log('Step 1 (Initial fixture):', firstPass);

  const revisedNotices = nspSchemes.normalize(nspSchemes.parse(revisedHtml));
  const secondPass = await detector.processSourceNotices(source.source_id, revisedNotices);
  console.log('Step 2 (Revised deadline fixture):', secondPass);

  // Run revised fixture a second time to verify alert deduplication
  const thirdPass = await detector.processSourceNotices(source.source_id, revisedNotices);
  console.log('Step 3 (Repeat same revision):', thirdPass);

  const changes = db.prepare('SELECT * FROM notice_changes').all();
  const alerts = db.prepare('SELECT alert_id, alert_type, revision_key, message FROM alerts').all();

  console.log('\nRecorded notice_changes:', changes);
  console.log('Recorded alerts:', alerts);
  db.close();
}

runDemoRevision().catch((err) => {
  console.error(err);
  process.exit(1);
});
