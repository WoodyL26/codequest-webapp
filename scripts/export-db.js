const path = require('path');
const { exportDatabase } = require('../src/database/export');

async function main() {
  const outFile = path.resolve(process.argv[2] || path.join(__dirname, '..', 'database', 'codequest.sql'));
  const { tables, rows } = await exportDatabase(outFile);
  console.log(`Exported ${tables} tables and ${rows} rows to ${path.relative(process.cwd(), outFile)}`);
}

main().catch((err) => {
  console.error(`Export failed: ${err.message}`);
  process.exit(1);
});
