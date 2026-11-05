const mysql = require('mysql2/promise');
const config = require('./env');

const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  timezone: 'Z',
  charset: 'utf8mb4',
});

pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

async function withTransaction(work) {
  const conn = await pool.getConnection();
  let result;
  try {
    await conn.beginTransaction();
    result = await work(conn);
    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch (rollbackErr) {
      console.error('Rollback failed; closing the connection:', rollbackErr.message);
      conn.destroy();
      throw err;
    }
    conn.release();
    throw err;
  }
  conn.release();
  return result;
}

module.exports = { pool, withTransaction };
