import { scorePassword } from './password-strength.js';

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export const rules = {
  name(value) {
    const v = value.trim();
    if (!v) return 'Enter your name.';
    if (v.length < 2 || v.length > 100) return 'Name must be 2 to 100 characters.';
    if (/[\x00-\x1f\x7f]/.test(v)) return 'Name can only use letters, numbers, spaces and punctuation.';
    return null;
  },
  email(value) {
    const v = value.trim().toLowerCase();
    if (!v) return 'Enter your email address.';
    if (v.length > 255 || !EMAIL_RE.test(v)) return 'Enter a valid email address, like name@school.edu.';
    return null;
  },
  password(value, person = {}) {
    if (!value) return 'Enter a password.';
    if (value.length < 8) return 'Password must be at least 8 characters.';
    if (new TextEncoder().encode(value).length > 72) return 'Password must be 72 characters or fewer.';
    return scorePassword(value, person).problem;
  },
  required(message) {
    return (value) => (value.trim() ? null : message);
  },
};
