import { api } from '../api.js';
import { initSession } from '../session.js';
import { clearErrors, showFieldErrors, showFormAlert, withBusy } from '../forms.js';
import { showConnection, watchDashboard } from '../realtime.js';
import { LEVEL_TEXT, h, levelBadge, setTag, statusPill, token } from '../ui.js';

const MIN_PLAYERS = 1;
const MAX_PLAYERS = 4;

const q = (sel) => document.querySelector(sel);
const createForm = q('#create-form');
const list = q('[data-rooms]');
const startAllButton = q('[data-start-all]');
const resultBox = q('[data-start-result]');
let rooms = [];
let socket = null;

const isReady = (room) => room.status === 'waiting' && room.playerCount >= MIN_PLAYERS;

function stateText(room) {
  if (room.status === 'active') return ['Playing', ''];
  if (room.playerCount < MIN_PLAYERS) {
    return ['Waiting for players to join', 'room-row-state--short'];
  }
  return [`${room.playerCount} of ${MAX_PLAYERS} joined, ready to start`, 'room-row-state--ready'];
}

function roomRow(room) {
  const [text, stateClass] = stateText(room);
  const pill = h('span', {});
  statusPill(pill, room.status);

  const actions = [];
  if (room.status === 'waiting') {
    actions.push(
      h('button', { className: 'btn btn-primary', type: 'button', disabled: !isReady(room), onClick: (e) => startRoom(room, e.currentTarget) }, 'Start'),
    );
  }
  actions.push(h('a', { className: 'btn btn-secondary', href: `/teacher/rooms/${room.code}` }, 'Open room'));
  if (room.status === 'waiting') {
    actions.push(h('button', { className: 'btn btn-quiet', type: 'button', onClick: () => confirmClose(room) }, 'Close'));
  }

  return h(
    'li',
    { className: 'room-row' },
    h(
      'div',
      {},
      h('div', { className: 'room-row-title' }, h('strong', {}, room.label), h('span', { className: 'room-code', 'aria-label': `Join code ${room.code.split('').join(' ')}` }, room.code), pill),
      h('p', { className: 'room-row-set m-0' }, setTag(room.questionSet)),
      room.players.length ? h('div', { className: 'room-row-players' }, room.players.map((p) => h('span', {}, token(p.colour), p.name))) : null,
      h('p', { className: `room-row-state m-0 ${stateClass}` }, text),
    ),
    h('div', { className: 'room-row-actions' }, actions),
  );
}

function render(newRooms) {
  const stillOpen = new Set(newRooms.map((r) => r.code));
  const finished = rooms.filter((r) => r.status === 'active' && !stillOpen.has(r.code));
  if (finished.length) {
    showResult(finished.map((r) => `${r.label} has finished. Its scores are in Game history.`));
  }
  rooms = newRooms;
  list.replaceChildren(...rooms.map(roomRow));
  q('[data-empty]').hidden = rooms.length > 0;
  startAllButton.disabled = !rooms.some(isReady);
  const used = new Set(rooms.map((r) => r.label.toLowerCase()));
  let n = 1;
  while (used.has(`board ${n}`)) n++;
  createForm.elements.label.placeholder = `Board ${n}`;
}

async function refreshIfOffline() {
  if (socket?.connected) return;
  const data = await api('/api/games');
  render(data.rooms);
}

function showResult(lines) {
  resultBox.hidden = !lines.length;
  resultBox.replaceChildren(...lines.map((line) => h('p', { className: 'm-0' }, line)));
}

async function startRoom(room, button) {
  await withBusy(button, 'Starting…', async () => {
    try {
      const data = await api(`/api/games/${room.code}/start`, { method: 'PUT' });
      showResult([`${room.label} has started.`, data.warning].filter(Boolean));
    } catch (err) {
      showResult([err.message]);
    }
    await refreshIfOffline();
  });
}

startAllButton.addEventListener('click', async () => {
  const ready = rooms.filter(isReady);
  const notReady = rooms.filter((r) => r.status === 'waiting' && !isReady(r));
  await withBusy(startAllButton, 'Starting…', async () => {
    const started = [];
    const problems = [];
    let warning = null;
    for (const room of ready) {
      try {
        const data = await api(`/api/games/${room.code}/start`, { method: 'PUT' });
        started.push(room.label);
        warning = data.warning || warning;
      } catch (err) {
        problems.push(err.message);
      }
    }
    const lines = [];
    if (started.length) lines.push(`Started: ${started.join(', ')}.`);
    for (const r of notReady) lines.push(`${r.label} was not started: nobody has joined it yet.`);
    showResult([...lines, ...problems, warning].filter(Boolean));
    await refreshIfOffline();
  });
});

const dialog = q('[data-close-dialog]');
let roomToClose = null;
function confirmClose(room) {
  roomToClose = room;
  q('[data-close-text]').textContent = room.playerCount
    ? `${room.playerCount} student${room.playerCount > 1 ? 's have' : ' has'} joined ${room.label}. They will need a new join code.`
    : `${room.label} has no players. Its join code will stop working.`;
  dialog.showModal();
}
dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
dialog.querySelector('[data-confirm]').addEventListener('click', async (e) => {
  await withBusy(e.currentTarget, 'Closing…', async () => {
    try {
      const data = await api(`/api/games/${roomToClose.code}/end`, { method: 'PUT' });
      showResult([data.message]);
    } catch (err) {
      showResult([err.message]);
    }
    dialog.close();
    await refreshIfOffline();
  });
});

createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(createForm);
  const input = createForm.elements.label;
  const label = input.value.trim() || input.placeholder;
  if (label.length > 30) return showFieldErrors(createForm, { label: 'Label must be 30 characters or fewer.' });

  await withBusy(createForm.querySelector('[type=submit]'), 'Creating…', async () => {
    try {
      const turnSeconds = createForm.elements.turnSeconds.value;
      const setId = Number(createForm.elements.setId.value);
      const data = await api('/api/games', { method: 'POST', body: { label, turnSeconds, setId } });
      createForm.reset();
      createForm.elements.turnSeconds.value = turnSeconds;
      createForm.elements.setId.value = setId;
      showSetLevel();
      const { questionSet } = data.room;
      showResult([
        `${data.room.label} is ready with ${questionSet.name} (${LEVEL_TEXT[questionSet.level]}). Students join with code ${data.room.code}.`,
      ]);
      await refreshIfOffline();
    } catch (err) {
      if (Object.keys(err.fields).length) showFieldErrors(createForm, err.fields);
      else showFormAlert(createForm, err.message);
    }
  });
});

let questionSets = [];

function showSetLevel() {
  const set = questionSets.find((s) => s.id === Number(createForm.elements.setId.value));
  q('[data-set-level]').replaceChildren(set ? levelBadge(set.level) : '');
}
createForm.elements.setId.addEventListener('change', showSetLevel);

function renderSetOptions(sets) {
  questionSets = sets;
  createForm.elements.setId.replaceChildren(
    ...sets.map((s) =>
      h(
        'option',
        { value: s.id, disabled: !s.complete },
        `${s.name} (${LEVEL_TEXT[s.level]})${s.complete ? '' : `: ${s.questionCount} of 30 questions`}`,
      ),
    ),
  );
  showSetLevel();
}

async function main() {
  await initSession();
  const [data, { sets }] = await Promise.all([api('/api/games'), api('/api/question-sets')]);
  render(data.rooms);
  renderSetOptions(sets);

  socket = watchDashboard({
    onUpdate: render,
    onStatus: (status) => showConnection(q('[data-connection]'), status),
  });
}

main().catch((err) => showResult([err.message]));
