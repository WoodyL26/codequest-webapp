const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/services/gameRules');

test('a roll moves forward and stops on Finish', () => {
  assert.equal(rules.rollTarget(0, 4), 4);
  assert.equal(rules.rollTarget(27, 6), 30);
});

test('a right answer scores and moves forward by space type', () => {
  assert.deepEqual(pick(rules.scoreAnswer('normal', 10, true)), { points: 10, newPosition: 12 });
  assert.deepEqual(pick(rules.scoreAnswer('boost', 4, true)), { points: 15, newPosition: 7 });
  assert.deepEqual(pick(rules.scoreAnswer('bug', 7, true)), { points: 10, newPosition: 9 });
});

test('a wrong answer scores 0 and only a Bug space moves back', () => {
  assert.deepEqual(pick(rules.scoreAnswer('normal', 10, false)), { points: 0, newPosition: 10 });
  assert.deepEqual(pick(rules.scoreAnswer('boost', 4, false)), { points: 0, newPosition: 4 });
  assert.deepEqual(pick(rules.scoreAnswer('bug', 12, false)), { points: 0, newPosition: 8 });
});

test('moves never go below Start or past Finish', () => {
  const back = rules.scoreAnswer('bug', 2, false);
  assert.equal(back.newPosition, 0);
  assert.match(back.message, /back to Start/);
  const finish = rules.scoreAnswer('boost', 29, true);
  assert.equal(finish.newPosition, 30);
  assert.equal(finish.message, 'Move forward 1 space to Finish');
  assert.equal(rules.scoreAnswer('normal', 30, true).message, 'You reached Finish');
  assert.equal(rules.scoreAnswer('normal', 30, false).message, 'You reached Finish');
});

test('players with the same score share a place', () => {
  const ranked = rules.rankPlayers([
    { name: 'A', score: 20 },
    { name: 'B', score: 35 },
    { name: 'C', score: 20 },
  ]);
  assert.deepEqual(
    ranked.map((p) => [p.name, p.rank]),
    [
      ['B', 1],
      ['A', 2],
      ['C', 2],
    ],
  );
});

test('each new player gets the first free token colour', () => {
  assert.equal(rules.nextFreeColour([]), 'red');
  assert.equal(rules.nextFreeColour(['red', 'green']), 'blue');
  assert.equal(rules.nextFreeColour(rules.TOKEN_COLOURS), null);
});

function pick({ points, newPosition }) {
  return { points, newPosition };
}
