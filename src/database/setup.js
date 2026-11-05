const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const config = require('../config/env');
const { rules, normaliseEmail } = require('../utils/validate');

const SQL_DIR = path.join(__dirname, '..', '..', 'database');

const TABLES = [
  'users',
  'account_tokens',
  'board_spaces',
  'question_sets',
  'questions',
  'game_sessions',
  'session_players',
  'answers',
  'sessions',
];

const has = {
  table: (table) => [
    'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  ],
  column: (table, column) => [
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, column],
  ],
  notNull: (table, column) => [
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND IS_NULLABLE = 'NO'`,
    [table, column],
  ],
  index: (table, index) => [
    'SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    [table, index],
  ],
  noIndex: (table, index) => [
    'SELECT COUNT(*) = 0 AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    [table, index],
  ],
  constraint: (table, name) => [
    'SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?',
    [table, name],
  ],
  enumValue: (table, column, value) => [
    'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND COLUMN_TYPE LIKE ?',
    [table, column, `%'${value}'%`],
  ],
  noNulls: (table, column) => [`SELECT COUNT(*) = 0 AS n FROM \`${table}\` WHERE \`${column}\` IS NULL`, []],
  builtInSet: () => ['SELECT COUNT(*) AS n FROM question_sets WHERE teacher_id IS NULL', []],
};

const DEFAULT_SET = '(SELECT MIN(set_id) FROM question_sets WHERE teacher_id IS NULL)';

const column = (table, name, sql) => ({ name: `${table}.${name}`, table, steps: [{ done: has.column(table, name), sql }] });

const MIGRATIONS = [
  column('game_sessions', 'turn_no', 'ALTER TABLE game_sessions ADD COLUMN turn_no SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER end_reason'),
  column(
    'game_sessions',
    'turn_roll',
    `ALTER TABLE game_sessions
       ADD COLUMN turn_roll TINYINT UNSIGNED NULL DEFAULT NULL AFTER turn_no,
       ADD CONSTRAINT chk_sessions_roll CHECK (turn_roll IS NULL OR turn_roll BETWEEN 1 AND 6)`,
  ),
  column(
    'game_sessions',
    'last_roll',
    `ALTER TABLE game_sessions
       ADD COLUMN last_roll TINYINT UNSIGNED NULL DEFAULT NULL AFTER turn_roll,
       ADD CONSTRAINT chk_sessions_last_roll CHECK (last_roll IS NULL OR last_roll BETWEEN 1 AND 6)`,
  ),
  column('game_sessions', 'turn_code', 'ALTER TABLE game_sessions ADD COLUMN turn_code CHAR(6) NULL DEFAULT NULL AFTER last_roll'),
  column('game_sessions', 'turn_seconds', 'ALTER TABLE game_sessions ADD COLUMN turn_seconds SMALLINT UNSIGNED NULL DEFAULT 120 AFTER turn_code'),
  column('game_sessions', 'turn_started_at', 'ALTER TABLE game_sessions ADD COLUMN turn_started_at DATETIME NULL DEFAULT NULL AFTER turn_seconds'),
  {
    name: 'question sets',
    table: 'questions',
    steps: [
      {
        done: has.table('question_sets'),
        sql: `CREATE TABLE question_sets (
                set_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
                name         VARCHAR(40) NOT NULL,
                level        ENUM('easy','medium','hard') NOT NULL DEFAULT 'medium',
                teacher_id   INT UNSIGNED NULL DEFAULT NULL,
                is_archived  BOOLEAN NOT NULL DEFAULT FALSE,
                created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (set_id),
                KEY idx_sets_teacher (teacher_id),
                CONSTRAINT fk_sets_teacher FOREIGN KEY (teacher_id) REFERENCES users (user_id) ON DELETE RESTRICT,
                CONSTRAINT chk_sets_name CHECK (CHAR_LENGTH(name) BETWEEN 1 AND 40)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,
      },
      { done: has.builtInSet(), sql: "INSERT INTO question_sets (name, level, teacher_id) VALUES ('Default', 'medium', NULL)" },
      { done: has.column('questions', 'set_id'), sql: 'ALTER TABLE questions ADD COLUMN set_id INT UNSIGNED NULL AFTER question_id' },
      { done: has.noNulls('questions', 'set_id'), sql: `UPDATE questions SET set_id = ${DEFAULT_SET} WHERE set_id IS NULL` },
      { done: has.notNull('questions', 'set_id'), sql: 'ALTER TABLE questions MODIFY set_id INT UNSIGNED NOT NULL' },
      { done: has.noIndex('questions', 'uk_questions_active_card'), sql: 'ALTER TABLE questions DROP INDEX uk_questions_active_card' },
      {
        done: has.index('questions', 'uk_questions_set_card'),
        sql: 'ALTER TABLE questions ADD UNIQUE KEY uk_questions_set_card (set_id, active_card_no)',
      },
      {
        done: has.constraint('questions', 'fk_questions_set'),
        sql: 'ALTER TABLE questions ADD CONSTRAINT fk_questions_set FOREIGN KEY (set_id) REFERENCES question_sets (set_id) ON DELETE RESTRICT',
      },
    ],
  },
  {
    name: 'the deleted account status',
    table: 'users',
    steps: [
      {
        done: has.enumValue('users', 'status', 'deleted'),
        sql: "ALTER TABLE users MODIFY status ENUM('pending','active','deactivated','deleted') NOT NULL DEFAULT 'active'",
      },
    ],
  },
  {
    name: 'game_sessions.set_id',
    table: 'game_sessions',
    steps: [
      { done: has.column('game_sessions', 'set_id'), sql: 'ALTER TABLE game_sessions ADD COLUMN set_id INT UNSIGNED NULL AFTER teacher_id' },
      { done: has.noNulls('game_sessions', 'set_id'), sql: `UPDATE game_sessions SET set_id = ${DEFAULT_SET} WHERE set_id IS NULL` },
      { done: has.notNull('game_sessions', 'set_id'), sql: 'ALTER TABLE game_sessions MODIFY set_id INT UNSIGNED NOT NULL' },
      { done: has.index('game_sessions', 'idx_sessions_set'), sql: 'ALTER TABLE game_sessions ADD KEY idx_sessions_set (set_id)' },
      {
        done: has.constraint('game_sessions', 'fk_sessions_set'),
        sql: 'ALTER TABLE game_sessions ADD CONSTRAINT fk_sessions_set FOREIGN KEY (set_id) REFERENCES question_sets (set_id) ON DELETE RESTRICT',
      },
    ],
  },
];

function accountsFromEnv() {
  const admin = {
    name: process.env.ADMIN_NAME || 'Admin',
    email: normaliseEmail(process.env.ADMIN_EMAIL || 'admin@codequest.test'),
    password: process.env.ADMIN_PASSWORD || '',
    role: 'admin',
  };
  const problem = rules.email(admin.email) || rules.password(admin.password, admin);
  if (problem) throw new Error(`ADMIN_EMAIL / ADMIN_PASSWORD in .env: ${problem}`);
  return [admin];
}

async function connectToServer() {
  const { database, ...server } = config.db;
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('DB_NAME in .env may only contain letters, numbers and _.');
  return mysql.createConnection({ ...server, multipleStatements: true, charset: 'utf8mb4' });
}

async function useDatabase(conn) {
  const { database } = config.db;
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  await conn.query(`USE \`${database}\``);
  const [tables] = await conn.query('SHOW TABLES');
  return tables.length;
}

const EXAMPLE_SETS_FILE = path.join(SQL_DIR, 'example-sets.sql');

async function addExampleSets(conn) {
  const [[{ loaded }]] = await conn.query(
    "SELECT EXISTS (SELECT 1 FROM question_sets WHERE teacher_id IS NULL AND name = 'If and else basics') AS loaded",
  );
  if (loaded) return false;
  await conn.query(fs.readFileSync(EXAMPLE_SETS_FILE, 'utf8'));
  return true;
}

async function check(conn, [sql, params]) {
  const [[row]] = await conn.query(sql, params);
  return Number(row.n) > 0;
}

async function migrateDatabase(conn) {
  const added = [];
  for (const m of MIGRATIONS) {
    if (!(await check(conn, has.table(m.table)))) continue;
    let ran = false;
    for (const step of m.steps) {
      if (await check(conn, step.done)) continue;
      await conn.query(step.sql);
      ran = true;
    }
    if (ran) added.push(m.name);
  }
  if (await addExampleSets(conn)) added.push('5 example question sets');
  return added;
}

async function buildDatabase(conn, accounts = accountsFromEnv()) {
  await conn.query(fs.readFileSync(path.join(SQL_DIR, 'schema.sql'), 'utf8'));

  for (const a of accounts) {
    const hash = await bcrypt.hash(a.password, config.bcryptRounds);
    await conn.query("INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, 'active')", [
      a.name,
      a.email,
      hash,
      a.role,
    ]);
  }

  await conn.query(fs.readFileSync(path.join(SQL_DIR, 'seed.sql'), 'utf8'));
  await addExampleSets(conn);
  const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM questions WHERE is_archived = 0');
  return { accounts, questions: n };
}

module.exports = { TABLES, accountsFromEnv, connectToServer, useDatabase, migrateDatabase, buildDatabase };
