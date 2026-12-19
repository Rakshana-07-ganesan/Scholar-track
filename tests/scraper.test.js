import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { initDatabase } from '../db/database';
import { createMailer } from '../services/mailer';
import { createChangeDetector } from '../services/changeDetector';
import { createScraperRunner } from '../scraper/runner';
import nspSchemes from '../scraper/adapters/nspSchemes';

const FIXTURES = path.join(__dirname, 'fixtures');

function readFixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

describe('scraper, change detection, and acceptance checks', () => {
  it('handles malformed HTML, deduplicates entries, and rejects non-official domains', () => {
    const html = readFixture('malformed.html');
    const parsed = nspSchemes.parse(html);
    const normalized = nspSchemes.normalize(parsed);

    expect(normalized).toHaveLength(1);
    expect(normalized[0].title).toBe('Duplicate Valid Official Scheme');
    expect(normalized[0].url).toBe('https://scholarships.gov.in/public/schemeGuidelines/DUP_1.pdf');
  });

  it('keeps unknown deadline as null and date_not_announced (never invents dates)', async () => {
    const db = initDatabase(':memory:');
    const mailer = createMailer({ smtp: {} });
    const detector = createChangeDetector(db, mailer);
    const source = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_schemes'").get();

    const items = nspSchemes.normalize(nspSchemes.parse(readFixture('nsp_schemes_initial.html')));
    await detector.processSourceNotices(source.source_id, items);

    const pending = db
      .prepare("SELECT * FROM notices WHERE title LIKE '%Schedule Pending%'")
      .get();
    expect(pending.due_at).toBeNull();
    expect(pending.notice_status).toBe('date_not_announced');
    expect(pending.url).toBe('https://scholarships.gov.in/public/schemeGuidelines/NFHE_GUIDE.pdf');
    db.close();
  });

  it('records deadline revision as an update with change history and triggers ONE alert per revision', async () => {
    const db = initDatabase(':memory:');
    const mailer = createMailer({ smtp: {} });
    const detector = createChangeDetector(db, mailer);
    const source = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_schemes'").get();

    const initial = nspSchemes.normalize(nspSchemes.parse(readFixture('nsp_schemes_initial.html')));
    await detector.processSourceNotices(source.source_id, initial);

    const revised = nspSchemes.normalize(nspSchemes.parse(readFixture('nsp_schemes_revised.html')));
    await detector.processSourceNotices(source.source_id, revised);
    // Run exact same revision a second time
    await detector.processSourceNotices(source.source_id, revised);

    const csss = db.prepare("SELECT * FROM notices WHERE title LIKE '%CSSS%'").all();
    expect(csss).toHaveLength(1);
    expect(csss[0].notice_status).toBe('date_changed');
    expect(csss[0].due_at).toBe('2027-01-15T18:29:59.000Z');

    const changes = db
      .prepare('SELECT * FROM notice_changes WHERE notice_id = ?')
      .all(csss[0].notice_id);
    expect(changes).toHaveLength(1);
    expect(changes[0].previous_deadline).toBe('2026-12-31T18:29:59.000Z');
    expect(changes[0].updated_deadline).toBe('2027-01-15T18:29:59.000Z');

    const revisionAlerts = db
      .prepare("SELECT * FROM alerts WHERE notice_id = ? AND alert_type = 'deadline_revision'")
      .all(csss[0].notice_id);
    expect(revisionAlerts).toHaveLength(1);
    expect(revisionAlerts[0].revision_key).not.toMatch(/\d{2}:\d{2}:\d{2}/);
    db.close();
  });

  it('flags conflicting dates when two official sources disagree', async () => {
    const db = initDatabase(':memory:');
    const mailer = createMailer({ smtp: {} });
    const detector = createChangeDetector(db, mailer);
    const s1 = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_schemes'").get();
    const s2 = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_announcements'").get();

    await detector.processSourceNotices(s1.source_id, [
      {
        url: 'https://scholarships.gov.in/scheme-a',
        title: 'PM-USP Central Sector Scheme Of Scholarship',
        provider: 'DoHE',
        notice_type: 'scholarship',
        due_at: '2026-12-31T18:29:59.000Z',
        timezone: 'Asia/Kolkata',
        eligibility_excerpt: 'Official excerpt',
        benefit_text: 'Official benefit',
        education_level: 'UG',
        discipline: 'All',
        region: 'All India',
        withdrawn: false,
      },
    ]);

    await detector.processSourceNotices(s2.source_id, [
      {
        url: 'https://scholarships.gov.in/announcement-a',
        title: 'PM-USP Central Sector Scheme Of Scholarship',
        provider: 'NSP',
        notice_type: 'scholarship',
        due_at: '2027-01-15T18:29:59.000Z',
        timezone: 'Asia/Kolkata',
        eligibility_excerpt: 'Official excerpt 2',
        benefit_text: 'Official benefit',
        education_level: 'UG',
        discipline: 'All',
        region: 'All India',
        withdrawn: false,
      },
    ]);

    const rows = db.prepare('SELECT notice_status FROM notices').all();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.notice_status === 'conflicting')).toBe(true);
    db.close();
  });

  it('flags inaccessible or zero-notice sources without wiping existing notices', async () => {
    const db = initDatabase(':memory:');
    const mailer = createMailer({ smtp: {} });
    const detector = createChangeDetector(db, mailer);
    const src = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_schemes'").get();

    const initial = nspSchemes.normalize(nspSchemes.parse(readFixture('nsp_schemes_initial.html')));
    await detector.processSourceNotices(src.source_id, initial);

    const failingRunner = createScraperRunner(db, { userAgent: 'TestBot/1.0', scrapeDelayMs: 0 }, mailer, {
      checkRobots: async () => ({ allowed: true, status: '404_no_restrictions' }),
      adapters: {
        nsp_schemes: {
          fetch: async () => {
            throw new Error('HTTP 500 from scholarships.gov.in');
          },
          parse: () => [],
          normalize: () => [],
        },
      },
    });

    const failRes = await failingRunner.runSource(src);
    expect(failRes.status).toBe('failed');
    expect(db.prepare('SELECT COUNT(*) AS c FROM notices').get().c).toBe(2);

    const zeroRunner = createScraperRunner(db, { userAgent: 'TestBot/1.0', scrapeDelayMs: 0 }, mailer, {
      checkRobots: async () => ({ allowed: true, status: 'allowed' }),
      adapters: {
        nsp_schemes: {
          fetch: async () => '<html><body>Empty</body></html>',
          parse: () => [],
          normalize: () => [],
        },
      },
    });

    const zeroRes = await zeroRunner.runSource(src);
    expect(zeroRes.status).toBe('failed');
    expect(zeroRes.message).toBe('No recognizable notices found; layout may have changed');
    db.close();
  });
});
