const http = require('http');
const config = require('./config/env');
const { pool } = require('./config/db');
const { sessionMiddleware } = require('./config/session');
const { initRealtime } = require('./realtime/socket');
const { connectToServer, useDatabase, migrateDatabase, buildDatabase } = require('./database/setup');
const { checkDatabase } = require('./database/health');
const app = require('./app');

const colour = (code) => (text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const red = colour(31);
const green = colour(32);

async function prepareDatabase() {
  const conn = await connectToServer();
  try {
    if ((await useDatabase(conn)) > 0) {
      const added = await migrateDatabase(conn);
      if (added.length) console.log(`\n  Updated the database (data kept): added ${added.join(', ')}.`);
      return;
    }
    console.log(`\n  The "${config.db.database}" database is empty, so CodeQuest is building it (first start)...`);
    let built;
    try {
      built = await buildDatabase(conn);
    } catch (err) {
      await conn.query(`DROP DATABASE \`${config.db.database}\``).catch((dropErr) => {
        console.error(`  Could not remove the half-built database: ${dropErr.message}`);
      });
      err.buildFailed = true;
      throw err;
    }
    const [admin] = built.accounts;
    console.log(`  Done: ${built.questions} questions. Log in as ${admin.email} (ADMIN_PASSWORD in .env) to create users.`);
  } finally {
    await conn.end();
  }
}

async function printHealthCheck() {
  let lines;
  try {
    lines = await checkDatabase();
  } catch (err) {
    lines = [{ label: 'MySQL', text: `health check failed (${err.message})`, problem: true }];
  }
  lines.push(
    config.publicUrl.startsWith('https://')
      ? { label: 'Address', text: `${config.publicUrl} (QR codes and email links)` }
      : {
          label: 'Address',
          text: `${config.publicUrl} is not https, so phones can't open the QR codes. Run \`ngrok http ${config.port}\` and put its https address in PUBLIC_URL.`,
          problem: true,
        },
    {
      label: 'Email',
      text: config.smtp.host ? `sends through ${config.smtp.host}` : 'not set up: the admin copies invitation and reset links instead',
    },
  );

  console.log('');
  for (const { label, text, problem } of lines) {
    console.log(`  ${problem ? red('!') : green('✓')} ${`${label}:`.padEnd(11)}${problem ? red(text) : text}`);
  }
  console.log('');
}

process.on('unhandledRejection', (err) => {
  console.error('Unhandled error (the server keeps running):', err);
});

const CONNECTION_ERRORS = new Set([
  'ER_ACCESS_DENIED_ERROR',
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'PROTOCOL_CONNECTION_LOST',
]);

async function start() {
  try {
    await prepareDatabase();
    await pool.query('SELECT 1');
  } catch (err) {
    if (!CONNECTION_ERRORS.has(err.code)) {
      console.error(`\n  CodeQuest cannot prepare the database: ${err.message}`);
      if (err.buildFailed) console.error('  The half-built database was removed, so the next start builds it again.');
      console.error('  Fix the problem (usually a setting in .env), save, and start again.\n');
      process.exit(1);
    }
    console.error(`\n  Cannot connect to MySQL (${err.code}).`);
    if (err.code === 'ER_ACCESS_DENIED_ERROR') {
      console.error('  MySQL rejected the login. Put your MySQL Workbench username and password');
      console.error('  in DB_USER and DB_PASSWORD in .env.');
    } else if (err.code === 'ECONNREFUSED') {
      console.error('  MySQL is not running. Start it (System Settings > MySQL), then try again.');
    } else {
      console.error(`  ${err.message}`);
      console.error('  Check that MySQL is running and the DB_ settings in .env are correct.');
    }
    console.error('');
    process.exit(1);
  }

  await printHealthCheck();

  const server = http.createServer(app);
  initRealtime(server, sessionMiddleware);
  server.listen(config.port, () => {
    console.log(`  CodeQuest running at http://localhost:${config.port}\n`);
  });
}

start();
