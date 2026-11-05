const express = require('express');
const { pool, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { requireRole } = require('../middleware/auth');
const rules = require('../services/gameRules');
const rooms = require('../services/rooms');
const { getBoardSpaces } = require('./board');
const { parseCardNo } = require('./games');
const { pushRoom, pushActivity, pushDashboard } = require('../realtime/socket');

const questionsRouter = express.Router();
const answersRouter = express.Router();

async function requireActiveGame(userId) {
  const game = await rooms.findOpenRoomForStudent(userId);
  if (!game) {
    throw new HttpError(409, 'You are not in a game right now. Join a room with your teacher\'s join code first.');
  }
  if (game.status === 'waiting') {
    throw new HttpError(409, 'The game has not started yet. Wait for your teacher to press Start.');
  }
  return game;
}

questionsRouter.get('/:cardNo', requireRole('student'), async (req, res) => {
  const cardNo = parseCardNo(req.params.cardNo);
  if (!cardNo) throw new HttpError(422, 'Card numbers go from 1 to 30. Check your space number.');

  const game = await requireActiveGame(req.user.id);
  await rooms.assertMyTurn(game, game.session_player_id);
  rooms.assertRolledCard(game, game.position, cardNo);
  rooms.assertTurnCode(game, req.query.code);
  const spaces = await getBoardSpaces();
  const spaceType = spaces[cardNo - 1].type;
  const base = {
    cardNo,
    spaceType,
    position: game.position,
    room: { code: game.join_code, label: game.label },
    you: game.session_player_id,
    turn: { number: game.turn_no + 1, ...rooms.turnTiming(game) },
  };

  const [answered] = await pool.query(
    'SELECT 1 FROM answers WHERE session_player_id = ? AND card_no = ? LIMIT 1',
    [game.session_player_id, cardNo],
  );
  if (answered.length) return res.json({ ...base, state: 'answered' });

  const [rows] = await pool.query(
    `SELECT question_text, code_snippet, option_a, option_b, option_c, option_d
       FROM questions WHERE set_id = ? AND active_card_no = ?`,
    [game.set_id, cardNo],
  );
  const q = rows[0];
  if (!q) return res.json({ ...base, state: 'no-question' });

  const question = {
    text: q.question_text,
    code: q.code_snippet,
    options: { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d },
  };
  pushActivity(game.session_id, {
    type: 'scan',
    player: { name: req.user.name, colour: game.token_colour },
    cardNo,
    spaceType,
    question,
  });
  res.json({ ...base, state: 'question', question });
});

answersRouter.post('/', requireRole('student'), async (req, res) => {
  const cardNo = parseCardNo(req.body?.cardNo);
  const option = typeof req.body?.option === 'string' ? req.body.option.trim().toUpperCase() : '';
  if (!cardNo) throw new HttpError(422, 'Card numbers go from 1 to 30.');
  if (!['A', 'B', 'C', 'D'].includes(option)) throw new HttpError(422, 'Choose one answer: A, B, C or D.');

  const game = await requireActiveGame(req.user.id);

  const result = await withTransaction(async (conn) => {
    const [[room]] = await conn.query(
      'SELECT session_id, set_id, status, teacher_id, turn_no, turn_roll, turn_code FROM game_sessions WHERE session_id = ? FOR UPDATE',
      [game.session_id],
    );
    if (room.status !== 'active') throw new HttpError(409, 'This game has ended.');
    const player = await rooms.findPlayer(room.session_id, req.user.id, conn, { lock: true });
    await rooms.assertMyTurn(room, player.session_player_id, conn);
    rooms.assertRolledCard(room, player.position, cardNo);
    rooms.assertTurnCode(room, req.body?.code);

    const [answered] = await conn.query(
      'SELECT 1 FROM answers WHERE session_player_id = ? AND card_no = ? LIMIT 1',
      [player.session_player_id, cardNo],
    );
    if (answered.length) throw new HttpError(409, `You have already answered card ${cardNo} in this game.`);

    const [[question]] = await conn.query(
      `SELECT question_id, question_text, code_snippet, correct_option, explanation,
              option_a, option_b, option_c, option_d
         FROM questions WHERE set_id = ? AND active_card_no = ?`,
      [room.set_id, cardNo],
    );
    if (!question) throw new HttpError(409, `Card ${cardNo} has no question. Stay on this space.`);
    const [[space]] = await conn.query('SELECT space_type FROM board_spaces WHERE space_no = ?', [cardNo]);

    const correct = option === question.correct_option;
    const outcome = rules.scoreAnswer(space.space_type, cardNo, correct);

    await conn.query(
      `INSERT INTO answers
         (session_player_id, question_id, card_no, selected_option, is_correct,
          points_awarded, position_before, position_after)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        player.session_player_id,
        question.question_id,
        cardNo,
        option,
        correct,
        outcome.points,
        player.position,
        outcome.newPosition,
      ],
    );
    await conn.query('UPDATE session_players SET position = ?, score = score + ? WHERE session_player_id = ?', [
      outcome.newPosition,
      outcome.points,
      player.session_player_id,
    ]);

    const gameOver = outcome.newPosition === rules.FINISH;
    if (gameOver) await rooms.endRoom(conn, room.session_id, 'finish');
    const next = gameOver ? null : await rooms.nextTurn(conn, room);

    const options = { A: question.option_a, B: question.option_b, C: question.option_c, D: question.option_d };
    return {
      room,
      next,
      question: { text: question.question_text, code: question.code_snippet, options },
      response: {
        correct,
        correctOption: question.correct_option,
        correctText: options[question.correct_option],
        explanation: question.explanation,
        points: outcome.points,
        score: player.score + outcome.points,
        spaceType: space.space_type,
        move: { from: cardNo, to: outcome.newPosition, spaces: outcome.spaces, message: outcome.message },
        gameOver,
      },
    };
  });

  const r = result.response;
  const sessionId = result.room.session_id;
  pushActivity(sessionId, {
    type: 'answer',
    player: { name: req.user.name, colour: game.token_colour },
    cardNo,
    spaceType: r.spaceType,
    question: result.question,
    option,
    correct: r.correct,
    correctOption: r.correctOption,
    points: r.points,
    move: r.move,
    gameOver: r.gameOver,
  });
  const nextText = result.next ? ` Next: ${result.next.name}'s turn.` : '';
  pushRoom(
    sessionId,
    `${req.user.name} answered card ${cardNo} ${r.correct ? 'correctly' : 'incorrectly'} and is now on space ${r.move.to}.${nextText}`,
  );
  if (r.gameOver) pushDashboard(result.room.teacher_id);
  res.json({ ...r, room: { code: game.join_code, label: game.label } });
});

module.exports = { questionsRouter, answersRouter };
