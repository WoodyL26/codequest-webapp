const express = require('express');
const { withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { str, assertValid } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const sets = require('../services/questionSets');

const router = express.Router();
router.use(requireRole('teacher'));

const LEVEL_TEXT = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

function readSet(body = {}) {
  const name = str(body.name).replace(/\s+/g, ' ');
  const level = typeof body.level === 'string' ? body.level.trim().toLowerCase() : '';
  assertValid({
    name: !name ? 'Enter a name, like Loops practice.' : name.length > 40 ? 'The name must be 40 characters or fewer.' : null,
    level: sets.LEVELS.includes(level) ? null : 'Choose a level: easy, medium or hard.',
  });
  return { name, level };
}

async function assertNameFree(conn, user, name, exceptId = null) {
  const [same] = await conn.query(
    `SELECT 1 FROM question_sets
      WHERE is_archived = 0 AND name = ? AND (teacher_id IS NULL OR teacher_id = ?) AND set_id <> ? LIMIT 1`,
    [name, user.id, exceptId ?? 0],
  );
  if (same.length) {
    throw new HttpError(409, 'Please fix the highlighted fields.', { name: `You already have a set called ${name}.` });
  }
}

router.get('/', async (req, res) => {
  res.json({ sets: await sets.listSets(req.user) });
});

router.post('/', async (req, res) => {
  const { name, level } = readSet(req.body);
  const copyFrom = req.body?.copyFrom ?? null;

  const id = await withTransaction(async (conn) => {
    const source = copyFrom === null ? null : await sets.requireSet(copyFrom, req.user, conn);
    await assertNameFree(conn, req.user, name);
    const [result] = await conn.query('INSERT INTO question_sets (name, level, teacher_id) VALUES (?, ?, ?)', [
      name,
      level,
      req.user.id,
    ]);
    if (source) {
      await conn.query(
        `INSERT INTO questions
           (set_id, card_no, question_text, code_snippet, option_a, option_b, option_c, option_d,
            correct_option, explanation, created_by)
         SELECT ?, card_no, question_text, code_snippet, option_a, option_b, option_c, option_d,
                correct_option, explanation, ?
           FROM questions WHERE set_id = ? AND is_archived = 0`,
        [result.insertId, req.user.id, source.id],
      );
    }
    return result.insertId;
  });

  const set = await sets.requireSet(id, req.user);
  res.status(201).json({
    set,
    message: copyFrom === null
      ? `${name} (${LEVEL_TEXT[level]}) was created. Add a question to each of the 30 cards to play it.`
      : `${name} (${LEVEL_TEXT[level]}) was created with a copy of all ${set.questionCount} questions. Edit any card to make it your own.`,
  });
});

router.put('/:id', async (req, res) => {
  const { name, level } = readSet(req.body);
  await withTransaction(async (conn) => {
    const set = await sets.requireSet(req.params.id, req.user, conn, { lock: true });
    if (!set.editable) {
      throw new HttpError(403, `The ${set.name} set is built in, so it can't be changed. Copy it to make a set you can edit.`);
    }
    await assertNameFree(conn, req.user, name, set.id);
    await conn.query('UPDATE question_sets SET name = ?, level = ? WHERE set_id = ?', [name, level, set.id]);
  });
  res.json({ set: await sets.requireSet(req.params.id, req.user), message: `Saved: ${name} (${LEVEL_TEXT[level]}).` });
});

router.delete('/:id', async (req, res) => {
  const result = await withTransaction(async (conn) => {
    const set = await sets.requireSet(req.params.id, req.user, conn, { lock: true, edit: true });
    const [[{ games }]] = await conn.query('SELECT COUNT(*) AS games FROM game_sessions WHERE set_id = ?', [set.id]);
    if (games) {
      await conn.query('UPDATE question_sets SET is_archived = TRUE WHERE set_id = ?', [set.id]);
    } else {
      await conn.query('DELETE FROM questions WHERE set_id = ?', [set.id]);
      await conn.query('DELETE FROM question_sets WHERE set_id = ?', [set.id]);
    }
    return { set, archived: games > 0 };
  });
  res.json({
    archived: result.archived,
    message: result.archived
      ? `${result.set.name} was removed. Past games that used it still show its questions in Game history.`
      : `${result.set.name} was deleted.`,
  });
});

module.exports = router;
