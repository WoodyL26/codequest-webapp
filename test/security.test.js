const test = require('node:test');
const assert = require('node:assert/strict');
const { safeNext } = require('../src/utils/safeNext');
const rooms = require('../src/services/roomCodes');
const { parseCardNo } = rooms;

test('login redirects stay on CodeQuest pages', () => {
  assert.equal(safeNext('/teacher'), '/teacher');
  assert.equal(safeNext('/play?card=12&code=ABC234'), '/play?card=12&code=ABC234');
  for (const next of ['//evil.com', '/\\evil.com', 'https://evil.com', '/\t/evil.com', '/\n/evil.com', 'evil', '', null, 42]) {
    assert.equal(safeNext(next), null, String(next));
  }
});

test('a dice roll is 1 to 6 and never repeats the previous roll', () => {
  for (let previous = 1; previous <= 6; previous++) {
    for (let i = 0; i < 500; i++) {
      const roll = rooms.rollAvoiding(previous);
      assert.ok(roll >= 1 && roll <= 6 && roll !== previous);
    }
  }
  for (let i = 0; i < 500; i++) {
    const roll = rooms.rollAvoiding(null);
    assert.ok(roll >= 1 && roll <= 6);
  }
});

test('join codes use only easy-to-read characters', () => {
  for (let i = 0; i < 200; i++) assert.match(rooms.makeJoinCode(), /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(rooms.normaliseCode(' abc234 '), 'ABC234');
  assert.equal(rooms.normaliseCode('abc'), null);
  assert.equal(rooms.normaliseCode(['ABC234']), null);
});

test('only the space the roll landed on can be opened', () => {
  assert.doesNotThrow(() => rooms.assertRolledCard({ turn_roll: 4 }, 5, 9));
  assert.doesNotThrow(() => rooms.assertRolledCard({ turn_roll: 6 }, 27, 30));
  for (const card of [5, 8, 10, 3]) {
    assert.throws(() => rooms.assertRolledCard({ turn_roll: 4 }, 5, card), (err) => err.status === 409, String(card));
  }
  assert.throws(() => rooms.assertRolledCard({ turn_roll: null }, 5, 9), /Roll the dice first/);
});

test('card numbers must be whole numbers from 1 to 30', () => {
  for (const ok of [1, 30, '7', '12']) assert.ok(parseCardNo(ok), String(ok));
  for (const bad of [0, 31, 7.5, '7.5', ' 7 ', true, [7], null, '', 'abc']) assert.equal(parseCardNo(bad), null, String(bad));
});

test('a turn code must match exactly', () => {
  const room = { turn_code: 'K7PQ2M' };
  assert.doesNotThrow(() => rooms.assertTurnCode(room, 'k7pq2m'));
  assert.throws(() => rooms.assertTurnCode(room, 'K7PQ2N'), (err) => err.status === 409);
  assert.throws(() => rooms.assertTurnCode(room, ''), (err) => err.status === 409);
  assert.throws(() => rooms.assertTurnCode({ turn_code: null }, 'K7PQ2M'), (err) => err.status === 409);
});
