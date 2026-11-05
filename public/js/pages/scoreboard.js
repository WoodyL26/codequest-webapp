import { api } from '../api.js';
import { initSession } from '../session.js';
import { showConnection, watchRoom } from '../realtime.js';
import { createScoreboardView, winnerText } from '../scoreboard-view.js';
import { bindCodeForm, h, ordinal, setTag, showPageError, statusPill, token } from '../ui.js';
import { withBusy } from '../forms.js';
import { renderGames } from '../history-list.js';
import { bindScanButton } from '../scanner.js';
import { createTurnTimer, skipMessage } from '../turn-timer.js';

const q = (sel) => document.querySelector(sel);
let youId = null;
let socket = null;
let roomCode = null;
let wasMyTurn = false;
let latest = null;
let rolling = false;
let myTurnNow = false;

const turnTimer = createTurnTimer(q('[data-turn-timer]'), {
  onTick: ({ overtime }) => {
    q('[data-overtime]').hidden = !(myTurnNow && overtime > 0);
  },
});

function showSkipNotice(text) {
  const box = q('[data-skip-notice]');
  box.hidden = !text;
  box.textContent = text || '';
}

const where = (n) => (n === 0 ? 'Start' : `space ${n}`);

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function drawDice(el, value) {
  el.replaceChildren(...Array.from({ length: 9 }, (_, i) => h('span', { className: PIPS[value].includes(i) ? 'pip pip--on' : 'pip' })));
}

function showTurn({ players, turn }) {
  if (rolling) return;
  const mine = Boolean(turn) && turn.playerId === youId;
  myTurnNow = mine;
  turnTimer.set(turn);
  if (mine) showSkipNotice(null);
  const rolled = Boolean(turn?.roll);
  q('[data-turn]').classList.toggle('turn-panel--mine', mine);

  q('[data-turn-title]').textContent = mine
    ? rolled
      ? `You rolled a ${turn.roll}!`
      : 'Your turn!'
    : turn
      ? `${turn.name}'s turn`
      : 'Waiting';
  q('[data-turn-text]').textContent = mine
    ? rolled
      ? `Move your token from ${where(turn.from)} to space ${turn.to}, then tap Scan card and scan the QR code on your teacher's screen.`
      : 'Tap Roll dice to see how many spaces to move.'
    : turn
      ? rolled
        ? `${turn.name} rolled a ${turn.roll} and moves to space ${turn.to}.`
        : `Wait while ${turn.name} (${turn.colour}) rolls the dice and answers. This page updates by itself.`
      : '';

  const dice = q('[data-dice]');
  dice.hidden = !rolled;
  if (rolled) drawDice(dice, turn.roll);
  q('[data-roll]').hidden = !(mine && !rolled);
  q('[data-turn-actions]').hidden = !(mine && rolled);

  const order = [...players].sort((a, b) => a.turnOrder - b.turnOrder);
  q('[data-turn-order]').replaceChildren(
    h('span', { className: 'turn-order-label' }, 'Turn order'),
    h(
      'ol',
      { className: 'turn-order-list' },
      order.map((p) =>
        h(
          'li',
          { className: p.playerId === turn?.playerId ? 'is-now' : '', 'aria-current': p.playerId === turn?.playerId ? 'step' : null },
          token(p.colour, p.playerId === youId),
          p.playerId === youId ? 'You' : p.name,
        ),
      ),
    ),
  );
  showYou(players, turn);

  if (mine && !wasMyTurn && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([120, 60, 120]);
  wasMyTurn = mine;
}

q('[data-roll]').addEventListener('click', async (event) => {
  const dice = q('[data-dice]');
  const error = q('[data-turn-error]');
  error.hidden = true;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  rolling = true;
  dice.hidden = false;
  dice.classList.add('dice--rolling');
  drawDice(dice, 1 + Math.floor(Math.random() * 6));
  const tumble = still ? null : setInterval(() => drawDice(dice, 1 + Math.floor(Math.random() * 6)), 90);

  await withBusy(event.currentTarget, 'Rolling…', async () => {
    try {
      const [data] = await Promise.all([
        api(`/api/games/${encodeURIComponent(roomCode)}/roll`, { method: 'POST' }),
        new Promise((resolve) => setTimeout(resolve, still ? 0 : 700)),
      ]);
      latest.turn = { ...latest.turn, roll: data.roll, from: data.from, to: data.to };
    } catch (err) {
      error.hidden = false;
      error.textContent = err.message;
    }
  });
  clearInterval(tumble);
  dice.classList.remove('dice--rolling');
  rolling = false;
  showTurn(latest);
});

function showYou(players, turn) {
  const me = players.find((p) => p.playerId === youId);
  const panel = q('[data-you-panel]');
  panel.hidden = !me;
  if (!me) return;
  q('[data-you="place"]').textContent = ordinal(me.rank);
  q('[data-you="points"]').textContent = me.score;
  q('[data-you="space"]').textContent = me.position === 0 ? 'Start' : me.position;
  const order = [...players].sort((a, b) => a.turnOrder - b.turnOrder);
  const away = turn ? (order.indexOf(me) - order.findIndex((p) => p.playerId === turn.playerId) + order.length) % order.length : null;
  q('[data-you-next]').textContent =
    away === null ? '' : away === 0 ? "It's your turn now." : away === 1 ? "You're next." : `Your turn comes after ${away - 1} more player${away - 1 === 1 ? '' : 's'}.`;
}

function update(render, scoreboard) {
  latest = scoreboard;
  const { room, players } = scoreboard;
  if (room.status === 'waiting') return location.replace('/lobby');

  q('[data-room-label]').textContent = room.label;
  q('[data-room-set]').replaceChildren(setTag(room.questionSet));
  document.title = `${room.label} - CodeQuest`;
  const pill = q('[data-status]');
  pill.hidden = false;
  statusPill(pill, room.status);

  render(scoreboard, youId);

  const ended = room.status === 'ended';
  q('[data-turn]').hidden = ended;
  if (!ended) showTurn(scoreboard);
  q('[data-gameover]').hidden = !ended;
  if (ended) {
    turnTimer.set(null);
    q('[data-you-panel]').hidden = true;
    q('[data-winner]').textContent = winnerText(scoreboard);
    const me = players.find((p) => p.playerId === youId);
    const how = room.endReason === 'teacher' ? 'Your teacher ended the game. ' : '';
    q('[data-your-result]').textContent = me
      ? `${how}You came ${ordinal(me.rank)} with ${me.score} points.`
      : how;
    socket?.disconnect();
    showPastGames(room);
  }
}

let pastShown = false;
async function showPastGames(room) {
  if (pastShown) return;
  pastShown = true;
  try {
    const { games } = await api('/api/users/me/history');
    const earlier = games.filter((g) => !(g.label === room.label && g.startedAt === room.startedAt)).slice(0, 3);
    if (!earlier.length) return;
    renderGames(q('[data-past-list]'), earlier);
    q('[data-past]').hidden = false;
  } catch {
  }
}

async function main() {
  await initSession();
  const code = new URLSearchParams(location.search).get('code');
  if (!code) return location.replace('/lobby');
  roomCode = code;
  try {
    showSkipNotice(sessionStorage.getItem('cq.skipNotice'));
    sessionStorage.removeItem('cq.skipNotice');
  } catch {
  }

  const render = await createScoreboardView(q('[data-scoreboard]'));
  bindCodeForm(q('[data-code-form]'), () => latest?.turn?.to);
  bindScanButton(q('[data-scan]'));

  let first;
  try {
    first = await api(`/api/games/${encodeURIComponent(code)}/scores`);
  } catch (err) {
    const box = q('[data-page-error]');
    box.hidden = false;
    box.textContent = err.message;
    q('[data-scoreboard]').hidden = true;
    return;
  }
  youId = first.you;
  update(render, first);
  if (first.room.status === 'ended') return;

  socket = watchRoom(code, {
    onUpdate: (scoreboard, { event, you, skipped }) => {
      if (you !== undefined) youId = you;
      if (event) q('[data-event]').textContent = event;
      update(render, scoreboard);
      if (skipped && skipped.playerId === youId) showSkipNotice(skipMessage(skipped));
    },
    onStatus: (status) => showConnection(q('[data-connection]'), status),
  });
}

main().catch((err) => showPageError(err.message));
