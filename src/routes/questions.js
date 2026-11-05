const express = require('express');
const { pool, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { str, assertValid } = require('../utils/validate');
const { requireRole } = require('../middleware/auth');
const { parseCardNo } = require('./games');
const sets = require('../services/questionSets');

const router = express.Router({ mergeParams: true });
const LETTERS = ['A', 'B', 'C', 'D'];

function readQuestion(body = {}) {
  const cardNo = parseCardNo(body.cardNo);
  const text = str(body.text);
  const code = typeof body.code === 'string' ? body.code.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '') : '';
  const options = Object.fromEntries(LETTERS.map((l) => [l, str(body.options?.[l])]));
  const correct = typeof body.correct === 'string' ? body.correct.trim().toUpperCase() : '';
  const explanation = str(body.explanation);

  const checks = {
    cardNo: cardNo ? null : 'Choose a card number from 1 to 30.',
    text: !text ? 'Enter the question.' : text.length > 500 ? 'The question must be 500 characters or fewer.' : null,
    code: code.length > 2000 ? 'The code must be 2,000 characters or fewer.' : null,
    correct: LETTERS.includes(correct) ? null : 'Choose which option is correct.',
    explanation: !explanation
      ? 'Explain the answer: students see this after answering.'
      : explanation.length > 500
        ? 'The explanation must be 500 characters or fewer.'
        : null,
  };
  const seen = new Map();
  for (const l of LETTERS) {
    const v = options[l];
    let msg = null;
    if (!v) msg = `Enter option ${l}.`;
    else if (v.length > 200) msg = `Option ${l} must be 200 characters or fewer.`;
    else if (seen.has(v)) msg = `Option ${l} is the same as option ${seen.get(v)}. All four options must be different.`;
    if (v && !seen.has(v)) seen.set(v, l);
    checks[`option${l}`] = msg;
  }
  assertValid(checks);
  return { cardNo, text, code: code || null, options, correct, explanation };
}

const CARD_TAKEN = (cardNo) =>
  new HttpError(409, 'Please fix the highlighted fields.', {
    cardNo: `Card ${cardNo} already has a question. Edit that one, or choose another card.`,
  });

async function activeQuestion(conn, setId, cardNo, lock = false) {
  const [rows] = await conn.query(
    `SELECT q.question_id, q.card_no,
            (SELECT COUNT(*) FROM answers a WHERE a.question_id = q.question_id) AS answer_count
       FROM questions q WHERE q.set_id = ? AND q.active_card_no = ? ${lock ? 'FOR UPDATE' : ''}`,
    [setId, cardNo],
  );
  return rows[0] || null;
}

async function insertQuestion(conn, setId, q, userId) {
  const [result] = await conn.query(
    `INSERT INTO questions
       (set_id, card_no, question_text, code_snippet, option_a, option_b, option_c, option_d,
        correct_option, explanation, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [setId, q.cardNo, q.text, q.code, q.options.A, q.options.B, q.options.C, q.options.D, q.correct, q.explanation, userId],
  );
  return result.insertId;
}

const editableSet = (req, conn) => sets.requireSet(req.params.setId, req.user, conn, { lock: true, edit: true });

router.get('/', requireRole('teacher'), async (req, res) => {
  const set = await sets.requireSet(req.params.setId, req.user);
  const [rows] = await pool.query(
    `SELECT q.question_id, q.card_no, q.question_text, q.code_snippet,
            q.option_a, q.option_b, q.option_c, q.option_d, q.correct_option, q.explanation,
            q.is_archived, q.updated_at, u.name AS author,
            COUNT(a.answer_id) AS answer_count, COALESCE(SUM(a.is_correct), 0) AS correct_count
       FROM questions q
       JOIN users u ON u.user_id = q.created_by
       LEFT JOIN answers a ON a.question_id = q.question_id
      WHERE q.set_id = ?
      GROUP BY q.question_id
      ORDER BY q.card_no, q.is_archived, q.updated_at DESC`,
    [set.id],
  );
  res.json({
    set,
    questions: rows.map((r) => ({
      id: r.question_id,
      cardNo: r.card_no,
      text: r.question_text,
      code: r.code_snippet,
      options: { A: r.option_a, B: r.option_b, C: r.option_c, D: r.option_d },
      correct: r.correct_option,
      explanation: r.explanation,
      archived: Boolean(r.is_archived),
      author: r.author,
      updatedAt: r.updated_at,
      answers: Number(r.answer_count),
      correctAnswers: Number(r.correct_count),
    })),
  });
});

router.post('/', requireRole('teacher'), async (req, res) => {
  const q = readQuestion(req.body);
  const id = await withTransaction(async (conn) => {
    const set = await editableSet(req, conn);
    if (await activeQuestion(conn, set.id, q.cardNo, true)) throw CARD_TAKEN(q.cardNo);
    return insertQuestion(conn, set.id, q, req.user.id);
  }).catch((err) => {
    throw err.code === 'ER_DUP_ENTRY' ? CARD_TAKEN(q.cardNo) : err;
  });
  res.status(201).json({ id, message: `Question added to card ${q.cardNo}.` });
});

router.put('/:cardNo', requireRole('teacher'), async (req, res) => {
  const fromCard = parseCardNo(req.params.cardNo);
  if (!fromCard) throw new HttpError(404, 'Card numbers go from 1 to 30.');
  const q = readQuestion(req.body);

  const result = await withTransaction(async (conn) => {
    const set = await editableSet(req, conn);
    const current = await activeQuestion(conn, set.id, fromCard, true);
    if (!current) throw new HttpError(404, `Card ${fromCard} has no question to edit. It may have been deleted.`);
    if (q.cardNo !== fromCard && (await activeQuestion(conn, set.id, q.cardNo, true))) throw CARD_TAKEN(q.cardNo);

    if (current.answer_count > 0) {
      await conn.query('UPDATE questions SET is_archived = TRUE WHERE question_id = ?', [current.question_id]);
      const id = await insertQuestion(conn, set.id, q, req.user.id);
      return { id, versioned: true };
    }
    await conn.query(
      `UPDATE questions SET card_no = ?, question_text = ?, code_snippet = ?, option_a = ?, option_b = ?,
              option_c = ?, option_d = ?, correct_option = ?, explanation = ?
        WHERE question_id = ?`,
      [q.cardNo, q.text, q.code, q.options.A, q.options.B, q.options.C, q.options.D, q.correct, q.explanation, current.question_id],
    );
    return { id: current.question_id, versioned: false };
  });

  const moved = q.cardNo !== fromCard ? ` and moved to card ${q.cardNo}` : '';
  res.json({
    ...result,
    message: result.versioned
      ? `Saved${moved}. Students had answered the old version, so it was archived to keep their scores accurate.`
      : `Saved${moved}.`,
  });
});

router.delete('/:cardNo', requireRole('teacher'), async (req, res) => {
  const cardNo = parseCardNo(req.params.cardNo);
  if (!cardNo) throw new HttpError(404, 'Card numbers go from 1 to 30.');

  const archived = await withTransaction(async (conn) => {
    const set = await editableSet(req, conn);
    const current = await activeQuestion(conn, set.id, cardNo, true);
    if (!current) throw new HttpError(404, `Card ${cardNo} has no question.`);
    if (current.answer_count > 0) {
      await conn.query('UPDATE questions SET is_archived = TRUE WHERE question_id = ?', [current.question_id]);
      return true;
    }
    await conn.query('DELETE FROM questions WHERE question_id = ?', [current.question_id]);
    return false;
  });
  res.json({
    archived,
    message: archived
      ? `Card ${cardNo}'s question was archived because students have answered it. Card ${cardNo} now has no question.`
      : `Card ${cardNo}'s question was deleted. Card ${cardNo} now has no question.`,
  });
});

module.exports = router;
