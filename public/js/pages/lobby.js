import { api } from '../api.js';
import { initSession } from '../session.js';
import { clearErrors, showFieldErrors, showFormAlert, withBusy } from '../forms.js';
import { showConnection, watchRoom } from '../realtime.js';
import { h, setTag, showView, token } from '../ui.js';

const joinForm = document.querySelector('#join-form');
const waiting = document.querySelector('[data-view="waiting"]');
const $ = (sel) => waiting.querySelector(sel);

let socket = null;
let youId = null;
let currentCode = null;

function scoreboardUrl(code) {
  return `/scoreboard?code=${encodeURIComponent(code)}`;
}

function renderWaiting(scoreboard) {
  const { room, players } = scoreboard;
  if (room.status === 'active') {
    location.replace(scoreboardUrl(room.code));
    return;
  }
  if (room.status === 'ended') {
    stopWatching();
    showView('join');
    showFormAlert(joinForm, `Your teacher closed ${room.label}. Ask for a new join code.`, 'info');
    return;
  }

  $('[data-room-label]').textContent = room.label;
  $('[data-room-set]').replaceChildren(setTag(room.questionSet, { label: false }));
  $('[data-room-code]').textContent = room.code;
  $('[data-player-count]').textContent = `Players: ${players.length} of 4.`;
  $('[data-players]').replaceChildren(
    ...players.map((p) =>
      h(
        'li',
        { className: p.playerId === youId ? 'you' : '' },
        token(p.colour, p.playerId === youId),
        p.playerId === youId ? `You (${p.colour})` : `${p.name} (${p.colour})`,
      ),
    ),
  );
}

async function showWaiting(code) {
  currentCode = code;
  const scoreboard = await api(`/api/games/${encodeURIComponent(code)}/scores`);
  youId = scoreboard.you;
  showView('waiting');
  renderWaiting(scoreboard);

  stopWatching();
  socket = watchRoom(code, {
    onUpdate: (sb, { event, you }) => {
      if (you !== undefined) youId = you;
      if (event) $('[data-event]').textContent = event;
      renderWaiting(sb);
    },
    onStatus: (status) => showConnection($('[data-connection]'), status),
  });
}

function stopWatching() {
  socket?.disconnect();
  socket = null;
}

joinForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(joinForm);
  const code = joinForm.elements.code.value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    showFieldErrors(joinForm, { code: 'Join codes have 6 letters and numbers, like K7Q2PX.' });
    return;
  }
  await withBusy(joinForm.querySelector('[type=submit]'), 'Joining…', async () => {
    try {
      const data = await api(`/api/games/${code}/join`, { method: 'POST' });
      if (data.room.status === 'active') return location.replace(scoreboardUrl(code));
      joinForm.reset();
      await showWaiting(code);
    } catch (err) {
      if (err.fields.code) showFieldErrors(joinForm, err.fields);
      else showFormAlert(joinForm, err.message);
    }
  });
});

$('[data-leave]').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  await withBusy(button, 'Leaving…', async () => {
    try {
      const data = await api(`/api/games/${currentCode}/players/me`, { method: 'DELETE' });
      stopWatching();
      showView('join');
      showFormAlert(joinForm, data.message, 'info');
    } catch (err) {
      $('[data-event]').textContent = err.message;
    }
  });
});

joinForm.elements.code.addEventListener('input', (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});

async function main() {
  await initSession();
  const { game } = await api('/api/users/me/game');
  if (game?.status === 'active') return location.replace(scoreboardUrl(game.code));
  if (game?.status === 'waiting') return showWaiting(game.code);
  showView('join');
  joinForm.elements.code.focus();
}

main().catch((err) => {
  showView('join');
  showFormAlert(joinForm, err.message);
});
