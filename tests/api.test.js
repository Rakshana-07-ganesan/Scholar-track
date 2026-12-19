import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server';
import { createChangeDetector } from '../services/changeDetector';

describe('API auth, filters, and security', () => {
  let app;
  let db;
  let mailer;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    const created = createApp({
      configOverrides: {
        jwtSecret: 'vitest-secret-key-at-least-16-chars',
        adminEmail: 'operator@scholartrack.in',
        databasePath: ':memory:',
        scrapeOnStart: false,
      },
    });
    app = created.app;
    db = created.db;
    mailer = created.mailer;
  });

  afterEach(() => {
    db.close();
  });

  it('returns honest empty stats before any scrape', async () => {
    const res = await request(app).get('/api/notices/stats');
    expect(res.status).toBe(200);
    expect(res.body.totalTracked).toBe(0);
    expect(res.body.closingThisWeek).toBe(0);
    expect(res.body.sourcesMonitored).toBeGreaterThanOrEqual(4);
  });

  it('validates signup, rejects duplicate email, rejects wrong password, and assigns admin role', async () => {
    const bad = await request(app).post('/api/auth/signup').send({
      full_name: 'A',
      email: 'invalid',
      password: '123',
      study_level: 'UG',
      discipline: 'CSE',
      region: 'Delhi',
    });
    expect(bad.status).toBe(400);

    const signup = await request(app).post('/api/auth/signup').send({
      full_name: 'Admin User',
      email: 'operator@scholartrack.in',
      password: 'Password123',
      confirm_password: 'Password123',
      study_level: 'PG',
      discipline: 'Data Science',
      region: 'Maharashtra',
    });
    expect(signup.status).toBe(201);
    expect(signup.body.user.role).toBe('admin');

    const dup = await request(app).post('/api/auth/signup').send({
      full_name: 'Admin User 2',
      email: 'operator@scholartrack.in',
      password: 'Password123',
      confirm_password: 'Password123',
      study_level: 'UG',
      discipline: 'CSE',
      region: 'Delhi',
    });
    expect(dup.status).toBe(409);

    const wrongPw = await request(app).post('/api/auth/login').send({
      email: 'operator@scholartrack.in',
      password: 'WrongPassword1',
    });
    expect(wrongPw.status).toBe(401);
  });

  it('filters notices accurately by timezone-aware deadline range and rejects non-official manual URLs', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/signup').send({
      full_name: 'Operator',
      email: 'operator@scholartrack.in',
      password: 'Password123',
      confirm_password: 'Password123',
      study_level: 'UG',
      discipline: 'CSE',
      region: 'All India',
    });

    const src = db.prepare("SELECT * FROM sources WHERE adapter_key = 'nsp_schemes'").get();
    const detector = createChangeDetector(db, mailer);
    await detector.processSourceNotices(src.source_id, [
      {
        url: 'https://scholarships.gov.in/scheme-dec',
        title: 'December Deadline Scheme',
        provider: 'AICTE',
        notice_type: 'scholarship',
        due_at: '2026-12-31T18:29:59.000Z',
        timezone: 'Asia/Kolkata',
        eligibility_excerpt: 'For UG CSE students',
        benefit_text: 'Rs 50,000/yr',
        education_level: 'UG',
        discipline: 'Engineering & Technical',
        region: 'All India',
        withdrawn: false,
      },
      {
        url: 'https://scholarships.gov.in/scheme-feb',
        title: 'February Deadline Scheme',
        provider: 'UGC',
        notice_type: 'fellowship',
        due_at: '2027-02-10T18:29:59.000Z',
        timezone: 'Asia/Kolkata',
        eligibility_excerpt: 'For PhD scholars',
        benefit_text: 'Fellowship',
        education_level: 'PhD',
        discipline: 'All',
        region: 'All India',
        withdrawn: false,
      },
    ]);

    const filtered = await agent.get('/api/notices?due_from=2026-12-20&due_to=2027-01-05');
    expect(filtered.status).toBe(200);
    expect(filtered.body.notices).toHaveLength(1);
    expect(filtered.body.notices[0].title).toBe('December Deadline Scheme');

    const badManual = await agent.post('/api/operator/notices').send({
      url: 'https://www.careers360.com/scholarships/fake',
      title: 'Fake Aggregator Notice',
      provider: 'Careers360',
    });
    expect(badManual.status).toBe(400);
  });
});
