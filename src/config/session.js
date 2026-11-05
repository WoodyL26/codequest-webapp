const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const { pool } = require('./db');
const config = require('./env');

const MySQLStore = MySQLStoreFactory(session);

const store = new MySQLStore({ createDatabaseTable: false, clearExpired: false }, pool);

setInterval(() => {
  store.clearExpiredSessions().catch((err) => console.error('Could not clear expired logins:', err.message));
}, 15 * 60 * 1000).unref();

const sessionMiddleware = session({
  name: 'cq.sid',
  secret: config.sessionSecret,
  store,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: 'auto',
    maxAge: 8 * 60 * 60 * 1000,
  },
});

module.exports = { sessionMiddleware, sessionStore: store };
