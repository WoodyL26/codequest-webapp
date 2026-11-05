import { api } from '../api.js';
import { initSession } from '../session.js';
import { h, ordinal, setTag, showPageError, token } from '../ui.js';

const q = (sel) => document.querySelector(sel);
const DATE = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
let games = [];

function minutes(game) {
  const n = Math.max(1, Math.round((new Date(game.endedAt) - new Date(game.startedAt)) / 60000));
  return `${n} min`;
}

const fact = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));

function gamePanel(game) {
  const winners = game.players.filter((p) => p.winner).map((p) => p.name);
  const result = winners.length ? `${winners.length > 1 ? 'Joint winners' : 'Winner'}: ${winners.join(' and ')}` : 'No points were scored';
  return h(
    'section',
    { className: 'panel history-game', 'aria-label': `${game.label}, ${DATE.format(new Date(game.startedAt))}` },
    h(
      'div',
      { className: 'history-game-head' },
      h(
        'div',
        {},
        h('h2', { className: 'm-0' }, game.label),
        h(
          'dl',
          { className: 'game-facts' },
          fact('Questions', setTag(game.questionSet, { label: false })),
          fact('Played', DATE.format(new Date(game.startedAt))),
          fact('Length', minutes(game)),
          fact('Players', game.players.length),
          fact('Ended', game.endReason === 'teacher' ? 'early, by you' : 'a player reached 30'),
        ),
      ),
      h('a', { className: 'btn btn-secondary', href: `/teacher/rooms/${encodeURIComponent(game.code)}` }, 'Open board and answers'),
    ),
    h('p', { className: 'winner-line history-winner' }, result),
    h(
      'div',
      { className: 'table-scroll' },
      h(
        'table',
        { className: 'score-table' },
        h('caption', { className: 'visually-hidden' }, `Scores in ${game.label}`),
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { scope: 'col' }, 'Place'),
            h('th', { scope: 'col' }, 'Student'),
            h('th', { scope: 'col', className: 'num' }, 'Points'),
            h('th', { scope: 'col', className: 'num' }, 'Right answers'),
          ),
        ),
        h(
          'tbody',
          {},
          game.players.map((p) =>
            h(
              'tr',
              { className: p.winner ? 'winner' : '' },
              h('td', {}, ordinal(p.place)),
              h('td', {}, h('span', { className: 'player-cell' }, token(p.colour), p.name)),
              h('td', { className: 'num' }, p.score),
              h('td', { className: 'num' }, `${p.correct} of ${p.answered}`),
            ),
          ),
        ),
      ),
    ),
  );
}

function render() {
  const term = q('#history-search').value.trim().toLowerCase();
  const shown = games.filter(
    (g) => !term || g.label.toLowerCase().includes(term) || g.players.some((p) => p.name.toLowerCase().includes(term)),
  );
  q('[data-games]').replaceChildren(...shown.map(gamePanel));
  q('[data-empty]').hidden = games.length > 0;
  q('[data-count]').textContent = !games.length
    ? ''
    : term
      ? `${shown.length} of ${games.length} games match "${term}".`
      : `${games.length} finished game${games.length === 1 ? '' : 's'}.`;
}

q('#history-search').addEventListener('input', render);

async function main() {
  await initSession();
  try {
    ({ games } = await api('/api/games/history'));
    render();
  } catch (err) {
    const box = q('[data-page-error]');
    box.hidden = false;
    box.textContent = err.message;
  }
}

main().catch((err) => showPageError(err.message));
