const { pool } = require('../config/db');

async function getTeacherGames(teacherId) {
  const [rows] = await pool.query(
    `SELECT gs.session_id, gs.join_code, gs.label, gs.end_reason, gs.started_at, gs.ended_at,
            qs.name AS set_name, qs.level AS set_level, sp.session_player_id, u.name, sp.token_colour, sp.score,
            RANK() OVER (PARTITION BY gs.session_id ORDER BY sp.score DESC) AS place,
            COUNT(a.answer_id) AS answered, COALESCE(SUM(a.is_correct), 0) AS correct
       FROM game_sessions gs
       JOIN question_sets qs ON qs.set_id = gs.set_id
       JOIN session_players sp ON sp.session_id = gs.session_id
       JOIN users u ON u.user_id = sp.user_id
       LEFT JOIN answers a ON a.session_player_id = sp.session_player_id
      WHERE gs.teacher_id = ? AND gs.status = 'ended' AND gs.started_at IS NOT NULL
      GROUP BY sp.session_player_id
      ORDER BY gs.started_at DESC, gs.session_id DESC, place, sp.session_player_id`,
    [teacherId],
  );

  const games = new Map();
  for (const r of rows) {
    if (!games.has(r.session_id)) {
      games.set(r.session_id, {
        code: r.join_code,
        label: r.label,
        questionSet: { name: r.set_name, level: r.set_level },
        endReason: r.end_reason,
        startedAt: r.started_at,
        endedAt: r.ended_at,
        players: [],
      });
    }
    const place = Number(r.place);
    games.get(r.session_id).players.push({
      name: r.name,
      colour: r.token_colour,
      score: r.score,
      place,
      winner: place === 1 && r.score > 0,
      answered: Number(r.answered),
      correct: Number(r.correct),
    });
  }
  return [...games.values()];
}

async function getStudentHistory(userId) {
  const [rows] = await pool.query(
    `WITH ranked AS (
       SELECT sp.session_player_id, sp.user_id, sp.session_id, sp.score,
              RANK() OVER (PARTITION BY sp.session_id ORDER BY sp.score DESC) AS place,
              COUNT(*) OVER (PARTITION BY sp.session_id) AS players
         FROM session_players sp
     )
     SELECT gs.join_code, gs.label, gs.status, gs.end_reason, gs.started_at, gs.ended_at,
            qs.name AS set_name, qs.level AS set_level, r.score, r.place, r.players,
            COUNT(a.answer_id) AS answered, COALESCE(SUM(a.is_correct), 0) AS correct
       FROM ranked r
       JOIN game_sessions gs ON gs.session_id = r.session_id
       JOIN question_sets qs ON qs.set_id = gs.set_id
       LEFT JOIN answers a ON a.session_player_id = r.session_player_id
      WHERE r.user_id = ? AND gs.started_at IS NOT NULL
      GROUP BY r.session_player_id
      ORDER BY gs.started_at DESC, gs.session_id DESC`,
    [userId],
  );
  return rows.map((r) => ({
    code: r.join_code,
    label: r.label,
    questionSet: { name: r.set_name, level: r.set_level },
    status: r.status,
    endReason: r.end_reason,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    score: r.score,
    place: Number(r.place),
    players: Number(r.players),
    answered: Number(r.answered),
    correct: Number(r.correct),
  }));
}

async function getAnswerReview(sessionId, sessionPlayerId = null) {
  const [players] = await pool.query(
    `SELECT sp.session_player_id, u.name, sp.token_colour
       FROM session_players sp
       JOIN users u ON u.user_id = sp.user_id
      WHERE sp.session_id = ? AND (? IS NULL OR sp.session_player_id = ?)
      ORDER BY sp.session_player_id`,
    [sessionId, sessionPlayerId, sessionPlayerId],
  );
  const [rows] = await pool.query(
    `SELECT a.session_player_id, a.card_no, a.selected_option, a.is_correct, a.points_awarded,
            a.position_before, a.position_after, a.answered_at, bs.space_type,
            q.question_text, q.code_snippet, q.option_a, q.option_b, q.option_c, q.option_d,
            q.correct_option, q.explanation
       FROM answers a
       JOIN session_players sp ON sp.session_player_id = a.session_player_id
       JOIN questions q ON q.question_id = a.question_id
       JOIN board_spaces bs ON bs.space_no = a.card_no
      WHERE sp.session_id = ? AND (? IS NULL OR sp.session_player_id = ?)
      ORDER BY a.answer_id`,
    [sessionId, sessionPlayerId, sessionPlayerId],
  );

  const byPlayer = new Map(
    players.map((p) => [p.session_player_id, { player: { id: p.session_player_id, name: p.name, colour: p.token_colour }, answers: [] }]),
  );
  for (const r of rows) {
    byPlayer.get(r.session_player_id)?.answers.push({
      cardNo: r.card_no,
      spaceType: r.space_type,
      question: {
        text: r.question_text,
        code: r.code_snippet,
        options: { A: r.option_a, B: r.option_b, C: r.option_c, D: r.option_d },
      },
      chosen: r.selected_option,
      correctOption: r.correct_option,
      correct: Boolean(r.is_correct),
      points: r.points_awarded,
      explanation: r.explanation,
      from: r.position_before,
      to: r.position_after,
      answeredAt: r.answered_at,
    });
  }
  return [...byPlayer.values()];
}

module.exports = { getTeacherGames, getStudentHistory, getAnswerReview };
