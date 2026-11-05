const crypto = require('crypto');
const HttpError = require('../utils/httpError');
const { FINISH, MAX_ROLL, rollTarget } = require('./gameRules');

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

function makeJoinCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return code;
}

function normaliseCode(raw) {
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

function assertTurnCode(room, code) {
  const given = normaliseCode(code);
  if (!given) {
    throw new HttpError(409, "Scan the QR code on your teacher's screen to open this card.");
  }
  const expected = room.turn_code || '';
  if (expected.length !== given.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    throw new HttpError(
      409,
      "That code is not for this turn. Scan the QR code on your teacher's screen again, or check the backup code with your teacher.",
    );
  }
}

function assertRolledCard(room, position, cardNo) {
  if (!room.turn_roll) {
    throw new HttpError(409, 'Roll the dice first: tap Roll dice on your scoreboard, then move your token.');
  }
  const target = rollTarget(position, room.turn_roll);
  if (cardNo !== target) {
    throw new HttpError(
      409,
      `You rolled a ${room.turn_roll}, so move your token to space ${target} and scan the QR code on your teacher's screen.`,
    );
  }
}

function parseCardNo(value) {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d{1,2}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= FINISH ? n : null;
}

function rollAvoiding(previous) {
  if (!previous) return crypto.randomInt(1, MAX_ROLL + 1);
  const roll = crypto.randomInt(1, MAX_ROLL);
  return roll >= previous ? roll + 1 : roll;
}

module.exports = { makeJoinCode, normaliseCode, parseCardNo, assertTurnCode, assertRolledCard, rollAvoiding };
