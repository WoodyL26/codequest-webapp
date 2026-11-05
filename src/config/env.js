const fs = require('fs');
const path = require('path');

const ENV_PATH = path.join(__dirname, '..', '..', '.env');

function stop(lines) {
  console.error('\n  CodeQuest cannot start:\n');
  for (const line of lines) console.error(`  - ${line}`);
  console.error('\n  Fix .env, save it, and the server will restart.\n');
  process.exit(1);
}

if (!fs.existsSync(ENV_PATH)) {
  stop(['There is no .env file. Copy .env.example to .env and fill it in.']);
}
require('dotenv').config({ path: ENV_PATH, quiet: true });

const problems = [];
const secret = process.env.SESSION_SECRET || '';
if (secret.length < 32) {
  problems.push(
    'SESSION_SECRET is empty or shorter than 32 characters. Make one with:\n' +
      '      node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
  );
}
const publicUrl = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
function isWebAddress(address) {
  try {
    return ['http:', 'https:'].includes(new URL(address).protocol);
  } catch {
    return false;
  }
}
if (!isWebAddress(publicUrl)) {
  problems.push(`PUBLIC_URL must be a full address starting with http:// or https://, like https://your-name.ngrok-free.app (it is now "${publicUrl}").`);
}
if (problems.length) stop(problems);

const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY ?? '', 10);

const config = {
  port: Number(process.env.PORT) || 3000,
  publicUrl,
  trustProxy: Number.isInteger(trustProxyHops) ? trustProxyHops : publicUrl.startsWith('https://') ? 1 : false,
  isProduction: process.argv.includes('--production') || process.env.NODE_ENV === 'production',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'codequest_webapp',
  },
  sessionSecret: secret,
  bcryptRounds: 12,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'CodeQuest <no-reply@codequest.test>',
  },
};

module.exports = config;
