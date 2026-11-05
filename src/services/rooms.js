const { pool } = require('../config/db');
const HttpError = require('../utils/httpError');
const { rankPlayers, rollTarget } = require('./gameRules');
const { makeJoinCode, normaliseCode, assertTurnCode, assertRolledCard, rollAvoiding } = require('./roomCodes');

const ROOM_COLUMNS =
  'session_id, join_code, label, teacher_id, set_id, status, end_reason, turn_no, turn_roll, last_roll, turn_code, ' +
  'turn_seconds, TIMESTAMPDIFF(SECOND, turn_started_at, NOW()) AS turn_elapsed, created_at, started_at, ended_at';

function turnTiming(room) {
  return {
    limitSeconds: room.turn_seconds ?? null,
    elapsedSeconds: room.turn_elapsed == null ? null : Math.max(0, Number(room.turn_elapsed)),
  };
}

async function findRoomByCode(code, conn = pool, { lock = false } = {}) {
  const [rows] = await conn.query(
    `SELECT ${ROOM_COLUMNS} FROM game_sessions WHERE join_code = ? ${lock ? 'FOR UPDATE' : ''}`,
    [code],
  );
  return rows[0] || null;
}

async function requireRoom(rawCode, conn = pool, options) {
  const code = normaliseCode(rawCode);
  const room = code && (await findRoomByCode(code, conn, options));
  if (!room) {
    throw new HttpError(404, 'No game room has that join code. Check the code with your teacher.', {
      code: 'No game room has this code.',
    });
  }
  return room;
}

async function findPlayer(sessionId, userId, conn = pool, { lock = false } = {}) {
  const [rows] = await conn.query(
    `SELECT session_player_id, session_id, user_id, token_colour, position, score
       FROM session_players WHERE session_id = ? AND user_id = ? ${lock ? 'FOR UPDATE' : ''}`,
    [sessionId, userId],
  );
  return rows[0] || null;
}

async function findOpenRoomForStudent(userId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT gs.session_id, gs.join_code, gs.label, gs.teacher_id, gs.set_id, gs.status, gs.turn_no, gs.turn_roll, gs.turn_code,
            gs.turn_seconds, TIMESTAMPDIFF(SECOND, gs.turn_started_at, NOW()) AS turn_elapsed,
            sp.session_player_id, sp.token_colour, sp.position, sp.score
       FROM session_players sp
       JOIN game_sessions gs ON gs.session_id = sp.session_id
      WHERE sp.user_id = ? AND gs.status IN ('waiting', 'active')
      ORDER BY gs.session_id DESC
      LIMIT 1`,
    [userId],
  );
  return rows[0] || null;
}

async function getRoomForViewer(rawCode, user) {
  const room = await requireRoom(rawCode);
  if (user.role === 'teacher' && room.teacher_id === user.id) return { room, player: null };
  if (user.role === 'student') {
    const player = await findPlayer(room.session_id, user.id);
    if (player) return { room, player };
  }
  throw new HttpError(403, 'You are not in this game room.');
}

async function endRoom(conn, sessionId, reason) {
  await conn.query(
    `UPDATE game_sessions SET status = 'ended', end_reason = ?, ended_at = NOW()
      WHERE session_id = ? AND status <> 'ended'`,
    [reason, sessionId],
  );
}

async function getTurnOrder(sessionId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT sp.session_player_id, u.name, sp.token_colour
       FROM session_players sp
       JOIN users u ON u.user_id = sp.user_id
      WHERE sp.session_id = ?
      ORDER BY sp.session_player_id`,
    [sessionId],
  );
  return rows;
}

function whoseTurn(order, turnNo) {
  return order.length ? order[turnNo % order.length] : null;
}

async function assertMyTurn(room, sessionPlayerId, conn = pool) {
  const current = whoseTurn(await getTurnOrder(room.session_id, conn), room.turn_no);
  if (current && current.session_player_id !== sessionPlayerId) {
    throw new HttpError(
      409,
      `It's ${current.name}'s turn (${current.token_colour}). Wait until it's your turn, then roll the dice.`,
    );
  }
}

async function rollDice(conn, room) {
  if (room.turn_roll && room.turn_code) return { roll: room.turn_roll, rolledNow: false };
  const roll = room.turn_roll || rollAvoiding(room.last_roll);
  await conn.query('UPDATE game_sessions SET turn_roll = ?, turn_code = ? WHERE session_id = ?', [
    roll,
    makeJoinCode(),
    room.session_id,
  ]);
  return { roll, rolledNow: !room.turn_roll };
}

async function nextTurn(conn, room) {
  await conn.query(
    `UPDATE game_sessions
        SET turn_no = turn_no + 1, last_roll = COALESCE(turn_roll, last_roll), turn_roll = NULL, turn_code = NULL,
            turn_started_at = NOW()
      WHERE session_id = ?`,
    [room.session_id],
  );
  return whoseTurn(await getTurnOrder(room.session_id, conn), room.turn_no + 1);
}

async function getMissingCards(setId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT bs.space_no
       FROM board_spaces bs
       LEFT JOIN questions q ON q.set_id = ? AND q.active_card_no = bs.space_no
      WHERE q.question_id IS NULL
      ORDER BY bs.space_no`,
    [setId],
  );
  return rows.map((r) => r.space_no);
}

async function getRoomSet(setId, conn = pool) {
  const [[row]] = await conn.query('SELECT name, level FROM question_sets WHERE set_id = ?', [setId]);
  return row ? { name: row.name, level: row.level } : null;
}

function roomSummary(room, questionSet = null) {
  return {
    code: room.join_code,
    label: room.label,
    questionSet,
    status: room.status,
    endReason: room.end_reason,
    turnSeconds: room.turn_seconds ?? null,
    startedAt: room.started_at,
    endedAt: room.ended_at,
  };
}

async function getScoreboard(sessionId) {
  const [[room]] = await pool.query(`SELECT ${ROOM_COLUMNS} FROM game_sessions WHERE session_id = ?`, [
    sessionId,
  ]);

  const [playerRows] = await pool.query(
    `SELECT sp.session_player_id, u.name, sp.token_colour, sp.position, sp.score
       FROM session_players sp
       JOIN users u ON u.user_id = sp.user_id
      WHERE sp.session_id = ?
      ORDER BY sp.session_player_id`,
    [sessionId],
  );
  const players = rankPlayers(
    playerRows.map((p, i) => ({
      playerId: p.session_player_id,
      name: p.name,
      colour: p.token_colour,
      position: p.position,
      score: p.score,
      turnOrder: i + 1,
    })),
  );
  const current = room.status === 'active' ? whoseTurn(playerRows, room.turn_no) : null;
  const turn = current
    ? {
        number: room.turn_no + 1,
        playerId: current.session_player_id,
        name: current.name,
        colour: current.token_colour,
        roll: room.turn_roll,
        from: current.position,
        to: room.turn_roll ? rollTarget(current.position, room.turn_roll) : null,
        ...turnTiming(room),
      }
    : null;

  const [moveRows] = await pool.query(
    `SELECT a.session_player_id, u.name, sp.token_colour, a.card_no, a.is_correct,
            a.points_awarded, a.position_after, bs.space_type
       FROM answers a
       JOIN session_players sp ON sp.session_player_id = a.session_player_id
       JOIN users u ON u.user_id = sp.user_id
       JOIN board_spaces bs ON bs.space_no = a.card_no
      WHERE sp.session_id = ?
      ORDER BY a.answer_id DESC
      LIMIT 1`,
    [sessionId],
  );
  const m = moveRows[0];
  const lastMove = m
    ? {
        playerId: m.session_player_id,
        name: m.name,
        colour: m.token_colour,
        cardNo: m.card_no,
        correct: Boolean(m.is_correct),
        points: m.points_awarded,
        positionAfter: m.position_after,
        spaceType: m.space_type,
      }
    : null;

  const winners =
    room.status === 'ended' && players.length && players[0].score > 0
      ? players.filter((p) => p.rank === 1).map((p) => p.playerId)
      : [];

  return { room: roomSummary(room, await getRoomSet(room.set_id)), players, turn, lastMove, winners };
}

async function getTeacherRooms(teacherId) {
  const [rows] = await pool.query(
    `SELECT gs.session_id, gs.join_code, gs.label, gs.status, gs.created_at, gs.started_at,
            qs.name AS set_name, qs.level AS set_level, u.name AS player_name, sp.token_colour
       FROM game_sessions gs
       JOIN question_sets qs ON qs.set_id = gs.set_id
       LEFT JOIN session_players sp ON sp.session_id = gs.session_id
       LEFT JOIN users u ON u.user_id = sp.user_id
      WHERE gs.teacher_id = ? AND gs.status IN ('waiting', 'active')
      ORDER BY gs.created_at, gs.session_id, sp.joined_at`,
    [teacherId],
  );

  const rooms = new Map();
  for (const r of rows) {
    if (!rooms.has(r.session_id)) {
      rooms.set(r.session_id, {
        code: r.join_code,
        label: r.label,
        questionSet: { name: r.set_name, level: r.set_level },
        status: r.status,
        players: [],
        createdAt: r.created_at,
        startedAt: r.started_at,
      });
    }
    if (r.player_name) rooms.get(r.session_id).players.push({ name: r.player_name, colour: r.token_colour });
  }
  return [...rooms.values()].map((room) => ({ ...room, playerCount: room.players.length }));
}

module.exports = {
  makeJoinCode,
  turnTiming,
  normaliseCode,
  findRoomByCode,
  requireRoom,
  findPlayer,
  findOpenRoomForStudent,
  getRoomForViewer,
  endRoom,
  getTurnOrder,
  whoseTurn,
  assertMyTurn,
  assertRolledCard,
  assertTurnCode,
  rollAvoiding,
  rollDice,
  nextTurn,
  getMissingCards,
  getRoomSet,
  getScoreboard,
  getTeacherRooms,
};
