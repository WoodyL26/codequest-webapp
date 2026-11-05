const crypto = require('crypto');
const config = require('../config/env');
const { sendAccountLink } = require('./mailer');

const LIFETIME_HOURS = 24;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function linkFor(token) {
  return `${config.publicUrl}/set-password?token=${token}`;
}

async function createToken(conn, userId, purpose, { keepOld = false } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  if (!keepOld) {
    await conn.query('DELETE FROM account_tokens WHERE user_id = ? AND purpose = ? AND used_at IS NULL', [
      userId,
      purpose,
    ]);
  }
  await conn.query(
    `INSERT INTO account_tokens (user_id, token_hash, purpose, expires_at)
     VALUES (?, ?, ?, NOW() + INTERVAL ${LIFETIME_HOURS} HOUR)`,
    [userId, hashToken(token), purpose],
  );
  return token;
}

async function findValidToken(conn, token, { lock = false } = {}) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [rows] = await conn.query(
    `SELECT t.token_id, t.purpose, u.user_id, u.name, u.email, u.role, u.status
       FROM account_tokens t
       JOIN users u ON u.user_id = t.user_id
      WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > NOW()
      ${lock ? 'FOR UPDATE' : ''}`,
    [hashToken(token)],
  );
  return rows[0] || null;
}

function explainMailError(err) {
  if (/not set up/.test(err.message)) return 'Email is not set up on this server yet (SMTP settings in .env).';
  if (err.code === 'EAUTH') return 'The mail server rejected the login (check SMTP_USER and SMTP_PASS in .env).';
  if (['ECONNREFUSED', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNECTION', 'ENOTFOUND'].includes(err.code)) {
    return 'The mail server could not be reached (check SMTP_HOST and SMTP_PORT in .env, and the internet connection).';
  }
  if (err.responseCode >= 500) return `The mail server refused the email (${err.response || err.responseCode}).`;
  return 'The email could not be sent.';
}

async function deliverLink(purpose, user, token, template = purpose) {
  const link = linkFor(token);
  try {
    await sendAccountLink(template, user, link);
    return { emailSent: true };
  } catch (err) {
    console.warn(`Could not email ${purpose} link to ${user.email}: ${err.message}`);
    return {
      emailSent: false,
      emailError: `${explainMailError(err)} Copy the link below and give it to ${user.name} another way.`,
      link,
    };
  }
}

module.exports = { createToken, findValidToken, deliverLink, linkFor, LIFETIME_HOURS };
