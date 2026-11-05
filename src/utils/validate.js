const HttpError = require('./httpError');
const { scorePassword } = require('./passwordStrength');

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normaliseEmail(value) {
  return str(value).toLowerCase();
}

const rules = {
  name(value) {
    const v = str(value);
    if (!v) return 'Enter your name.';
    if (v.length < 2 || v.length > 100) return 'Name must be 2 to 100 characters.';
    if (/[\x00-\x1f\x7f]/.test(v)) return 'Name can only use letters, numbers, spaces and punctuation.';
    return null;
  },
  email(value) {
    const v = normaliseEmail(value);
    if (!v) return 'Enter your email address.';
    if (v.length > 255 || !EMAIL_RE.test(v)) return 'Enter a valid email address, like name@school.edu.';
    return null;
  },
  password(value, person = {}) {
    const v = typeof value === 'string' ? value : '';
    if (!v) return 'Enter a password.';
    if (v.length < 8) return 'Password must be at least 8 characters.';
    if (Buffer.byteLength(v, 'utf8') > 72) return 'Password must be 72 characters or fewer.';
    return scorePassword(v, { name: str(person.name), email: str(person.email) }).problem;
  },
};

function assertValid(checks) {
  const fields = {};
  for (const [field, message] of Object.entries(checks)) {
    if (message) fields[field] = message;
  }
  if (Object.keys(fields).length > 0) {
    throw new HttpError(422, 'Please fix the highlighted fields.', fields);
  }
}

module.exports = { str, normaliseEmail, rules, assertValid };
