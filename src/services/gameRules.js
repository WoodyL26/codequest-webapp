const START = 0;
const FINISH = 30;
const MAX_ROLL = 6;
const MIN_PLAYERS = 1;
const MAX_PLAYERS = 4;
const TOKEN_COLOURS = ['red', 'blue', 'green', 'yellow'];

const SPACE_RULES = {
  normal: { points: 10, forward: 2, back: 0 },
  boost: { points: 15, forward: 3, back: 0 },
  bug: { points: 10, forward: 2, back: 4 },
};

function clampPosition(position) {
  return Math.min(FINISH, Math.max(START, position));
}

function rollTarget(position, roll) {
  return Math.min(FINISH, position + roll);
}

function scoreAnswer(spaceType, cardNo, isCorrect) {
  const rule = SPACE_RULES[spaceType] || SPACE_RULES.normal;
  const spaces = isCorrect ? rule.forward : -rule.back;
  const newPosition = clampPosition(cardNo + spaces);
  const moved = newPosition - cardNo;

  let message;
  if (moved > 0) message = `Move forward ${moved} space${moved === 1 ? '' : 's'}`;
  else if (moved < 0) message = `Move back ${-moved} space${moved === -1 ? '' : 's'}`;
  else message = 'Stay on this space';
  if (newPosition === START && moved < 0) message += ' (back to Start)';
  if (newPosition === FINISH) message = moved > 0 ? `${message} to Finish` : 'You reached Finish';

  return { points: isCorrect ? rule.points : 0, spaces: moved, newPosition, message };
}

function nextFreeColour(takenColours) {
  return TOKEN_COLOURS.find((c) => !takenColours.includes(c)) || null;
}

function rankPlayers(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return sorted.map((p) => ({
    ...p,
    rank: sorted.findIndex((q) => q.score === p.score) + 1,
  }));
}

module.exports = {
  START,
  FINISH,
  MAX_ROLL,
  MIN_PLAYERS,
  MAX_PLAYERS,
  TOKEN_COLOURS,
  SPACE_RULES,
  clampPosition,
  rollTarget,
  scoreAnswer,
  nextFreeColour,
  rankPlayers,
};
