const COMMON_PASSWORDS = [
  'password', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'pass', 'letmein', 'welcome', 'admin', 'administrator', 'login',
  'qwerty', 'qwer', 'qwertyuiop', 'asdf', 'asdfgh', 'asdfghjkl', 'zxcv', 'zxcvbn', 'zxcvbnm', 'qazwsx',
  '1q2w3e4r', '1qaz2wsx', 'q1w2e3r4', 'a1b2c3d4', '123qwe', '1234qwer', 'abc', 'abcd', 'abcde', 'abcdef',
  'abcdefg', 'abcdefgh', 'iloveyou', 'monkey', 'dragon', 'master', 'sunshine', 'princess', 'football', 'baseball',
  'basketball', 'soccer', 'badminton', 'superman', 'batman', 'spiderman', 'shadow', 'michael', 'jordan', 'charlie',
  'ashley', 'hello', 'freedom', 'whatever', 'trustno', 'starwars', 'computer', 'internet', 'google', 'samsung',
  'apple', 'iphone', 'secret', 'test', 'testing', 'student', 'teacher', 'school', 'college', 'university',
  'demo', 'guest', 'user', 'codequest', 'python', 'code', 'coding', 'changeme', 'default', 'summer',
  'winter', 'spring', 'autumn', 'love', 'lovely', 'money', 'pokemon', 'naruto', 'minecraft', 'roblox',
  'malaysia', 'kualalumpur', 'apu', 'apiit', 'flower', 'tiger', 'killer', 'hunter', 'ranger', 'family',
];

function scorePassword(password, { name = '', email = '' } = {}) {
  const weak = (problem) => ({ level: 'weak', problem, tip: problem });
  if (password.length < 8) return weak('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return weak('Password must include a letter and a number.');

  const lower = password.toLowerCase();
  const word = lower.replace(/^[^a-z]+|[^a-z]+$/g, '');
  if (COMMON_PASSWORDS.includes(lower) || COMMON_PASSWORDS.includes(word) || /^[a-z]{0,3}[0-9]+$/.test(lower)) {
    return weak('This password is too common and easy to guess.');
  }
  if (new Set(lower).size < 5) return weak('Use more different characters.');

  const parts = `${name} ${email.split('@')[0]}`.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  if (parts.some((part) => part.length >= 3 && lower.includes(part))) {
    return weak('Do not use your name or email in your password.');
  }

  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((kind) => kind.test(password)).length;
  let points = 0;
  if (password.length >= 16) points += 3;
  else if (password.length >= 12) points += 2;
  else if (password.length >= 10) points += 1;
  if (kinds >= 3) points += 1;
  if (kinds === 4) points += 1;

  return points >= 3
    ? { level: 'strong', problem: null, tip: '' }
    : { level: 'fair', problem: null, tip: 'Use 12 or more characters to make it stronger.' };
}

module.exports = { COMMON_PASSWORDS, scorePassword };
