const config = require('../config/env');
const { pool } = require('../config/db');
const { TABLES } = require('./setup');
const { FINISH } = require('../services/gameRules');

const RESET_HINT = 'Run  npm run db:setup -- --reset  to rebuild it (a backup is saved first).';

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

async function checkDatabase() {
  const { database } = config.db;
  const [tables] = await pool.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [
    database,
  ]);
  const names = new Set(tables.map((t) => t.name));
  const missing = TABLES.filter((t) => !names.has(t));
  if (missing.length) {
    return [{ label: 'MySQL', text: `"${database}" is missing tables: ${missing.join(', ')}. ${RESET_HINT}`, problem: true }];
  }

  const [roleRows] = await pool.query("SELECT role, COUNT(*) AS n FROM users WHERE status = 'active' GROUP BY role");
  const active = Object.fromEntries(roleRows.map((r) => [r.role, r.n]));
  const [[{ spaces }]] = await pool.query('SELECT COUNT(*) AS spaces FROM board_spaces');
  const [[{ questions, sets }]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM questions q JOIN question_sets s ON s.set_id = q.set_id
              WHERE s.teacher_id IS NULL AND s.is_archived = 0 AND q.active_card_no IS NOT NULL) AS questions,
            (SELECT COUNT(*) FROM question_sets WHERE is_archived = 0) AS sets`,
  );

  const admins = active.admin || 0;
  const teachers = active.teacher || 0;
  const students = active.student || 0;
  const lines = [
    { label: 'MySQL', text: `connected to "${database}" (${names.size} tables)` },
    {
      label: 'Accounts',
      text: `${plural(admins, 'admin')}, ${plural(teachers, 'teacher')}, ${plural(students, 'student')} (active)`,
    },
  ];
  if (!admins) lines.push({ label: 'Accounts', text: 'No active admin: nobody can manage accounts.', problem: true });
  if (!teachers) lines.push({ label: 'Accounts', text: 'No active teacher yet: create one on the User accounts page.', problem: true });

  if (spaces !== FINISH) {
    lines.push({ label: 'Board', text: `${spaces} of ${FINISH} board spaces. ${RESET_HINT}`, problem: true });
  }
  lines.push({
    label: 'Questions',
    text:
      questions >= FINISH
        ? `Default set complete (${FINISH} of ${FINISH} cards); ${plural(sets, 'question set')} in all`
        : `the Default set has only ${questions} of ${FINISH} questions. ${RESET_HINT}`,
    problem: questions < FINISH,
  });
  return lines;
}

module.exports = { checkDatabase };
