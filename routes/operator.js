'use strict';

const express = require('express');
const cheerio = require('cheerio');
const { validateOfficialUrl } = require('../services/domainPolicy');
const { checkRobots } = require('../services/robotsChecker');
const { extractDeadlineFromText, parseDeadlineDate } = require('../services/dateParser');
const { createChangeDetector } = require('../services/changeDetector');
const {
  cleanText,
  inferEducationLevel,
  inferDiscipline,
  inferRegion,
  inferNoticeType,
} = require('../scraper/adapters/helpers');

function ensureManualSource(db) {
  let row = db.prepare("SELECT * FROM sources WHERE adapter_key = 'manual_official'").get();
  if (!row) {
    const res = db
      .prepare(
        `INSERT INTO sources (name, base_url, adapter_key, approval_status, enabled, robots_status, terms_reviewed_at)
         VALUES (?, ?, 'manual_official', 'approved', 0, 'manual_operator_verified', ?)`
      )
      .run('Operator Verified Official URLs', 'https://scholarships.gov.in', new Date().toISOString());
    row = db.prepare('SELECT * FROM sources WHERE source_id = ?').get(res.lastInsertRowid);
  }
  return row;
}

function createOperatorRouter(db, config, authMiddleware, runner, mailer) {
  const router = express.Router();
  const changeDetector = createChangeDetector(db, mailer);

  router.use(authMiddleware.requireAdmin);

  router.get('/sources', (_req, res) => {
    const sources = db
      .prepare(
        `SELECT s.*,
                (SELECT COUNT(*) FROM notices n WHERE n.source_id = s.source_id) AS total_notices,
                (SELECT notices_found FROM scrape_logs l WHERE l.source_id = s.source_id ORDER BY l.log_id DESC LIMIT 1) AS last_notices_found,
                (SELECT message FROM scrape_logs l WHERE l.source_id = s.source_id ORDER BY l.log_id DESC LIMIT 1) AS last_message
         FROM sources s
         ORDER BY s.source_id ASC`
      )
      .all();
    res.json({ sources });
  });

  router.patch('/sources/:id', (req, res) => {
    const sourceId = Number(req.params.id);
    if (!Number.isInteger(sourceId) || sourceId <= 0) {
      return res.status(400).json({ error: 'Invalid source ID.' });
    }
    const existing = db.prepare('SELECT * FROM sources WHERE source_id = ?').get(sourceId);
    if (!existing) {
      return res.status(404).json({ error: 'Source not found.' });
    }

    const body = req.body || {};
    const updates = [];
    const params = [];

    if (typeof body.enabled === 'boolean' || body.enabled === 0 || body.enabled === 1) {
      updates.push('enabled = ?');
      params.push(body.enabled ? 1 : 0);
    }
    if (['approved', 'pending', 'rejected'].includes(body.approval_status)) {
      updates.push('approval_status = ?');
      params.push(body.approval_status);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Nothing valid to update.' });
    }

    params.push(sourceId);
    db.prepare(`UPDATE sources SET ${updates.join(', ')} WHERE source_id = ?`).run(...params);

    const updated = db.prepare('SELECT * FROM sources WHERE source_id = ?').get(sourceId);
    return res.json({ source: updated });
  });

  router.get('/logs', (_req, res) => {
    const logs = db
      .prepare(
        `SELECT l.*, s.name AS source_name, s.adapter_key
         FROM scrape_logs l
         JOIN sources s ON s.source_id = l.source_id
         ORDER BY l.log_id DESC
         LIMIT 50`
      )
      .all();
    const failed = logs.filter((l) => l.status === 'failed');
    res.json({ logs, failed });
  });

  router.post('/scrape', async (req, res) => {
    try {
      const sourceId = req.body && req.body.source_id ? Number(req.body.source_id) : null;
      const results = await runner.runAll({ sourceId });
      res.json({ results });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Fetch an official URL and extract preview metadata for operator confirmation
  router.post('/notices/extract', async (req, res) => {
    const urlCheck = validateOfficialUrl(req.body && req.body.url);
    if (!urlCheck.allowed) {
      return res.status(400).json({ error: urlCheck.reason });
    }

    const robots = await checkRobots(urlCheck.normalizedUrl, config.userAgent);
    if (!robots.allowed) {
      return res.status(403).json({
        error: `robots.txt prohibits automated fetch for this URL (${robots.status}).`,
      });
    }

    try {
      const response = await fetch(urlCheck.normalizedUrl, {
        headers: { 'User-Agent': config.userAgent },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        return res.status(502).json({ error: `Official page returned HTTP ${response.status}` });
      }
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('pdf')) {
        return res.json({
          preview: {
            url: urlCheck.normalizedUrl,
            title: urlCheck.normalizedUrl.split('/').pop() || 'Official PDF Notice',
            provider: urlCheck.host,
            notice_type: 'scholarship',
            deadline_text: '',
            eligibility_excerpt: 'Official PDF notification. Review PDF before confirming fields.',
            benefit_text: 'See official PDF notice for benefit details.',
            education_level: 'All',
            discipline: 'All',
            region: 'All India',
          },
        });
      }

      const html = await response.text();
      const $ = cheerio.load(html);
      $('script, style, nav, footer').remove();
      const title = cleanText($('h1').first().text()) || cleanText($('title').text()) || urlCheck.host;
      const bodyText = cleanText($('main').text() || $('body').text()).slice(0, 3000);
      const extracted = extractDeadlineFromText(bodyText);

      return res.json({
        preview: {
          url: urlCheck.normalizedUrl,
          title: title.slice(0, 180),
          provider: urlCheck.host,
          notice_type: inferNoticeType(`${title} ${bodyText}`),
          deadline_text: extracted.deadlineText || '',
          eligibility_excerpt: extracted.sourceSnippet || bodyText.slice(0, 350) || 'See official notice for eligibility.',
          benefit_text: 'See official notice for financial benefit details.',
          education_level: inferEducationLevel(`${title} ${bodyText}`),
          discipline: inferDiscipline(`${title} ${bodyText}`),
          region: inferRegion(`${title} ${bodyText}`),
        },
      });
    } catch (err) {
      return res.status(502).json({ error: `Could not fetch official page: ${err.message}` });
    }
  });

  // Confirm and save an official notice from the Operator form
  router.post('/notices', async (req, res) => {
    const body = req.body || {};
    const urlCheck = validateOfficialUrl(body.url);
    if (!urlCheck.allowed) {
      return res.status(400).json({ error: urlCheck.reason });
    }

    const title = cleanText(body.title);
    const provider = cleanText(body.provider);
    if (title.length < 4 || provider.length < 2) {
      return res.status(400).json({ error: 'Title and provider are required.' });
    }

    const parsedDeadline = body.deadline_text ? parseDeadlineDate(String(body.deadline_text)) : null;
    const manualSource = ensureManualSource(db);

    const normalized = {
      url: urlCheck.normalizedUrl,
      title,
      provider,
      notice_type: ['scholarship', 'fellowship', 'grant'].includes(body.notice_type)
        ? body.notice_type
        : 'scholarship',
      deadline_text: parsedDeadline ? parsedDeadline.matchedText : null,
      due_at: parsedDeadline ? parsedDeadline.dueAtUtc : null,
      timezone: parsedDeadline ? parsedDeadline.timezone : 'Asia/Kolkata',
      eligibility_excerpt:
        cleanText(body.eligibility_excerpt) || 'See official notice for eligibility.',
      source_snippet: cleanText(body.deadline_text) || '',
      benefit_text:
        cleanText(body.benefit_text) || 'See official notice for benefit details.',
      education_level: cleanText(body.education_level) || 'All',
      discipline: cleanText(body.discipline) || 'All',
      region: cleanText(body.region) || 'All India',
      withdrawn: false,
    };

    const stats = await changeDetector.processSourceNotices(manualSource.source_id, [normalized], {
      markMissingWithdrawn: false,
    });
    const saved = db
      .prepare('SELECT * FROM notices WHERE source_id = ? AND url = ?')
      .get(manualSource.source_id, urlCheck.normalizedUrl);

    return res.status(201).json({ notice: saved, stats });
  });

  router.get('/alerts-log', (_req, res) => {
    const logs = db
      .prepare(
        `SELECT a.*, n.title AS notice_title, n.url AS notice_url
         FROM alerts a
         JOIN notices n ON n.notice_id = a.notice_id
         ORDER BY a.created_at DESC
         LIMIT 50`
      )
      .all();
    res.json({ logs });
  });

  return router;
}

module.exports = { createOperatorRouter };
