const express = require('express');
const bcrypt = require('bcrypt');
const { pool, withTransaction } = require('../config/db');
const config = require('../config/env');
const HttpError = require('../utils/httpError');
const { str, normaliseEmail, rules, assertValid } = require('../utils/validate');
const { requireLogin, requireRole } = require('../middleware/auth');
const { passwordLimiter } = require('../middleware/rateLimits');
const { endUserSessions } = require('../services/userSessions');
const rooms = require('../services/rooms');
const { getStudentHistory, getAnswerReview } = require('../services/scores');

const router = express.Router();

const EMAIL_TAKEN = () =>
  new HttpError(409, 'Please fix the highlighted fields.', { email: 'This email is already used by another account.' });

router.put('/me', requireLogin, passwordLimiter, async (req, res) => {
  const name = str(req.body?.name);
  const email = normaliseEmail(req.body?.email);
  const { currentPassword } = req.body ?? {};
  const emailChanged = email !== req.user.email;
  const hasPassword = typeof currentPassword === 'string' && currentPassword !== '';
  assertValid({
    name: rules.name(name),
    email: rules.email(req.body?.email),
    currentPassword: emailChanged && !hasPassword ? 'Enter your current password to change your email.' : null,
  });

  if (emailChanged) {
    const [[row]] = await pool.query('SELECT password_hash FROM users WHERE user_id = ?', [req.user.id]);
    if (!row?.password_hash || !(await bcrypt.compare(currentPassword, row.password_hash))) {
      res.locals.wrongPassword = true;
      throw new HttpError(422, 'Please fix the highlighted fields.', { currentPassword: 'Your current password is incorrect.' });
    }
  }

  const [taken] = await pool.query('SELECT 1 FROM users WHERE email = ? AND user_id <> ?', [email, req.user.id]);
  if (taken.length) throw EMAIL_TAKEN();
  await withTransaction(async (conn) => {
    await conn.query('UPDATE users SET name = ?, email = ? WHERE user_id = ?', [name, email, req.user.id]);
    if (emailChanged) {
      await conn.query('DELETE FROM account_tokens WHERE user_id = ? AND used_at IS NULL', [req.user.id]);
      await endUserSessions(conn, req.user.id, req.sessionID);
    }
  }).catch((err) => {
    throw err.code === 'ER_DUP_ENTRY' ? EMAIL_TAKEN() : err;
  });
  res.json({
    user: { ...req.user, name, email },
    message: emailChanged ? 'Your details have been saved. Any other devices have been logged out.' : 'Your details have been saved.',
  });
});

router.put('/me/password', requireLogin, passwordLimiter, async (req, res) => {
  const { currentPassword, password, confirmPassword } = req.body ?? {};
  assertValid({
    currentPassword: typeof currentPassword === 'string' && currentPassword ? null : 'Enter your current password.',
    password:
      rules.password(password, req.user) ||
      (password === currentPassword ? 'Choose a new password that is different from your current one.' : null),
    confirmPassword: password !== confirmPassword ? 'Passwords do not match.' : null,
  });

  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE user_id = ?', [req.user.id]);
  if (!row?.password_hash || !(await bcrypt.compare(currentPassword, row.password_hash))) {
    res.locals.wrongPassword = true;
    throw new HttpError(422, 'Please fix the highlighted fields.', { currentPassword: 'Your current password is incorrect.' });
  }

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  await withTransaction(async (conn) => {
    await conn.query('UPDATE users SET password_hash = ? WHERE user_id = ?', [passwordHash, req.user.id]);
    await endUserSessions(conn, req.user.id, req.sessionID);
    await conn.query('DELETE FROM account_tokens WHERE user_id = ? AND used_at IS NULL', [req.user.id]);
  });
  res.json({ message: 'Your password has been changed. Any other devices have been logged out.' });
});

router.get('/me/game', requireRole('student'), async (req, res) => {
  const game = await rooms.findOpenRoomForStudent(req.user.id);
  res.json({
    game: game
      ? {
          code: game.join_code,
          label: game.label,
          status: game.status,
          colour: game.token_colour,
          position: game.position,
          score: game.score,
        }
      : null,
  });
});

router.get('/me/history', requireRole('student'), async (req, res) => {
  const games = await getStudentHistory(req.user.id);
  const finished = games.filter((g) => g.status === 'ended');
  const answered = games.reduce((n, g) => n + g.answered, 0);
  res.json({
    summary: {
      games: games.length,
      wins: finished.filter((g) => g.place === 1 && g.score > 0).length,
      totalPoints: games.reduce((n, g) => n + g.score, 0),
      bestScore: games.reduce((n, g) => Math.max(n, g.score), 0),
      answered,
      correct: games.reduce((n, g) => n + g.correct, 0),
    },
    games,
  });
});

router.get('/me/games/:code/answers', requireRole('student'), async (req, res) => {
  const room = await rooms.requireRoom(req.params.code);
  const player = await rooms.findPlayer(room.session_id, req.user.id);
  if (!player) throw new HttpError(404, 'You did not play in this game room.');
  const [mine] = await getAnswerReview(room.session_id, player.session_player_id);
  res.json({ room: { code: room.join_code, label: room.label }, answers: mine.answers });
});

module.exports = router;
