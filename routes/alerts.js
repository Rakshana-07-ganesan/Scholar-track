'use strict';

const express = require('express');

function createAlertsRouter(db, authMiddleware) {
  const router = express.Router();

  router.get('/', authMiddleware.requireAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT a.*, n.title AS notice_title, n.url AS notice_url, n.due_at,
                CASE WHEN uar.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_read
         FROM alerts a
         JOIN notices n ON n.notice_id = a.notice_id
         LEFT JOIN user_alert_reads uar ON uar.alert_id = a.alert_id AND uar.user_id = ?
         ORDER BY a.created_at DESC
         LIMIT 50`
      )
      .all(req.user.user_id);

    const alerts = rows.map((r) => ({ ...r, is_read: Boolean(r.is_read) }));
    const unreadCount = alerts.filter((a) => !a.is_read).length;

    res.json({ alerts, unreadCount });
  });

  router.post('/:id/read', authMiddleware.requireAuth, (req, res) => {
    const alertId = Number(req.params.id);
    if (!Number.isInteger(alertId) || alertId <= 0) {
      return res.status(400).json({ error: 'Invalid alert ID.' });
    }
    const exists = db.prepare('SELECT alert_id FROM alerts WHERE alert_id = ?').get(alertId);
    if (!exists) {
      return res.status(404).json({ error: 'Alert not found.' });
    }

    db.prepare('INSERT OR IGNORE INTO user_alert_reads (user_id, alert_id, read_at) VALUES (?, ?, ?)').run(
      req.user.user_id,
      alertId,
      new Date().toISOString()
    );
    return res.json({ ok: true });
  });

  router.post('/read-all', authMiddleware.requireAuth, (req, res) => {
    const now = new Date().toISOString();
    const allIds = db.prepare('SELECT alert_id FROM alerts').all();
    const stmt = db.prepare(
      'INSERT OR IGNORE INTO user_alert_reads (user_id, alert_id, read_at) VALUES (?, ?, ?)'
    );
    const markAll = db.transaction(() => {
      for (const row of allIds) {
        stmt.run(req.user.user_id, row.alert_id, now);
      }
    });
    markAll();
    return res.json({ ok: true });
  });

  return router;
}

module.exports = { createAlertsRouter };
