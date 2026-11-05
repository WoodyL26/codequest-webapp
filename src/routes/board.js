const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();
let cachedSpaces = null;

async function getBoardSpaces() {
  if (!cachedSpaces) {
    const [rows] = await pool.query('SELECT space_no, space_type FROM board_spaces ORDER BY space_no');
    const spaces = rows.map((r) => ({ spaceNo: r.space_no, type: r.space_type }));
    if (!spaces.length) return spaces;
    cachedSpaces = spaces;
  }
  return cachedSpaces;
}

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ spaces: await getBoardSpaces() });
});

module.exports = { router, getBoardSpaces };
