'use strict';

const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'st_session';

function createAuthMiddleware(config, db) {
  function attachUser(req, _res, next) {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (!token) {
      req.user = null;
      return next();
    }
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db
        .prepare(
          'SELECT user_id, full_name, email, study_level, discipline, region, theme_preference, role, created_at FROM users WHERE user_id = ?'
        )
        .get(payload.userId);
      req.user = user || null;
    } catch {
      req.user = null;
    }
    next();
  }

  function requireAuth(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Operator (admin) access required.' });
    }
    next();
  }

  function setSessionCookie(res, user, rememberMe = false) {
    const expiresIn = rememberMe ? '30d' : '24h';
    const maxAge = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const token = jwt.sign({ userId: user.user_id, role: user.role }, config.jwtSecret, {
      expiresIn,
    });
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      maxAge,
      path: '/',
    });
  }

  function clearSessionCookie(res) {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
    });
  }

  return {
    COOKIE_NAME,
    attachUser,
    requireAuth,
    requireAdmin,
    setSessionCookie,
    clearSessionCookie,
  };
}

module.exports = { createAuthMiddleware };
