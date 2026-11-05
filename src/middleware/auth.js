const { pool } = require('../config/db');
const HttpError = require('../utils/httpError');
const { safeNext } = require('../utils/safeNext');

const HOME_BY_ROLE = { student: '/lobby', teacher: '/teacher', admin: '/admin' };
const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function sessionTooOld(session) {
  return Boolean(session?.startedAt) && Date.now() - session.startedAt > SESSION_MAX_AGE_MS;
}

async function loadUser(req, res, next) {
  req.user = null;
  const userId = req.session && req.session.userId;
  if (!userId) return next();
  if (sessionTooOld(req.session)) {
    await new Promise((resolve) => req.session.destroy(resolve));
    return next();
  }
  if (!req.session.startedAt) req.session.startedAt = Date.now();

  const user = await findActiveUser(userId);
  if (!user) {
    await new Promise((resolve) => req.session.destroy(resolve));
    return next();
  }
  req.user = user;
  next();
}

async function findActiveUser(userId) {
  const [rows] = await pool.query(
    'SELECT user_id, name, email, role, status FROM users WHERE user_id = ?',
    [userId],
  );
  const user = rows[0];
  if (!user || user.status !== 'active') return null;
  return { id: user.user_id, name: user.name, email: user.email, role: user.role };
}

function requireLogin(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'Please log in to continue.'));
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please log in to continue.'));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, 'You do not have permission to do that.'));
    }
    next();
  };
}

function requirePage(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    if (roles.length && !roles.includes(req.user.role)) {
      return res.redirect(HOME_BY_ROLE[req.user.role]);
    }
    next();
  };
}

module.exports = {
  loadUser,
  findActiveUser,
  sessionTooOld,
  requireLogin,
  requireRole,
  requirePage,
  safeNext,
  HOME_BY_ROLE,
};
