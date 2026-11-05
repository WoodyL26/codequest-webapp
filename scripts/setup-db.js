const path = require('path');
const config = require('../src/config/env');
const { accountsFromEnv, connectToServer, useDatabase, buildDatabase } = require('../src/database/setup');
const { backupDatabase } = require('../src/database/export');

async function main() {
  const reset = process.argv.includes('--reset');
  const accounts = accountsFromEnv();
  const { database } = config.db;

  const conn = await connectToServer();
  try {
    const tableCount = await useDatabase(conn);
    if (tableCount > 0 && !reset) {
      console.log(`Database "${database}" already has tables, so nothing was changed.`);
      console.log('To wipe it and start again, run:  npm run db:setup -- --reset');
      return;
    }

    if (tableCount > 0) {
      console.log('Backing up the current database...');
      const file = await backupDatabase();
      console.log(`  Saved to ${path.relative(process.cwd(), file)}`);
      console.log('  To undo this reset, import that file in MySQL Workbench (Server > Data Import).');
    }

    console.log('Creating tables, the admin account, board spaces and questions...');
    const { questions } = await buildDatabase(conn, accounts);

    console.log(`\nDone. Database "${database}" is ready with ${questions} active questions.\n`);
    console.log(`Log in as ${accounts[0].email} (ADMIN_PASSWORD in .env), then create teachers and students on the User accounts page.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(`\nSetup failed: ${err.message}`);
  if (err.code === 'ER_ACCESS_DENIED_ERROR') console.error('Check DB_USER and DB_PASSWORD in .env.');
  if (err.code === 'ECONNREFUSED') console.error('Is MySQL running? Check DB_HOST and DB_PORT in .env.');
  process.exit(1);
});
