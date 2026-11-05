const express = require('express');
const QRCode = require('qrcode');
const config = require('../config/env');
const { pool, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { str, assertValid } = require('../utils/validate');
const { requireLogin, requireRole } = require('../middleware/auth');
const rules = require('../services/gameRules');
const rooms = require('../services/rooms');
const { parseCardNo } = require('../services/roomCodes');
const questionSets = require('../services/questionSets');
const { getTeacherGames, getAnswerReview } = require('../services/scores');
const { getBoardSpaces } = require('./board');
const { pushRoom, pushActivity, pushDashboard } = require('../realtime/socket');

const router = express.Router();

function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const TURN_LIMITS = [60, 120, 180, 300, null];
const DEFAULT_TURN_LIMIT = 120;

function assertTeacherOwns(room, user) {
  if (room.teacher_id !== user.id) throw new HttpError(403, 'This game room belongs to another teacher.');
}

router.get('/', requireRole('teacher'), async (req, res) => {
  res.json({ rooms: await rooms.getTeacherRooms(req.user.id) });
});

router.get('/history', requireRole('teacher'), async (req, res) => {
  res.json({ games: await getTeacherGames(req.user.id) });
});

router.post('/', requireRole('teacher'), async (req, res) => {
  const label = str(req.body?.label).replace(/\s+/g, ' ');
  const rawLimit = req.body?.turnSeconds;
  const turnSeconds =
    rawLimit === undefined ? DEFAULT_TURN_LIMIT : rawLimit === null || rawLimit === 'none' ? null : Number(rawLimit);
  assertValid({
    label: !label ? 'Enter a label, like Board 1.' : label.length > 30 ? 'Label must be 30 characters or fewer.' : null,
    turnSeconds: TURN_LIMITS.includes(turnSeconds) ? null : 'Choose a time per turn from the list.',
  });

  const [same] = await pool.query(
    `SELECT 1 FROM game_sessions
      WHERE teacher_id = ? AND label = ? AND status IN ('waiting', 'active') LIMIT 1`,
    [req.user.id, label],
  );
  if (same.length) {
    throw new HttpError(409, 'Please fix the highlighted fields.', {
      label: `You already have an open room called ${label}.`,
    });
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = rooms.makeJoinCode();
    try {
      const set = await withTransaction(async (conn) => {
        const set = await questionSets.requireSet(req.body?.setId ?? (await questionSets.defaultSetId(conn)), req.user, conn, {
          lock: true,
        });
        if (!set.complete) {
          throw new HttpError(409, 'Please fix the highlighted fields.', {
            setId: `${set.name} has ${set.questionCount} of ${rules.FINISH} questions. Add the rest on the Questions page, or choose another set.`,
          });
        }
        await conn.query(
          'INSERT INTO game_sessions (join_code, label, teacher_id, set_id, turn_seconds) VALUES (?, ?, ?, ?, ?)',
          [code, label, req.user.id, set.id, turnSeconds],
        );
        return set;
      });
      pushDashboard(req.user.id);
      return res.status(201).json({
        room: { code, label, status: 'waiting', playerCount: 0, turnSeconds, questionSet: { name: set.name, level: set.level } },
      });
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
    }
  }
  throw new HttpError(503, 'Could not create a join code. Please try again.');
});

router.post('/:code/join', requireRole('student'), async (req, res) => {
  const result = await withTransaction(async (conn) => {
    await conn.query('SELECT user_id FROM users WHERE user_id = ? FOR UPDATE', [req.user.id]);
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });

    const current = await rooms.findOpenRoomForStudent(req.user.id, conn);
    if (current && current.session_id === room.session_id) {
      return { room, colour: current.token_colour, rejoined: true };
    }
    if (current) {
      throw new HttpError(
        409,
        `You are already in ${current.label} (${current.join_code}). Leave that room before joining another.`,
      );
    }
    if (room.status === 'active') {
      throw new HttpError(409, 'This game has already started. Ask your teacher for a new join code.');
    }
    if (room.status === 'ended') {
      throw new HttpError(409, 'This game room has closed. Ask your teacher for a new join code.');
    }

    const [players] = await conn.query('SELECT token_colour FROM session_players WHERE session_id = ?', [
      room.session_id,
    ]);
    if (players.length >= rules.MAX_PLAYERS) {
      throw new HttpError(409, `This room is full (${rules.MAX_PLAYERS} players). Ask your teacher which board to join.`);
    }
    const colour = rules.nextFreeColour(players.map((p) => p.token_colour));
    await conn.query('INSERT INTO session_players (session_id, user_id, token_colour) VALUES (?, ?, ?)', [
      room.session_id,
      req.user.id,
      colour,
    ]);
    return { room, colour, rejoined: false };
  });

  if (!result.rejoined) {
    pushRoom(result.room.session_id, `${req.user.name} joined with the ${result.colour} token.`);
    pushDashboard(result.room.teacher_id);
  }
  res.status(result.rejoined ? 200 : 201).json({
    room: { code: result.room.join_code, label: result.room.label, status: result.room.status },
    colour: result.colour,
  });
});

router.delete('/:code/players/me', requireRole('student'), async (req, res) => {
  const room = await withTransaction(async (conn) => {
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });
    const player = await rooms.findPlayer(room.session_id, req.user.id, conn, { lock: true });
    if (!player) throw new HttpError(404, 'You are not in this room.');
    if (room.status !== 'waiting') {
      throw new HttpError(409, 'The game has started, so you cannot leave this room now.');
    }
    await conn.query('DELETE FROM session_players WHERE session_player_id = ?', [player.session_player_id]);
    return room;
  });
  pushRoom(room.session_id, `${req.user.name} left the room.`);
  pushDashboard(room.teacher_id);
  res.json({ message: `You left ${room.label}.` });
});

router.put('/:code/start', requireRole('teacher'), async (req, res) => {
  const room = await withTransaction(async (conn) => {
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });
    assertTeacherOwns(room, req.user);
    if (room.status === 'active') throw new HttpError(409, `${room.label} has already started.`);
    if (room.status === 'ended') throw new HttpError(409, `${room.label} has ended.`);

    const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM session_players WHERE session_id = ?', [
      room.session_id,
    ]);
    if (n < rules.MIN_PLAYERS) {
      throw new HttpError(
        409,
        `${room.label} needs at least ${rules.MIN_PLAYERS} player${rules.MIN_PLAYERS === 1 ? '' : 's'} to start (${n} joined).`,
      );
    }
    await conn.query("UPDATE game_sessions SET status = 'active', started_at = NOW(), turn_started_at = NOW() WHERE session_id = ?", [
      room.session_id,
    ]);
    const missingCards = await rooms.getMissingCards(room.set_id, conn);
    const [first] = await rooms.getTurnOrder(room.session_id, conn);
    return { ...room, missingCards, first };
  });

  const { missingCards, first } = room;
  const startText = `The game has started. ${first.name} (${first.token_colour}) rolls the dice first.`;
  pushActivity(room.session_id, { type: 'start', text: startText });
  pushRoom(room.session_id, startText);
  pushDashboard(req.user.id);
  res.json({
    room: { code: room.join_code, label: room.label, status: 'active' },
    missingCards,
    warning: missingCards.length
      ? `Card${missingCards.length > 1 ? 's' : ''} ${missingCards.join(', ')} ${missingCards.length > 1 ? 'have' : 'has'} no active question. Players who land there stay on that space.`
      : null,
  });
});

router.put('/:code/end', requireRole('teacher'), async (req, res) => {
  const room = await withTransaction(async (conn) => {
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });
    assertTeacherOwns(room, req.user);
    if (room.status === 'ended') throw new HttpError(409, `${room.label} has already ended.`);
    await rooms.endRoom(conn, room.session_id, 'teacher');
    return room;
  });
  const cancelled = room.status === 'waiting';
  const endText = cancelled ? 'The teacher closed this room.' : 'The teacher ended the game.';
  if (!cancelled) pushActivity(room.session_id, { type: 'end', text: endText });
  pushRoom(room.session_id, endText);
  pushDashboard(req.user.id);
  res.json({ message: cancelled ? `${room.label} was closed.` : `${room.label} has ended.`, cancelled });
});

router.post('/:code/roll', requireRole('student'), async (req, res) => {
  const outcome = await withTransaction(async (conn) => {
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });
    const player = await rooms.findPlayer(room.session_id, req.user.id, conn, { lock: true });
    if (!player) throw new HttpError(403, 'You are not in this game room.');
    if (room.status !== 'active') throw new HttpError(409, 'This game is not being played right now.');
    await rooms.assertMyTurn(room, player.session_player_id, conn);
    const { roll, rolledNow } = await rooms.rollDice(conn, room);
    return { room, player, roll, rolledNow, to: rules.rollTarget(player.position, roll) };
  });

  const { room, player, roll, rolledNow, to } = outcome;
  const where = (n) => (n === 0 ? 'Start' : `space ${n}`);
  if (rolledNow) {
    const text = `${req.user.name} rolled a ${roll}: ${where(player.position)} → space ${to}.`;
    pushActivity(room.session_id, {
      type: 'roll',
      player: { name: req.user.name, colour: player.token_colour },
      roll,
      from: player.position,
      to,
      text,
    });
    pushRoom(room.session_id, text);
  }
  res.json({
    roll,
    from: player.position,
    to,
    message: `You rolled a ${roll}! Move your token from ${where(player.position)} to space ${to}, then scan the QR code for card ${to} on your teacher's screen.`,
  });
});

router.put('/:code/skip', requireRole('teacher'), async (req, res) => {
  const outcome = await withTransaction(async (conn) => {
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });
    assertTeacherOwns(room, req.user);
    if (room.status !== 'active') throw new HttpError(409, `${room.label} is not being played right now.`);
    const skipped = rooms.whoseTurn(await rooms.getTurnOrder(room.session_id, conn), room.turn_no);
    const next = await rooms.nextTurn(conn, room);
    return { room, skipped, next };
  });

  const { limitSeconds, elapsedSeconds } = rooms.turnTiming(outcome.room);
  const overtimeSeconds = limitSeconds && elapsedSeconds != null ? Math.max(0, elapsedSeconds - limitSeconds) : 0;
  const why = overtimeSeconds > 0 ? ` (overtime: ${clock(overtimeSeconds)} over the ${clock(limitSeconds)} limit)` : '';
  const text = `${req.user.name} skipped ${outcome.skipped.name}'s turn${why}. Next: ${outcome.next.name}'s turn.`;
  pushActivity(outcome.room.session_id, {
    type: 'skip',
    player: { name: outcome.skipped.name, colour: outcome.skipped.token_colour },
    text,
  });
  pushRoom(outcome.room.session_id, text, {
    skipped: {
      playerId: outcome.skipped.session_player_id,
      by: req.user.name,
      limitSeconds,
      elapsedSeconds,
      overtimeSeconds,
    },
  });
  res.json({ message: text });
});

router.get('/:code/turn-qr', requireRole('teacher'), async (req, res) => {
  const room = await rooms.requireRoom(req.params.code);
  assertTeacherOwns(room, req.user);
  const { turn } = await rooms.getScoreboard(room.session_id);
  if (room.status !== 'active' || !turn?.roll || !room.turn_code) {
    throw new HttpError(409, 'Nobody has rolled the dice yet this turn.');
  }
  const link = `${config.publicUrl}/play?card=${turn.to}&code=${room.turn_code}`;
  const svg = await QRCode.toString(link, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
  const spaces = await getBoardSpaces();
  res.set('Cache-Control', 'no-store');
  res.json({
    turnNumber: turn.number,
    player: { name: turn.name, colour: turn.colour },
    roll: turn.roll,
    from: turn.from,
    cardNo: turn.to,
    spaceType: spaces[turn.to - 1].type,
    code: room.turn_code,
    qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
    publicUrl: config.publicUrl,
    isLocal: /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(config.publicUrl),
  });
});

router.get('/:code/answers', requireRole('teacher'), async (req, res) => {
  const room = await rooms.requireRoom(req.params.code);
  assertTeacherOwns(room, req.user);
  res.json({ room: { code: room.join_code, label: room.label }, players: await getAnswerReview(room.session_id) });
});

router.get('/:code/scores', requireLogin, async (req, res) => {
  const { room, player } = await rooms.getRoomForViewer(req.params.code, req.user);
  res.json({
    ...(await rooms.getScoreboard(room.session_id)),
    you: player ? player.session_player_id : null,
    ...(player ? {} : { publicUrl: config.publicUrl }),
  });
});

router.put('/:code/position', requireRole('student'), async (req, res) => {
  const cardNo = parseCardNo(req.body?.cardNo);
  if (!cardNo) throw new HttpError(422, 'Card number must be from 1 to 30.');

  const outcome = await withTransaction(async (conn) => {
    const room = await rooms.requireRoom(req.params.code, conn, { lock: true });
    const player = await rooms.findPlayer(room.session_id, req.user.id, conn, { lock: true });
    if (!player) throw new HttpError(403, 'You are not in this game room.');
    if (room.status !== 'active') throw new HttpError(409, 'This game is not being played right now.');
    await rooms.assertMyTurn(room, player.session_player_id, conn);
    rooms.assertRolledCard(room, player.position, cardNo);
    rooms.assertTurnCode(room, req.body?.code);

    const [[answered]] = await conn.query(
      'SELECT COUNT(*) AS n FROM answers WHERE session_player_id = ? AND card_no = ?',
      [player.session_player_id, cardNo],
    );
    const [[hasQuestion]] = await conn.query(
      'SELECT COUNT(*) AS n FROM questions WHERE set_id = ? AND active_card_no = ?',
      [room.set_id, cardNo],
    );
    if (!answered.n && hasQuestion.n) {
      throw new HttpError(409, `Card ${cardNo} has a question for you. Scan it to answer.`);
    }

    await conn.query('UPDATE session_players SET position = ? WHERE session_player_id = ?', [
      cardNo,
      player.session_player_id,
    ]);
    const gameOver = cardNo === rules.FINISH;
    if (gameOver) await rooms.endRoom(conn, room.session_id, 'finish');
    const next = gameOver ? null : await rooms.nextTurn(conn, room);
    return { room, player, gameOver, next, reason: answered.n ? 'answered' : 'no-question' };
  });

  pushActivity(outcome.room.session_id, {
    type: 'stay',
    player: { name: req.user.name, colour: outcome.player.token_colour },
    cardNo,
    reason: outcome.reason,
  });
  const nextText = outcome.next ? ` Next: ${outcome.next.name}'s turn.` : '';
  pushRoom(outcome.room.session_id, `${req.user.name} moved to space ${cardNo} (no question).${nextText}`);
  if (outcome.gameOver) pushDashboard(outcome.room.teacher_id);
  res.json({ position: cardNo, gameOver: outcome.gameOver, message: `Stay on space ${cardNo}. Your turn ends.` });
});

module.exports = { router, parseCardNo };
