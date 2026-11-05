const express = require('express');
const { pool, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { str, normaliseEmail, rules, assertValid } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const { createToken, deliverLink, linkFor } = require('../services/accountTokens');
const { endUserSessions } = require('../services/userSessions');

const router = express.Router();
router.use(requireRole('admin'));

const HAS_RECORDS_SQL = `(
  EXISTS (SELECT 1 FROM session_players sp WHERE sp.user_id = u.user_id) OR
  EXISTS (SELECT 1 FROM game_sessions gs WHERE gs.teacher_id = u.user_id) OR
  EXISTS (SELECT 1 FROM questions q WHERE q.created_by = u.user_id) OR
  EXISTS (SELECT 1 FROM question_sets qs WHERE qs.teacher_id = u.user_id)
)`;

function toUser(r) {
  return {
    id: r.user_id,
    name: r.name,
    email: r.email,
    role: r.role,
    status: r.status,
    createdAt: r.created_at,
    hasRecords: Boolean(r.has_records),
    inviteExpiresAt: r.invite_expires_at || null,
  };
}

async function loadUserRow(conn, id, { lock = false } = {}) {
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId < 1) return null;
  const [rows] = await conn.query(
    `SELECT u.user_id, u.name, u.email, u.role, u.status, u.created_at, ${HAS_RECORDS_SQL} AS has_records,
            (SELECT MAX(t.expires_at) FROM account_tokens t
              WHERE t.user_id = u.user_id AND t.purpose = 'invite' AND t.used_at IS NULL) AS invite_expires_at
       FROM users u WHERE u.user_id = ? AND u.status <> 'deleted' ${lock ? 'FOR UPDATE' : ''}`,
    [userId],
  );
  return rows[0] || null;
}

async function requireUser(conn, id, options) {
  const row = await loadUserRow(conn, id, options);
  if (!row) throw new HttpError(404, 'That account does not exist. It may have been deleted.');
  return row;
}

async function assertEmailFree(conn, email, exceptUserId = 0) {
  const [rows] = await conn.query('SELECT user_id FROM users WHERE email = ? AND user_id <> ?', [email, exceptUserId]);
  if (rows.length) {
    throw new HttpError(409, 'Please fix the highlighted fields.', { email: 'This email is already used by another account.' });
  }
}

router.get('/', async (req, res) => {
  const role = ['student', 'teacher', 'admin'].includes(req.query.role) ? req.query.role : null;
  const [rows] = await pool.query(
    `SELECT u.user_id, u.name, u.email, u.role, u.status, u.created_at, ${HAS_RECORDS_SQL} AS has_records,
            (SELECT MAX(t.expires_at) FROM account_tokens t
              WHERE t.user_id = u.user_id AND t.purpose = 'invite' AND t.used_at IS NULL) AS invite_expires_at
       FROM users u
      WHERE u.status <> 'deleted' ${role ? 'AND u.role = ?' : ''}
      ORDER BY FIELD(u.status, 'pending', 'active', 'deactivated'), FIELD(u.role, 'admin', 'teacher', 'student'), u.name`,
    role ? [role] : [],
  );
  res.json({ users: rows.map(toUser), you: req.user.id });
});

function handOverLink(purpose, user, token, delivery) {
  if (delivery === 'copy') return { emailSent: false, copied: true, link: linkFor(token) };
  const template = purpose === 'invite' && user.role === 'student' ? 'inviteStudent' : purpose;
  return deliverLink(purpose, user, token, template);
}

router.post('/', async (req, res) => {
  const name = str(req.body?.name);
  const email = normaliseEmail(req.body?.email);
  const { role, delivery } = req.body ?? {};
  assertValid({
    name: rules.name(name),
    email: rules.email(req.body?.email),
    role: ['student', 'teacher'].includes(role) ? null : 'Choose student or teacher.',
    delivery: ['email', 'copy'].includes(delivery) ? null : 'Choose how they get the link.',
  });

  const { userId, token } = await withTransaction(async (conn) => {
    await assertEmailFree(conn, email);
    const [result] = await conn.query(
      "INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, NULL, ?, 'pending')",
      [name, email, role],
    );
    return { userId: result.insertId, token: await createToken(conn, result.insertId, 'invite') };
  }).catch((err) => {
    if (err.code === 'ER_DUP_ENTRY') {
      throw new HttpError(409, 'Please fix the highlighted fields.', { email: 'This email is already used by another account.' });
    }
    throw err;
  });

  const handedOver = await handOverLink('invite', { name, email, role }, token, delivery);
  const user = toUser(await loadUserRow(pool, userId));
  res.status(201).json({
    user,
    ...handedOver,
    message: handedOver.copied
      ? `Give this link to ${name}. It works once and expires in 24 hours.`
      : handedOver.emailSent
        ? `Invitation sent to ${email}. The link works once and expires in 24 hours.`
        : null,
  });
});

router.post('/:id/send-link', async (req, res) => {
  const delivery = req.body?.delivery === 'copy' ? 'copy' : 'email';
  const { user, token, purpose } = await withTransaction(async (conn) => {
    const user = await requireUser(conn, req.params.id, { lock: true });
    if (user.status === 'deactivated') {
      throw new HttpError(409, `${user.name}'s account is deactivated. Activate it before sending a link.`);
    }
    if (delivery === 'copy' && user.status !== 'pending') {
      throw new HttpError(409, `Only a new invitation can be copied. ${user.name} already has a password, so send a reset link by email.`);
    }
    const purpose = user.status === 'pending' ? 'invite' : 'reset';
    return { user, purpose, token: await createToken(conn, user.user_id, purpose) };
  });

  const handedOver = await handOverLink(purpose, user, token, delivery);
  const what = purpose === 'invite' ? 'A new invitation' : 'A password reset link';
  res.json({
    purpose,
    ...handedOver,
    message: handedOver.copied
      ? `Give this link to ${user.name}. It works once and expires in 24 hours. Older links for this account no longer work.`
      : handedOver.emailSent
        ? `${what} was sent to ${user.email}. Older links for this account no longer work.`
        : null,
  });
});

router.put('/:id', async (req, res) => {
  const name = str(req.body?.name);
  const email = normaliseEmail(req.body?.email);
  const status = req.body?.status;
  assertValid({
    name: rules.name(name),
    email: rules.email(req.body?.email),
    status: ['active', 'deactivated'].includes(status) ? null : 'Choose active or deactivated.',
  });

  const message = await withTransaction(async (conn) => {
    const user = await requireUser(conn, req.params.id, { lock: true });
    const isSelf = user.user_id === req.user.id;
    if (isSelf && status === 'deactivated') throw new HttpError(409, 'You cannot deactivate your own account.');
    await assertEmailFree(conn, email, user.user_id);

    const [[{ has_password: hasPassword }]] = await conn.query(
      'SELECT password_hash IS NOT NULL AS has_password FROM users WHERE user_id = ?',
      [user.user_id],
    );
    let newStatus = status;
    if (status === 'active' && !hasPassword) newStatus = 'pending';
    if (user.status === 'pending' && status === 'active') newStatus = 'pending';

    await conn.query('UPDATE users SET name = ?, email = ?, status = ? WHERE user_id = ?', [
      name,
      email,
      newStatus,
      user.user_id,
    ]);
    const emailChanged = email !== user.email;
    if (newStatus === 'deactivated' && user.status !== 'deactivated') await endUserSessions(conn, user.user_id);
    if (emailChanged || (newStatus === 'deactivated' && user.status !== 'deactivated')) {
      await conn.query('DELETE FROM account_tokens WHERE user_id = ? AND used_at IS NULL', [user.user_id]);
    }

    if (newStatus === 'deactivated' && user.status !== 'deactivated') return `${name} has been deactivated and logged out.`;
    if (emailChanged && newStatus === 'pending') {
      return `${name}'s email was changed, so the old invitation link no longer works. Send a new invitation.`;
    }
    if (user.status === 'deactivated' && newStatus === 'active') return `${name} can log in again.`;
    if (user.status === 'deactivated' && newStatus === 'pending') {
      return `${name} is pending again. Send a new invitation so they can set a password.`;
    }
    return `Changes to ${name} saved.`;
  });

  res.json({ user: toUser(await loadUserRow(pool, req.params.id)), message });
});

router.delete('/:id', async (req, res) => {
  const result = await withTransaction(async (conn) => {
    const user = await requireUser(conn, req.params.id, { lock: true });
    if (user.user_id === req.user.id) throw new HttpError(409, 'You cannot delete your own account.');
    const [open] = await conn.query(
      `SELECT gs.label FROM game_sessions gs
        WHERE gs.status IN ('waiting', 'active')
          AND (gs.teacher_id = ? OR EXISTS (
            SELECT 1 FROM session_players sp WHERE sp.session_id = gs.session_id AND sp.user_id = ?))`,
      [user.user_id, user.user_id],
    );
    if (open.length) {
      const labels = open.map((r) => r.label).join(', ');
      throw new HttpError(409, `${user.name} is in an open game room (${labels}). Delete the account after it ends or is closed.`);
    }
    await endUserSessions(conn, user.user_id);
    await conn.query('DELETE FROM account_tokens WHERE user_id = ?', [user.user_id]);
    if (!user.has_records) {
      await conn.query('DELETE FROM users WHERE user_id = ?', [user.user_id]);
      return { name: user.name, recordsKept: false };
    }
    await conn.query('UPDATE question_sets SET is_archived = TRUE WHERE teacher_id = ?', [user.user_id]);
    await conn.query(
      "UPDATE users SET name = ?, email = ?, password_hash = NULL, status = 'deleted' WHERE user_id = ?",
      [`${user.name.slice(0, 90)} (deleted)`, `deleted-${user.user_id}@deleted.invalid`, user.user_id],
    );
    return { name: user.name, recordsKept: true };
  });
  res.json({
    recordsKept: result.recordsKept,
    message: result.recordsKept
      ? `${result.name}'s account was deleted. Their game records were kept.`
      : `${result.name}'s account was deleted.`,
  });
});

module.exports = router;
