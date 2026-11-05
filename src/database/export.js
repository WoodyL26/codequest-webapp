const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config/env');
const { TABLES } = require('./setup');

const STRUCTURE_ONLY = new Set(['sessions', 'account_tokens']);
const ROWS_PER_INSERT = 100;
const BACKUP_DIR = path.join(__dirname, '..', '..', 'database', 'backups');

async function exportDatabase(outFile) {
  const { database } = config.db;
  const conn = await mysql.createConnection({ ...config.db, dateStrings: true, charset: 'utf8mb4' });
  try {
    await conn.query("SET time_zone = '+00:00'");

    const [existing] = await conn.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [
      database,
    ]);
    const names = new Set(existing.map((t) => t.name));
    const tables = TABLES.filter((t) => names.has(t));

    const out = [
      'SET NAMES utf8mb4;',
      "SET time_zone = '+00:00';",
      'SET FOREIGN_KEY_CHECKS = 0;',
      '',
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`,
      `USE \`${database}\`;`,
      '',
    ];

    let totalRows = 0;
    for (const table of tables) {
      const [[create]] = await conn.query(`SHOW CREATE TABLE \`${table}\``);
      out.push(`DROP TABLE IF EXISTS \`${table}\`;`, `${create['Create Table']};`, '');
      if (STRUCTURE_ONLY.has(table)) continue;

      const [cols] = await conn.query(
        `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COALESCE(GENERATION_EXPRESSION, '') = ''
          ORDER BY ORDINAL_POSITION`,
        [database, table],
      );
      const columns = cols.map((c) => c.name);
      const [rows] = await conn.query(`SELECT ${columns.map((n) => `\`${n}\``).join(', ')} FROM \`${table}\` ORDER BY 1`);
      totalRows += rows.length;
      if (!rows.length) continue;

      const columnList = columns.map((n) => `\`${n}\``).join(', ');
      for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
        const values = rows
          .slice(i, i + ROWS_PER_INSERT)
          .map((row) => `  (${columns.map((n) => conn.escape(row[n])).join(', ')})`)
          .join(',\n');
        out.push(`INSERT INTO \`${table}\` (${columnList}) VALUES\n${values};`);
      }
      out.push('');
    }

    out.push('SET FOREIGN_KEY_CHECKS = 1;', '');
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, out.join('\n'));
    return { tables: tables.length, rows: totalRows };
  } finally {
    await conn.end();
  }
}

async function backupDatabase() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  const file = path.join(BACKUP_DIR, `${config.db.database}-${stamp}.sql`);
  await exportDatabase(file);
  return file;
}

module.exports = { exportDatabase, backupDatabase };
