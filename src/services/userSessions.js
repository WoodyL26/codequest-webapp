async function endUserSessions(conn, userId, exceptSessionId = null) {
  await conn.query(
    `DELETE FROM sessions WHERE JSON_EXTRACT(data, '$.userId') = ?${exceptSessionId ? ' AND session_id <> ?' : ''}`,
    exceptSessionId ? [userId, exceptSessionId] : [userId],
  );
  const { disconnectUser } = require('../realtime/socket');
  disconnectUser(userId, exceptSessionId).catch((err) => console.error('Could not close live connections:', err));
}

module.exports = { endUserSessions };
