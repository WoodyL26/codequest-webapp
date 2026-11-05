const express = require('express');
const bcrypt = require('bcrypt');
const { pool, withTransaction } = require('../config/db');
const config = require('../config/env');
const HttpError = require('../utils/httpError');
const { str, normaliseEmail, rules, assertValid } = require('../utils/validate');
const { requireLogin, safeNext, HOME_BY_ROLE } = require('../middleware/auth');
const {
  loginLimiter,
  loginIpLimiter,
  registerLimiter,
  tokenLimiter,
  forgotEmailLimiter,
  forgotIpLimiter,
} = require('../middleware/rateLimits');
const { createToken, deliverLink, findValidToken } = require('../services/accountTokens');
const { endUserSessions } = require('../services/userSessions');

const router = express.Router();

const DUMMY_HASH = bcrypt.hashSync(`dummy-${Date.now()}`, config.bcryptRounds);

function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = user.user_id;
      req.session.startedAt = Date.now();
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

function publicUser(row) {
  return { id: row.user_id, name: row.name, email: row.email, role: row.role };
}

router.post('/register', registerLimiter, async (req, res) => {
  const { name, email, password, confirmPassword } = req.body ?? {};

  assertValid({
    name: rules.name(name),
    email: rules.email(email),
    password: rules.password(password, { name, email }),
    confirmPassword: password !== confirmPassword ? 'Passwords do not match.' : null,
  });

  const cleanEmail = normaliseEmail(email);
  const emailTaken = () =>
    new HttpError(409, 'Please fix the highlighted fields.', {
      email: 'An account with this email already exists. Log in instead.',
    });
  const [existing] = await pool.query('SELECT user_id FROM users WHERE email = ?', [cleanEmail]);
  if (existing.length > 0) throw emailTaken();

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const [result] = await pool
    .query(
      `INSERT INTO users (name, email, password_hash, role, status)
       VALUES (?, ?, ?, 'student', 'active')`,
      [str(name), cleanEmail, passwordHash],
    )
    .catch((err) => {
      throw err.code === 'ER_DUP_ENTRY' ? emailTaken() : err;
    });

  const user = { user_id: result.insertId, name: str(name), email: cleanEmail, role: 'student' };
  await startSession(req, user);
  res.status(201).json({
    user: publicUser(user),
    redirect: safeNext(req.body.next) || HOME_BY_ROLE.student,
  });
});

router.post('/login', loginIpLimiter, loginLimiter, async (req, res) => {
  const { email, password } = req.body ?? {};
  assertValid({
    email: normaliseEmail(email) ? null : 'Enter your email address.',
    password: typeof password === 'string' && password ? null : 'Enter your password.',
  });

  const [rows] = await pool.query(
    'SELECT user_id, name, email, role, status, password_hash FROM users WHERE email = ?',
    [normaliseEmail(email)],
  );
  const user = rows[0];

  const passwordOk = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !user.password_hash || !passwordOk) {
    throw new HttpError(
      401,
      'Email or password is incorrect. Invited by an admin? Set your password with your invitation link first.',
    );
  }
  if (user.status === 'deactivated') {
    throw new HttpError(403, 'This account has been deactivated. Ask your teacher or the admin for help.');
  }
  if (user.status !== 'active') {
    throw new HttpError(403, 'This account is not active yet. Open your invitation link first.');
  }

  await startSession(req, user);
  res.json({
    user: publicUser(user),
    redirect: safeNext(req.body.next) || HOME_BY_ROLE[user.role],
  });
});

router.post('/logout', requireLogin, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('cq.sid');
    res.json({ message: 'You have logged out.' });
  });
});

const FORGOT_EMAILS_PER_HOUR = 3;

const LINK_INVALID =
  'This link has expired or has already been used. Ask for a new one with "Forgot your password?" on the log-in page.';

router.post('/forgot-password', forgotIpLimiter, forgotEmailLimiter, async (req, res) => {
  assertValid({ email: rules.email(req.body?.email) });
  const email = normaliseEmail(req.body?.email);

  const [[user]] = await pool.query('SELECT user_id, name, email, status, password_hash FROM users WHERE email = ?', [
    email,
  ]);
  if (user && user.status === 'active' && user.password_hash) {
    const token = await withTransaction(async (conn) => {
      await conn.query('SELECT user_id FROM users WHERE user_id = ? FOR UPDATE', [user.user_id]);
      const [[{ recent }]] = await conn.query(
        `SELECT COUNT(*) AS recent FROM account_tokens
          WHERE user_id = ? AND purpose = 'reset' AND created_at > NOW() - INTERVAL 1 HOUR`,
        [user.user_id],
      );
      return recent >= FORGOT_EMAILS_PER_HOUR ? null : createToken(conn, user.user_id, 'reset', { keepOld: true });
    });
    if (token) deliverLink('reset', user, token, 'forgot');
  }
  res.json({
    message: `If an account uses ${email}, we have emailed it a link to choose a new password. The link works once and expires in 24 hours. Check your spam folder too.`,
  });
});

router.get('/tokens/:token', tokenLimiter, async (req, res) => {
  const found = await findValidToken(pool, req.params.token);
  if (!found || found.status === 'deactivated') throw new HttpError(410, LINK_INVALID);
  res.json({ purpose: found.purpose, name: found.name, email: found.email });
});

router.post('/set-password', tokenLimiter, async (req, res) => {
  const { token, password, confirmPassword } = req.body ?? {};
  const owner = await findValidToken(pool, token);
  if (!owner || owner.status === 'deactivated') throw new HttpError(410, LINK_INVALID);
  assertValid({
    password: rules.password(password, owner),
    confirmPassword: password !== confirmPassword ? 'Passwords do not match.' : null,
  });
  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);

  const user = await withTransaction(async (conn) => {
    const found = await findValidToken(conn, token, { lock: true });
    if (!found || found.status === 'deactivated') throw new HttpError(410, LINK_INVALID);
    if (found.purpose === 'invite' && found.status !== 'pending') throw new HttpError(410, LINK_INVALID);

    await conn.query("UPDATE users SET password_hash = ?, status = 'active' WHERE user_id = ?", [
      passwordHash,
      found.user_id,
    ]);
    await conn.query('UPDATE account_tokens SET used_at = NOW() WHERE token_id = ?', [found.token_id]);
    await conn.query('DELETE FROM account_tokens WHERE user_id = ? AND used_at IS NULL', [found.user_id]);
    await endUserSessions(conn, found.user_id);
    return found;
  });

  res.json({
    message:
      user.purpose === 'invite'
        ? 'Your account is ready. Log in with your email and new password.'
        : 'Your password has been changed. Log in with your new password.',
    email: user.email,
  });
});

router.get('/me', requireLogin, (req, res) => {
  res.json({ user: req.user, home: HOME_BY_ROLE[req.user.role] });
});

module.exports = router;
