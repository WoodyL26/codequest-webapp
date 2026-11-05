const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { rules, assertValid, normaliseEmail } = require('../src/utils/validate');
const { COMMON_PASSWORDS, scorePassword } = require('../src/utils/passwordStrength');

test('normal email addresses are accepted', () => {
  for (const email of ['ms.tan@school.edu', 'a+b@x.co.uk', 'Aina@CodeQuest.test']) {
    assert.equal(rules.email(email), null, email);
  }
});

test('email addresses with unsafe characters are rejected', () => {
  for (const email of ['a;b@x.com', '"x"@y.com', 'a<b>@x.com', 'a,b@x.com', 'a b@x.com', 'a@x', '', 'no-at-sign']) {
    assert.notEqual(rules.email(email), null, email);
  }
});

test('emails are compared in lower case without spaces', () => {
  assert.equal(normaliseEmail('  Aina@CodeQuest.TEST '), 'aina@codequest.test');
});

test('passwords need 8 characters, a letter and a number, and fit bcrypt', () => {
  assert.equal(rules.password('river-lamp-42'), null);
  assert.notEqual(rules.password('abc1234'), null);
  assert.notEqual(rules.password('abcdefgh'), null);
  assert.notEqual(rules.password('12345678'), null);
  assert.notEqual(rules.password(`a1${'x'.repeat(71)}`), null);
  assert.notEqual(rules.password(12345678), null);
});

test('common passwords and personal details are refused', () => {
  for (const common of ['password1', 'Password123!', 'abc12345', 'Demo1234', 'qwerty2024', 'a1234567', 'aaaaaaa1']) {
    assert.notEqual(rules.password(common), null, common);
  }
  assert.notEqual(rules.password('aina-river-42', { name: 'Aina Lee', email: 'x@school.edu' }), null);
  assert.notEqual(rules.password('river-tan99-x', { name: 'Ms', email: 'tan99@school.edu' }), null);
  assert.equal(rules.password('river-lamp-42', { name: 'Aina Lee', email: 'aina@school.edu' }), null);
});

test('strength goes from weak to strong as passwords improve', () => {
  assert.equal(scorePassword('short1').level, 'weak');
  assert.equal(scorePassword('Password123!').level, 'weak');
  assert.equal(scorePassword('river4lamp').level, 'fair');
  assert.equal(scorePassword('River-Lamp-42').level, 'strong');
  assert.equal(scorePassword('river lamp cloud 42').level, 'strong');
});

test('the browser copy of the password rules matches the server', () => {
  const file = path.join(__dirname, '..', 'public', 'js', 'password-strength.js');
  const source = fs.readFileSync(file, 'utf8').replace(/^export /gm, '');
  const browser = vm.runInNewContext(`${source}; ({ COMMON_PASSWORDS, scorePassword })`);
  assert.equal(JSON.stringify(browser.COMMON_PASSWORDS), JSON.stringify(COMMON_PASSWORDS));
  const person = { name: 'Aina Lee', email: 'aina@school.edu' };
  for (const sample of ['', 'short1', 'abcdefgh', 'Password123!', 'aaaaaaa1', 'aina-river-42', 'river4lamp', 'River-Lamp-42', 'river lamp cloud 42']) {
    assert.equal(JSON.stringify(browser.scorePassword(sample, person)), JSON.stringify(scorePassword(sample, person)), sample);
  }
});

test('names must be 2 to 100 characters', () => {
  assert.equal(rules.name('Bo'), null);
  assert.notEqual(rules.name('B'), null);
  assert.notEqual(rules.name('x'.repeat(101)), null);
});

test('assertValid reports every invalid field at once', () => {
  assert.throws(
    () => assertValid({ name: 'Enter your name.', email: null, password: 'Enter a password.' }),
    (err) => err.status === 422 && Object.keys(err.fields).join() === 'name,password',
  );
  assert.doesNotThrow(() => assertValid({ name: null }));
});
