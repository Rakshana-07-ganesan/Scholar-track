'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { validateSignupInput, validateLoginInput, ALLOWED_STUDY_LEVELS } = require('../middleware/validate');

const BCRYPT_COST = 12;

function createAuthRouter(db, config, authMiddleware, authLimiter) {
  const router = express.Router();

  router.post('/signup', authLimiter, async (req, res) => {
    try {
      const check = validateSignupInput(req.body || {});
      if (!check.valid) {
        return res.status(400).json({ error: 'Validation failed', fields: check.errors });
      }

      const { full_name, email, password, study_level, discipline, region } = check.data;
      const existing = db.prepare('SELECT user_id FROM users WHERE email = ?').get(email);
      if (existing) {
        return res.status(409).json({
          error: 'An account with this email already exists. Try logging in instead.',
          fields: { email: 'This email is already registered.' },
        });
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      const role = config.adminEmail && email === config.adminEmail ? 'admin' : 'student';
      const now = new Date().toISOString();

      const result = db
        .prepare(
          `INSERT INTO users (full_name, email, password_hash, study_level, discipline, region, role, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(full_name, email, passwordHash, study_level, discipline, region, role, now);

      const user = db
        .prepare(
          'SELECT user_id, full_name, email, study_level, discipline, region, theme_preference, role, created_at FROM users WHERE user_id = ?'
        )
        .get(result.lastInsertRowid);

      authMiddleware.setSessionCookie(res, user, false);
      return res.status(201).json({ user });
    } catch (err) {
      console.error('Signup error:', err.message);
      return res.status(500).json({ error: 'Could not create account. Please try again.' });
    }
  });

  router.post('/login', authLimiter, async (req, res) => {
    try {
      const check = validateLoginInput(req.body || {});
      if (!check.valid) {
        return res.status(400).json({ error: 'Please check your email and password.', fields: check.errors });
      }

      const { email, password, remember_me } = check.data;
      const row = db
        .prepare(
          'SELECT user_id, full_name, email, password_hash, study_level, discipline, region, theme_preference, role, created_at FROM users WHERE email = ?'
        )
        .get(email);

      if (!row) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const matches = await bcrypt.compare(password, row.password_hash);
      if (!matches) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const { password_hash: _ignored, ...user } = row;
      authMiddleware.setSessionCookie(res, user, remember_me);
      return res.json({ user });
    } catch (err) {
      console.error('Login error:', err.message);
      return res.status(500).json({ error: 'Login failed. Please try again.' });
    }
  });

  router.post('/logout', (_req, res) => {
    authMiddleware.clearSessionCookie(res);
    return res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    return res.json({ user: req.user });
  });

  router.patch('/profile', authMiddleware.requireAuth, (req, res) => {
    const body = req.body || {};
    const theme = body.theme_preference;
    const updates = [];
    const params = [];

    if (theme === 'light' || theme === 'dark') {
      updates.push('theme_preference = ?');
      params.push(theme);
    }
    if (typeof body.study_level === 'string' && ALLOWED_STUDY_LEVELS.has(body.study_level.trim())) {
      updates.push('study_level = ?');
      params.push(body.study_level.trim());
    }
    if (typeof body.discipline === 'string' && body.discipline.trim().length >= 2) {
      updates.push('discipline = ?');
      params.push(body.discipline.trim().slice(0, 100));
    }
    if (typeof body.region === 'string' && body.region.trim().length >= 2) {
      updates.push('region = ?');
      params.push(body.region.trim().slice(0, 100));
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid profile fields provided.' });
    }

    params.push(req.user.user_id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE user_id = ?`).run(...params);

    const updated = db
      .prepare(
        'SELECT user_id, full_name, email, study_level, discipline, region, theme_preference, role, created_at FROM users WHERE user_id = ?'
      )
      .get(req.user.user_id);

    return res.json({ user: updated });
  });

  return router;
}

module.exports = { createAuthRouter };
