const { pool } = require('../config/db');
const HttpError = require('../utils/httpError');
const { FINISH } = require('./gameRules');

const LEVELS = ['easy', 'medium', 'hard'];

const SET_SQL = `
  SELECT s.set_id, s.name, s.level, s.teacher_id, s.created_at, s.updated_at,
         (SELECT COUNT(*) FROM questions q
           WHERE q.set_id = s.set_id AND q.active_card_no IS NOT NULL) AS question_count,
         (SELECT GROUP_CONCAT(gs.label ORDER BY gs.label SEPARATOR '\n') FROM game_sessions gs
           WHERE gs.set_id = s.set_id AND gs.status IN ('waiting', 'active')) AS open_rooms
    FROM question_sets s`;

function toSet(r, user) {
  const builtIn = r.teacher_id === null;
  return {
    id: r.set_id,
    name: r.name,
    level: r.level,
    builtIn,
    editable: !builtIn && r.teacher_id === user.id,
    questionCount: Number(r.question_count),
    complete: Number(r.question_count) === FINISH,
    openRooms: r.open_rooms ? r.open_rooms.split('\n') : [],
    updatedAt: r.updated_at,
  };
}

async function listSets(user) {
  const [rows] = await pool.query(
    `${SET_SQL}
      WHERE s.is_archived = 0 AND (s.teacher_id IS NULL OR s.teacher_id = ?)
      ORDER BY s.teacher_id IS NOT NULL, IF(s.teacher_id IS NULL, s.set_id, 0),
               FIELD(s.level, 'easy', 'medium', 'hard'), s.name, s.set_id`,
    [user.id],
  );
  return rows.map((r) => toSet(r, user));
}

async function requireSet(rawId, user, conn = pool, { lock = false, edit = false } = {}) {
  const notFound = () => new HttpError(404, 'That question set does not exist. It may have been deleted.');
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) throw notFound();
  if (lock) await conn.query('SELECT set_id FROM question_sets WHERE set_id = ? FOR UPDATE', [id]);
  const [[row]] = await conn.query(`${SET_SQL} WHERE s.set_id = ? AND s.is_archived = 0`, [id]);
  if (!row || (row.teacher_id !== null && row.teacher_id !== user.id)) throw notFound();
  const set = toSet(row, user);
  if (edit && set.builtIn) {
    throw new HttpError(403, `The ${set.name} set is built in, so it can't be changed. Copy it to make a set you can edit.`);
  }
  if (edit && set.openRooms.length) {
    const rooms = set.openRooms.join(', ');
    throw new HttpError(
      409,
      `${rooms} ${set.openRooms.length > 1 ? 'are' : 'is'} using this set. Change it after ${set.openRooms.length > 1 ? 'those games end' : 'that game ends'}, or close the room.`,
    );
  }
  return set;
}

async function defaultSetId(conn = pool) {
  const [[row]] = await conn.query(
    'SELECT MIN(set_id) AS id FROM question_sets WHERE teacher_id IS NULL AND is_archived = 0',
  );
  return row.id;
}

module.exports = { LEVELS, listSets, requireSet, defaultSetId };
