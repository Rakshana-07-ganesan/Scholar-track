'use strict';

const express = require('express');
const { normalizeTitleForMatch } = require('../services/changeDetector');
const { kolkataToUtcIso } = require('../services/dateParser');

function computeEffectiveStatus(row, nowMs = Date.now()) {
  if (row.notice_status === 'withdrawn' || row.notice_status === 'conflicting') {
    return row.notice_status;
  }
  if (row.due_at) {
    const dueMs = new Date(row.due_at).getTime();
    if (!Number.isNaN(dueMs) && dueMs < nowMs) {
      return 'closed';
    }
  }
  return row.notice_status;
}

function computeProfileMatch(notice, user) {
  if (!user) return { matched: false, reasons: [], hint: null };
  const reasons = [];
  const level = (notice.education_level || '').toLowerCase();
  const userLevel = (user.study_level || '').toLowerCase();
  const disc = (notice.discipline || '').toLowerCase();
  const userDisc = (user.discipline || '').toLowerCase();
  const region = (notice.region || '').toLowerCase();
  const userRegion = (user.region || '').toLowerCase();
  const textBlob = `${notice.title} ${notice.eligibility_excerpt} ${notice.discipline}`.toLowerCase();

  if (level === 'all' || (userLevel && level.includes(userLevel))) {
    reasons.push(`study level (${notice.education_level})`);
  }
  if (userDisc && (disc === 'all' || disc.includes(userDisc) || textBlob.includes(userDisc))) {
    reasons.push('discipline keywords');
  }
  if (region === 'all india' || (userRegion && (region.includes(userRegion) || textBlob.includes(userRegion)))) {
    reasons.push('region');
  }

  const matched = reasons.length >= 2;
  return {
    matched,
    reasons,
    hint: matched ? 'Matches your profile keywords. Please verify on the official site.' : null,
  };
}

function parseFilterBound(value, endOfDay = false) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return kolkataToUtcIso(
      Number(ymd[1]),
      Number(ymd[2]),
      Number(ymd[3]),
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0
    );
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function createNoticesRouter(db, authMiddleware) {
  const router = express.Router();

  // Public summary stats for landing page and dashboard summary strip
  router.get('/stats', (_req, res) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const weekLaterIso = new Date(now.getTime() + 7 * 86400000).toISOString();
    const monthLaterIso = new Date(now.getTime() + 30 * 86400000).toISOString();
    const weekAgoIso = new Date(now.getTime() - 7 * 86400000).toISOString();

    const totalTracked = db
      .prepare("SELECT COUNT(*) AS c FROM notices WHERE notice_status != 'withdrawn'")
      .get().c;
    const closingThisWeek = db
      .prepare(
        "SELECT COUNT(*) AS c FROM notices WHERE due_at IS NOT NULL AND due_at >= ? AND due_at <= ? AND notice_status != 'withdrawn'"
      )
      .get(nowIso, weekLaterIso).c;
    const closingThisMonth = db
      .prepare(
        "SELECT COUNT(*) AS c FROM notices WHERE due_at IS NOT NULL AND due_at >= ? AND due_at <= ? AND notice_status != 'withdrawn'"
      )
      .get(nowIso, monthLaterIso).c;
    const newThisWeek = db
      .prepare("SELECT COUNT(*) AS c FROM notices WHERE captured_at >= ? AND notice_status != 'withdrawn'")
      .get(weekAgoIso).c;
    const dateChanges = db
      .prepare("SELECT COUNT(*) AS c FROM notice_changes WHERE changed_at >= ?")
      .get(weekAgoIso).c;
    const sourcesMonitored = db
      .prepare(
        "SELECT COUNT(*) AS c FROM sources WHERE approval_status = 'approved' AND enabled = 1 AND adapter_key != 'manual_official'"
      )
      .get().c;
    const lastCheckedRow = db
      .prepare('SELECT MAX(last_run_at) AS last_checked_at FROM sources')
      .get();

    res.json({
      totalTracked,
      closingThisWeek,
      closingThisMonth,
      newThisWeek,
      dateChanges,
      sourcesMonitored,
      lastCheckedAt: lastCheckedRow ? lastCheckedRow.last_checked_at : null,
    });
  });

  // Main filtered notices feed + timeline + recent updates
  router.get('/', authMiddleware.requireAuth, (req, res) => {
    const {
      q = '',
      study_level = '',
      discipline = '',
      notice_type = '',
      region = '',
      status = '',
      due_from = '',
      due_to = '',
      saved_only = '',
      sort = 'soonest',
    } = req.query;

    const rows = db
      .prepare(
        `SELECT n.*, s.name AS source_name, s.base_url AS source_base_url,
                CASE WHEN sn.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_saved
         FROM notices n
         JOIN sources s ON s.source_id = n.source_id
         LEFT JOIN saved_notices sn ON sn.notice_id = n.notice_id AND sn.user_id = ?`
      )
      .all(req.user.user_id);

    const nowMs = Date.now();
    const conflictBuckets = new Map();
    for (const r of rows) {
      if (r.notice_status === 'conflicting') {
        const key = normalizeTitleForMatch(r.title);
        if (!conflictBuckets.has(key)) conflictBuckets.set(key, []);
        conflictBuckets.get(key).push({
          notice_id: r.notice_id,
          source_name: r.source_name,
          url: r.url,
          due_at: r.due_at,
          timezone: r.timezone,
        });
      }
    }

    const dueFromIso = parseFilterBound(due_from, false);
    const dueToIso = parseFilterBound(due_to, true);
    const qLower = String(q).trim().toLowerCase();

    const enriched = rows.map((r) => {
      const effectiveStatus = computeEffectiveStatus(r, nowMs);
      const profileMatch = computeProfileMatch(r, req.user);
      const conflictingSources =
        effectiveStatus === 'conflicting'
          ? conflictBuckets.get(normalizeTitleForMatch(r.title)) || []
          : [];
      return {
        ...r,
        notice_status: effectiveStatus,
        is_saved: Boolean(r.is_saved),
        profile_match: profileMatch,
        conflicting_sources: conflictingSources,
      };
    });

    const filtered = enriched.filter((item) => {
      if (saved_only === 'true' && !item.is_saved) return false;
      if (qLower) {
        const haystack =
          `${item.title} ${item.provider} ${item.eligibility_excerpt} ${item.benefit_text} ${item.discipline} ${item.source_name}`.toLowerCase();
        if (!haystack.includes(qLower)) return false;
      }
      if (study_level && study_level !== 'All') {
        if (
          item.education_level !== 'All' &&
          item.education_level.toLowerCase() !== String(study_level).toLowerCase()
        ) {
          return false;
        }
      }
      if (discipline && discipline !== 'All') {
        if (
          item.discipline !== 'All' &&
          !item.discipline.toLowerCase().includes(String(discipline).toLowerCase())
        ) {
          return false;
        }
      }
      if (notice_type && notice_type !== 'All') {
        if (item.notice_type.toLowerCase() !== String(notice_type).toLowerCase()) return false;
      }
      if (region && region !== 'All') {
        if (
          item.region !== 'All India' &&
          !item.region.toLowerCase().includes(String(region).toLowerCase())
        ) {
          return false;
        }
      }
      if (status && status !== 'All') {
        if (item.notice_status !== status) return false;
      }
      if (dueFromIso || dueToIso) {
        if (!item.due_at) return false;
        const itemMs = new Date(item.due_at).getTime();
        if (dueFromIso && itemMs < new Date(dueFromIso).getTime()) return false;
        if (dueToIso && itemMs > new Date(dueToIso).getTime()) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === 'updated') {
        return new Date(b.verified_at).getTime() - new Date(a.verified_at).getTime();
      }
      const rank = (n) => {
        if (n.notice_status === 'withdrawn') return 4;
        if (n.notice_status === 'closed') return 3;
        if (!n.due_at) return 2;
        return 1;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (a.due_at && b.due_at) {
        return new Date(a.due_at).getTime() - new Date(b.due_at).getTime();
      }
      return new Date(b.verified_at).getTime() - new Date(a.verified_at).getTime();
    });

    // Timeline strictly includes upcoming confirmed/date_changed/conflicting deadlines (no unknown dates)
    const timeline = enriched
      .filter(
        (n) =>
          n.due_at &&
          n.notice_status !== 'closed' &&
          n.notice_status !== 'withdrawn' &&
          new Date(n.due_at).getTime() >= nowMs
      )
      .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime())
      .slice(0, 12)
      .map((n) => ({
        notice_id: n.notice_id,
        title: n.title,
        provider: n.provider,
        due_at: n.due_at,
        timezone: n.timezone,
        notice_status: n.notice_status,
        url: n.url,
      }));

    const recentRevisions = db
      .prepare(
        `SELECT nc.*, n.title, n.url, s.name AS source_name
         FROM notice_changes nc
         JOIN notices n ON n.notice_id = nc.notice_id
         JOIN sources s ON s.source_id = n.source_id
         ORDER BY nc.changed_at DESC
         LIMIT 8`
      )
      .all();

    const recentNotices = db
      .prepare(
        `SELECT n.notice_id, n.title, n.url, n.captured_at, n.due_at, n.notice_status, s.name AS source_name
         FROM notices n
         JOIN sources s ON s.source_id = n.source_id
         ORDER BY n.captured_at DESC
         LIMIT 8`
      )
      .all();

    res.json({
      notices: filtered,
      total: filtered.length,
      timeline,
      recent_updates: {
        revisions: recentRevisions,
        new_notices: recentNotices,
      },
    });
  });

  // Single notice detail with full change history and conflict links
  router.get('/:id', authMiddleware.requireAuth, (req, res) => {
    const noticeId = Number(req.params.id);
    if (!Number.isInteger(noticeId) || noticeId <= 0) {
      return res.status(400).json({ error: 'Invalid notice ID.' });
    }

    const row = db
      .prepare(
        `SELECT n.*, s.name AS source_name, s.base_url AS source_base_url,
                CASE WHEN sn.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_saved
         FROM notices n
         JOIN sources s ON s.source_id = n.source_id
         LEFT JOIN saved_notices sn ON sn.notice_id = n.notice_id AND sn.user_id = ?
         WHERE n.notice_id = ?`
      )
      .get(req.user.user_id, noticeId);

    if (!row) {
      return res.status(404).json({ error: 'Notice not found.' });
    }

    const changes = db
      .prepare('SELECT * FROM notice_changes WHERE notice_id = ? ORDER BY changed_at DESC')
      .all(noticeId);

    const effectiveStatus = computeEffectiveStatus(row);
    let conflictingSources = [];
    if (effectiveStatus === 'conflicting') {
      const targetKey = normalizeTitleForMatch(row.title);
      const candidates = db
        .prepare(
          `SELECT n.notice_id, n.title, n.url, n.due_at, n.timezone, s.name AS source_name
           FROM notices n
           JOIN sources s ON s.source_id = n.source_id
           WHERE n.notice_status = 'conflicting'`
        )
        .all();
      conflictingSources = candidates.filter((c) => normalizeTitleForMatch(c.title) === targetKey);
    }

    return res.json({
      notice: {
        ...row,
        notice_status: effectiveStatus,
        is_saved: Boolean(row.is_saved),
        profile_match: computeProfileMatch(row, req.user),
        conflicting_sources: conflictingSources,
        changes,
      },
    });
  });

  router.post('/:id/save', authMiddleware.requireAuth, (req, res) => {
    const noticeId = Number(req.params.id);
    if (!Number.isInteger(noticeId) || noticeId <= 0) {
      return res.status(400).json({ error: 'Invalid notice ID.' });
    }
    const exists = db.prepare('SELECT notice_id FROM notices WHERE notice_id = ?').get(noticeId);
    if (!exists) {
      return res.status(404).json({ error: 'Notice not found.' });
    }

    db.prepare('INSERT OR IGNORE INTO saved_notices (user_id, notice_id, saved_at) VALUES (?, ?, ?)').run(
      req.user.user_id,
      noticeId,
      new Date().toISOString()
    );
    return res.json({ saved: true, notice_id: noticeId });
  });

  router.delete('/:id/save', authMiddleware.requireAuth, (req, res) => {
    const noticeId = Number(req.params.id);
    if (!Number.isInteger(noticeId) || noticeId <= 0) {
      return res.status(400).json({ error: 'Invalid notice ID.' });
    }
    db.prepare('DELETE FROM saved_notices WHERE user_id = ? AND notice_id = ?').run(
      req.user.user_id,
      noticeId
    );
    return res.json({ saved: false, notice_id: noticeId });
  });

  return router;
}

module.exports = { createNoticesRouter, computeEffectiveStatus, computeProfileMatch };
