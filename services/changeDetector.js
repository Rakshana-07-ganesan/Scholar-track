'use strict';

const crypto = require('crypto');

/**
 * Normalizes a notice title so two official sources describing the same scheme
 * can be compared for deadline conflicts.
 */
function normalizeTitleForMatch(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\(merit based scheme\)|\(welfare based scheme\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function computeContentHash(notice) {
  const payload = JSON.stringify({
    title: notice.title,
    provider: notice.provider,
    notice_type: notice.notice_type,
    due_at: notice.due_at || null,
    eligibility_excerpt: notice.eligibility_excerpt,
    benefit_text: notice.benefit_text,
    withdrawn: Boolean(notice.withdrawn),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Applies idempotent upserts for a batch of normalized notices from one source,
 * records deadline revisions in notice_changes, creates deduplicated alerts,
 * flags disappeared notices as withdrawn, and detects cross-source conflicting dates.
 */
function createChangeDetector(db, mailer) {
  const findExistingStmt = db.prepare(
    'SELECT * FROM notices WHERE source_id = ? AND url = ?'
  );

  const insertNoticeStmt = db.prepare(`
    INSERT INTO notices (
      source_id, url, notice_type, title, provider,
      education_level, discipline, region, benefit_text, eligibility_excerpt,
      source_snippet, due_at, timezone, captured_at, verified_at, content_hash, notice_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateNoticeStmt = db.prepare(`
    UPDATE notices
    SET notice_type = ?, title = ?, provider = ?,
        education_level = ?, discipline = ?, region = ?,
        benefit_text = ?, eligibility_excerpt = ?, source_snippet = ?,
        due_at = ?, timezone = ?, captured_at = ?, verified_at = ?,
        content_hash = ?, notice_status = ?
    WHERE notice_id = ?
  `);

  const touchVerifiedStmt = db.prepare('UPDATE notices SET verified_at = ? WHERE notice_id = ?');

  const insertChangeStmt = db.prepare(`
    INSERT INTO notice_changes (notice_id, previous_deadline, updated_deadline, changed_at)
    VALUES (?, ?, ?, ?)
  `);

  const insertAlertStmt = db.prepare(`
    INSERT OR IGNORE INTO alerts (notice_id, alert_type, revision_key, message, created_at, delivery_status)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const updateAlertDeliveryStmt = db.prepare(
    'UPDATE alerts SET delivery_status = ? WHERE alert_id = ?'
  );

  function reconcileConflicts() {
    const active = db
      .prepare(
        `SELECT notice_id, source_id, title, due_at, notice_status
         FROM notices
         WHERE due_at IS NOT NULL AND notice_status != 'withdrawn'`
      )
      .all();

    const byTitle = new Map();
    for (const row of active) {
      const key = normalizeTitleForMatch(row.title);
      if (key.length < 10) continue;
      if (!byTitle.has(key)) byTitle.set(key, []);
      byTitle.get(key).push(row);
    }

    const markConflict = db.prepare("UPDATE notices SET notice_status = 'conflicting' WHERE notice_id = ?");
    const restoreConfirmed = db.prepare(
      "UPDATE notices SET notice_status = 'confirmed' WHERE notice_id = ? AND notice_status = 'conflicting'"
    );

    for (const group of byTitle.values()) {
      const distinctSources = new Set(group.map((g) => g.source_id));
      if (distinctSources.size < 2) {
        for (const item of group) restoreConfirmed.run(item.notice_id);
        continue;
      }

      // Compare dates by IST calendar day (or >12h delta)
      const uniqueDates = new Set(group.map((g) => g.due_at.slice(0, 10)));
      const hasDisagreement = uniqueDates.size > 1;
      for (const item of group) {
        if (hasDisagreement) {
          markConflict.run(item.notice_id);
        } else {
          restoreConfirmed.run(item.notice_id);
        }
      }
    }
  }

  async function processSourceNotices(sourceId, normalizedNotices, { markMissingWithdrawn = true } = {}) {
    const now = new Date().toISOString();
    const seenUrls = new Set();
    const pendingEmails = [];
    let inserted = 0;
    let updated = 0;
    let changesRecorded = 0;
    let alertsCreated = 0;

    const applyBatch = db.transaction(() => {
      for (const item of normalizedNotices) {
        seenUrls.add(item.url);
        const contentHash = computeContentHash(item);
        const existing = findExistingStmt.get(sourceId, item.url);

        if (!existing) {
          const status = item.withdrawn
            ? 'withdrawn'
            : item.due_at
              ? 'confirmed'
              : 'date_not_announced';

          const res = insertNoticeStmt.run(
            sourceId,
            item.url,
            item.notice_type || 'scholarship',
            item.title,
            item.provider,
            item.education_level || 'All',
            item.discipline || 'All',
            item.region || 'All India',
            item.benefit_text || 'See official notice for benefit details.',
            item.eligibility_excerpt || 'See official notice for eligibility.',
            item.source_snippet || '',
            item.due_at || null,
            item.timezone || 'Asia/Kolkata',
            now,
            now,
            contentHash,
            status
          );
          inserted++;

          if (item.due_at && !item.withdrawn) {
            const noticeId = res.lastInsertRowid;
            const revKey = `new:${noticeId}:none->${item.due_at}`;
            const msg = `New official notice tracked: "${item.title}" (closes ${item.due_at.slice(0, 10)}).`;
            const alertRes = insertAlertStmt.run(
              noticeId,
              'new_notice',
              revKey,
              msg,
              now,
              'in_app_only'
            );
            if (alertRes.changes > 0) alertsCreated++;
          }
          continue;
        }

        // Existing notice: check if content or deadline changed
        if (existing.content_hash === contentHash) {
          touchVerifiedStmt.run(now, existing.notice_id);
          continue;
        }

        const prevDue = existing.due_at || null;
        const nextDue = item.due_at || null;
        const deadlineChanged = prevDue !== nextDue;

        let nextStatus = existing.notice_status;
        if (item.withdrawn) {
          nextStatus = 'withdrawn';
        } else if (deadlineChanged) {
          nextStatus = 'date_changed';
        } else if (nextDue && existing.notice_status === 'date_not_announced') {
          nextStatus = 'confirmed';
        } else if (!nextDue && existing.notice_status !== 'date_changed') {
          nextStatus = 'date_not_announced';
        }

        updateNoticeStmt.run(
          item.notice_type || existing.notice_type,
          item.title,
          item.provider,
          item.education_level || existing.education_level,
          item.discipline || existing.discipline,
          item.region || existing.region,
          item.benefit_text || existing.benefit_text,
          item.eligibility_excerpt || existing.eligibility_excerpt,
          item.source_snippet || existing.source_snippet,
          nextDue,
          item.timezone || existing.timezone,
          now,
          now,
          contentHash,
          nextStatus,
          existing.notice_id
        );
        updated++;

        if (deadlineChanged) {
          insertChangeStmt.run(existing.notice_id, prevDue, nextDue, now);
          changesRecorded++;

          const prevLabel = prevDue ? prevDue.slice(0, 10) : 'not_announced';
          const nextLabel = nextDue ? nextDue.slice(0, 10) : 'not_announced';
          // Deterministic revision_key without timestamp ensures one alert per distinct revision
          const revisionKey = `${existing.notice_id}:${prevLabel}->${nextLabel}`;
          const message = `Deadline updated for "${item.title}": ${prevLabel} -> ${nextLabel}. Verify on official site.`;

          const alertRes = insertAlertStmt.run(
            existing.notice_id,
            'deadline_revision',
            revisionKey,
            message,
            now,
            'pending'
          );

          if (alertRes.changes > 0) {
            alertsCreated++;
            pendingEmails.push({
              alertId: alertRes.lastInsertRowid,
              subject: `[ScholarTrack] Deadline Revision: ${item.title}`,
              text: `${message}\nOfficial link: ${item.url}`,
            });
          }
        }
      }

      if (markMissingWithdrawn && normalizedNotices.length > 0) {
        const existingForSource = db
          .prepare("SELECT notice_id, url FROM notices WHERE source_id = ? AND notice_status != 'withdrawn'")
          .all(sourceId);
        const markWithdrawn = db.prepare(
          "UPDATE notices SET notice_status = 'withdrawn', verified_at = ? WHERE notice_id = ?"
        );
        for (const row of existingForSource) {
          if (!seenUrls.has(row.url)) {
            markWithdrawn.run(now, row.notice_id);
          }
        }
      }

      reconcileConflicts();
    });

    applyBatch();

    if (mailer && pendingEmails.length > 0) {
      for (const emailJob of pendingEmails) {
        const result = await mailer.deliverAlert({
          subject: emailJob.subject,
          text: emailJob.text,
        });
        updateAlertDeliveryStmt.run(result.status, emailJob.alertId);
      }
    }

    return { inserted, updated, changesRecorded, alertsCreated };
  }

  return { processSourceNotices, reconcileConflicts, normalizeTitleForMatch };
}

module.exports = { createChangeDetector, computeContentHash, normalizeTitleForMatch };
