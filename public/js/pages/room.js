import { api } from '../api.js';
import { initSession } from '../session.js';
import { withBusy } from '../forms.js';
import { showConnection, watchRoom } from '../realtime.js';
import { createScoreboardView, winnerText } from '../scoreboard-view.js';
import { h, setTag, showPageError, statusPill, token } from '../ui.js';
import { clock, createTurnTimer } from '../turn-timer.js';
import { roomAnswers } from '../answer-review.js';

const q = (sel) => document.querySelector(sel);
const code = decodeURIComponent(location.pathname.split('/').pop());
const dialog = q('[data-end-dialog]');
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const SPACE_NAME = { boost: 'Boost', bug: 'Bug' };
const MIN_PLAYERS = 1;
let current = null;
let socket = null;
let activity = [];
let overtime = 0;

const liveTimer = createTurnTimer(q('[data-live-timer]'), {
  onTick: (tick) => {
    overtime = tick.overtime;
    styleSkip();
  },
});

function styleSkip() {
  const skip = q('[data-skip]');
  const turn = current?.turn;
  skip.className = `btn ${overtime > 0 ? 'btn-danger' : 'btn-quiet'}`;
  skip.textContent = turn ? `Skip ${turn.name}'s turn${overtime > 0 ? ' (overtime)' : ''}` : 'Skip turn';
}

function showWarning(text) {
  const box = q('[data-warning]');
  box.hidden = !text;
  box.textContent = text || '';
}

const where = (position) => (position === 0 ? 'Start' : `space ${position}`);

function activityText(a) {
  const space = SPACE_NAME[a.spaceType] ? ` (${SPACE_NAME[a.spaceType]})` : '';
  switch (a.type) {
    case 'scan':
      return `${a.player.name} scanned card ${a.cardNo}${space} and is reading the question.`;
    case 'answer':
      return `${a.player.name} chose ${a.option} on card ${a.cardNo}: ${
        a.correct ? `right, +${a.points} points` : `wrong (the answer is ${a.correctOption})`
      }. Now on ${where(a.move.to)}.${a.gameOver ? ' Reached Finish!' : ''}`;
    case 'stay':
      return `${a.player.name} landed on card ${a.cardNo}: ${
        a.reason === 'answered' ? 'already answered' : 'no question'
      }, so stays there.`;
    default:
      return a.text;
  }
}

function renderActivity() {
  q('[data-activity]').replaceChildren(
    ...activity.map((a) =>
      h(
        'li',
        { className: `activity-item activity-item--${a.type}${a.type === 'answer' ? (a.correct ? ' is-right' : ' is-wrong') : ''}` },
        a.player ? token(a.player.colour) : h('span', { className: 'activity-dot', 'aria-hidden': 'true' }),
        h('span', {}, activityText(a)),
        h('time', { className: 'activity-time', datetime: a.at }, TIME.format(new Date(a.at))),
      ),
    ),
  );
  q('[data-activity-empty]').hidden = activity.length > 0;
}

function renderLiveCard() {
  const card = activity.find((a) => a.type === 'scan' || a.type === 'answer');
  q('[data-live-card]').hidden = !card;
  q('[data-live-empty]').hidden = Boolean(card);
  if (!card) return;

  q('[data-live-card-title]').textContent = `Card ${card.cardNo}`;
  const badge = q('[data-live-badge]');
  badge.className = `space-badge space-badge--${card.spaceType}`;
  badge.textContent = SPACE_NAME[card.spaceType] || '';

  const status = q('[data-live-status]');
  status.replaceChildren(token(card.player.colour), ' ');
  const skippedAfter = activity
    .slice(0, activity.indexOf(card))
    .some((a) => a.type === 'skip' && a.player?.name === card.player.name);
  if (card.type === 'scan' && skippedAfter) {
    status.append(`${card.player.name}'s turn was skipped before they answered.`);
    status.className = 'live-status live-status--wrong';
  } else if (card.type === 'scan') {
    status.append(`${card.player.name} is reading this question now…`);
    status.className = 'live-status';
  } else {
    status.append(
      card.correct
        ? `${card.player.name} chose ${card.option}: right! +${card.points} points.`
        : `${card.player.name} chose ${card.option}: wrong. The answer is ${card.correctOption}.`,
    );
    status.className = `live-status ${card.correct ? 'live-status--right' : 'live-status--wrong'}`;
  }

  q('[data-live-question]').textContent = card.question.text;
  const codeBlock = q('[data-live-code]');
  codeBlock.hidden = !card.question.code;
  codeBlock.querySelector('code').textContent = card.question.code || '';

  q('[data-live-options]').replaceChildren(
    ...Object.entries(card.question.options).map(([letter, text]) => {
      const answered = card.type === 'answer';
      const isCorrect = answered && letter === card.correctOption;
      const isChosen = answered && letter === card.option;
      const className = ['live-option', isCorrect && 'is-correct', isChosen && !isCorrect && 'is-wrong'].filter(Boolean).join(' ');
      const note = isCorrect ? ' (correct answer)' : isChosen ? ' (chosen)' : '';
      return h(
        'li',
        { className },
        h('span', { className: 'option-letter', 'aria-hidden': 'true' }, letter),
        h('span', { className: 'option-text' }, h('span', { className: 'visually-hidden' }, `${letter}: `), text, h('span', { className: 'visually-hidden' }, note)),
      );
    }),
  );
}

function onActivity(items, { replace }) {
  activity = replace ? items : [...items, ...activity].slice(0, 12);
  renderActivity();
  renderLiveCard();
  if (current) showLive(current);
}

function showLive(scoreboard) {
  const { room, turn } = scoreboard;
  const active = room.status === 'active';
  q('[data-live]').hidden = !(active || (room.status === 'ended' && activity.length));

  const heading = q('[data-live-turn]');
  if (active && turn) {
    heading.replaceChildren(
      token(turn.colour),
      ` ${turn.name}'s turn`,
      h('span', { className: 'live-roll' }, turn.roll ? `rolled ${turn.roll} → space ${turn.to}` : 'waiting to roll'),
    );
  } else {
    heading.textContent = room.status === 'ended' ? 'Last moves' : 'Now playing';
  }
  const skip = q('[data-skip]');
  skip.hidden = !(active && turn);
  liveTimer.set(active ? turn : null);
  if (!active) overtime = 0;
  styleSkip();
  syncQr(scoreboard);
}

const qrDialog = q('[data-qr-dialog]');
let qrTurn = null;
let turnQr = null;

async function loadTurnQr(turn) {
  if (turnQr?.turnNumber !== turn.number) {
    turnQr = { turnNumber: turn.number, data: await api(`/api/games/${encodeURIComponent(code)}/turn-qr`) };
  }
  return turnQr.data;
}

function scannedThisTurn(turn) {
  for (const a of activity) {
    if (a.type === 'roll') return false;
    if (['scan', 'answer', 'stay'].includes(a.type) && a.cardNo === turn.to) return true;
  }
  return false;
}

function waitingForScan(scoreboard) {
  const { room, turn } = scoreboard;
  return room.status === 'active' && Boolean(turn?.roll) && !scannedThisTurn(turn);
}

async function showQr(turn) {
  let data;
  try {
    data = await loadTurnQr(turn);
  } catch (err) {
    showWarning(`The QR code could not load: ${err.message}`);
    return;
  }
  if (current?.turn?.number !== turn.number || !waitingForScan(current)) return;

  q('[data-qr-who]').replaceChildren(token(turn.colour), ` ${turn.name} rolled a ${turn.roll}`);
  q('[data-qr-title]').textContent = `Scan card ${data.cardNo}`;
  q('[data-qr-move]').textContent = `Move from ${where(data.from)} to space ${data.cardNo}, then tap Scan card and point your phone at this code.`;
  const img = q('[data-qr-img]');
  img.src = data.qr;
  img.alt = `QR code for card ${data.cardNo}`;
  const badge = q('[data-qr-badge]');
  badge.className = `space-badge space-badge--${data.spaceType}`;
  badge.textContent = SPACE_NAME[data.spaceType] ? `${SPACE_NAME[data.spaceType]} space` : '';
  q('[data-qr-code]').textContent = data.code;
  const warning = q('[data-qr-warning]');
  warning.hidden = !data.isLocal;
  warning.textContent = data.isLocal
    ? `This code opens ${data.publicUrl}, which phones can't reach. Put your ngrok https address in PUBLIC_URL and restart CodeQuest.`
    : '';
  if (!qrDialog.open) qrDialog.showModal();
}

function syncQr(scoreboard) {
  const waiting = waitingForScan(scoreboard);
  q('[data-show-qr]').hidden = !waiting;
  if (!waiting) {
    if (qrDialog.open) qrDialog.close();
    return;
  }
  if (qrTurn !== scoreboard.turn.number) {
    qrTurn = scoreboard.turn.number;
    showQr(scoreboard.turn);
  }
}

q('[data-qr-close]').addEventListener('click', () => qrDialog.close());
q('[data-show-qr]').addEventListener('click', () => current?.turn && showQr(current.turn));

q('[data-skip]').addEventListener('click', async (event) => {
  const turn = current?.turn;
  if (!turn) return;
  const question =
    overtime > 0
      ? `Skip ${turn.name}'s turn? They are ${clock(overtime)} over the ${clock(turn.limitSeconds)} time limit. Their phone will tell them why.`
      : `Skip ${turn.name}'s turn? Use this if their phone isn't working or they have left the table.`;
  if (!window.confirm(question)) return;
  await withBusy(event.currentTarget, 'Skipping…', async () => {
    try {
      await api(`/api/games/${code}/skip`, { method: 'PUT' });
      if (!socket?.connected) location.reload();
    } catch (err) {
      showWarning(err.message);
    }
  });
});

function renderActions(scoreboard) {
  const { room, players } = scoreboard;
  const actions = [];
  if (room.status === 'waiting') {
    actions.push(
      h('button', { className: 'btn btn-primary', type: 'button', disabled: players.length < MIN_PLAYERS, onClick: startGame }, 'Start game'),
      h('button', { className: 'btn btn-quiet', type: 'button', onClick: () => openEndDialog(room) }, 'Close room'),
    );
  } else if (room.status === 'active') {
    actions.push(h('button', { className: 'btn btn-danger', type: 'button', onClick: () => openEndDialog(room) }, 'End game early'));
  } else {
    actions.push(h('button', { className: 'btn btn-secondary', type: 'button', dataset: { href: '/teacher' } }, 'Back to dashboard'));
  }
  const waiting = room.status === 'waiting';
  q('[data-waiting-actions]').replaceChildren(...(waiting ? actions : []));
  q('[data-actions]').replaceChildren(...(waiting ? [] : actions));
}

function renderSeats(players) {
  const joined = [...players].sort((a, b) => a.turnOrder - b.turnOrder);
  q('[data-seats]').replaceChildren(
    ...Array.from({ length: 4 }, (_, i) => {
      const p = joined[i];
      if (!p) return h('li', { className: 'seat seat--open' }, h('span', { className: 'seat-token', 'aria-hidden': 'true' }), 'Open seat');
      return h(
        'li',
        { className: 'seat' },
        h('span', { className: `seat-token token--${p.colour}`, 'aria-hidden': 'true' }, p.name.trim().charAt(0).toUpperCase()),
        h('span', {}, p.name, h('span', { className: 'visually-hidden' }, ` (${p.colour})`)),
      );
    }),
  );
}

let reviewShown = false;
function showReview() {
  if (reviewShown) return;
  reviewShown = true;
  const body = q('[data-review-body]');
  q('[data-review-section]').hidden = false;
  roomAnswers(code)()
    .then((el) => body.replaceChildren(el))
    .catch((err) => body.replaceChildren(h('p', { className: 'form-alert' }, `The answers could not load: ${err.message}`)));
}

function update(render, scoreboard) {
  current = scoreboard;
  const { room, players } = scoreboard;
  q('[data-room-label]').textContent = room.label;
  q('[data-room-set]').replaceChildren(setTag(room.questionSet));
  document.title = `${room.label} - CodeQuest`;
  const pill = q('[data-status]');
  pill.hidden = false;
  statusPill(pill, room.status);

  const waiting = room.status === 'waiting';
  q('[data-waiting-panel]').hidden = !waiting;
  q('.room-layout').hidden = waiting;
  q('[data-room-code]').textContent = room.code;
  if (scoreboard.publicUrl) q('[data-join-host]').textContent = new URL(scoreboard.publicUrl).host;
  if (waiting) renderSeats(players);
  const limit = room.turnSeconds ? `${clock(room.turnSeconds)} per turn` : 'no time limit per turn';
  q('[data-player-count]').textContent =
    players.length < MIN_PLAYERS
      ? `Nobody has joined yet. At least 1 player is needed to start. Time: ${limit}.`
      : `${players.length} of 4 joined. Ready to start. Time: ${limit}.`;

  const ended = room.status === 'ended';
  q('[data-gameover]').hidden = !ended;
  if (ended) {
    const back = q('.back-link');
    back.dataset.href = '/teacher/history';
    back.textContent = 'Back to game history';
    const cancelled = !room.startedAt;
    q('[data-winner]').textContent = cancelled ? 'This room was closed before the game started.' : winnerText(scoreboard);
    q('[data-end-reason]').textContent = cancelled
      ? ''
      : room.endReason === 'finish'
        ? 'A player reached space 30.'
        : 'You ended the game early.';
    socket?.disconnect();
    if (!cancelled) showReview();
  }

  render(scoreboard, null);
  renderActions(scoreboard);
  showLive(scoreboard);
}

async function startGame(event) {
  await withBusy(event.currentTarget, 'Starting…', async () => {
    try {
      const data = await api(`/api/games/${code}/start`, { method: 'PUT' });
      showWarning(data.warning);
      if (!socket?.connected) location.reload();
    } catch (err) {
      showWarning(err.message);
    }
  });
}

function openEndDialog(room) {
  const waiting = room.status === 'waiting';
  q('[data-end-title]').textContent = waiting ? 'Close this room?' : 'End this game early?';
  q('[data-end-text]').textContent = waiting
    ? 'Students who joined will need a new join code.'
    : 'Scores are saved as they are now, and the highest score wins.';
  dialog.querySelector('[data-confirm]').textContent = waiting ? 'Close room' : 'End game';
  dialog.showModal();
}
dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
dialog.querySelector('[data-confirm]').addEventListener('click', async (e) => {
  await withBusy(e.currentTarget, 'Ending…', async () => {
    try {
      await api(`/api/games/${code}/end`, { method: 'PUT' });
      if (!socket?.connected) location.reload();
    } catch (err) {
      showWarning(err.message);
    }
    dialog.close();
  });
});

async function main() {
  await initSession();
  const render = await createScoreboardView(document.querySelector('main'), { large: true });

  try {
    update(render, await api(`/api/games/${encodeURIComponent(code)}/scores`));
  } catch (err) {
    const box = q('[data-page-error]');
    box.hidden = false;
    box.textContent = err.message;
    q('.room-layout').hidden = true;
    return;
  }
  if (current.room.status === 'ended') return;

  socket = watchRoom(code, {
    onUpdate: (scoreboard, { event }) => {
      if (event) q('[data-event]').textContent = event;
      update(render, scoreboard);
    },
    onStatus: (status) => showConnection(q('[data-connection]'), status),
    onActivity,
  });
}

main().catch((err) => showPageError(err.message));
