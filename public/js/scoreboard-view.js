import { loadBoard, placeTokens, renderTrack } from './track.js';
import { h, token, ordinal } from './ui.js';

export async function createScoreboardView(root, { large = false } = {}) {
  const spaces = await loadBoard();
  const board = root.querySelector('[data-board]');
  if (large) board.classList.add('track--large');
  const cells = renderTrack(board, spaces);
  const startZone = root.querySelector('[data-start]');
  const scoresBody = root.querySelector('[data-scores]');
  const lastMoveBox = root.querySelector('[data-last-move]');

  return function render(scoreboard, youId = null) {
    const { players, turn, lastMove, winners } = scoreboard;

    placeTokens(cells, startZone, players, youId);
    cells.forEach((cell) => cell.classList.remove('is-last-move', 'is-target'));
    if (lastMove) cells.get(lastMove.cardNo)?.classList.add('is-last-move');
    if (turn?.to) cells.get(turn.to)?.classList.add('is-target');

    scoresBody.replaceChildren(
      ...players.map((p) => {
        const isYou = p.playerId === youId;
        const isTurn = turn?.playerId === p.playerId;
        return h(
          'tr',
          {
            className: [isYou && 'you', isTurn && 'is-turn', winners.includes(p.playerId) && 'winner'].filter(Boolean).join(' '),
          },
          h('td', {}, ordinal(p.rank)),
          h(
            'td',
            {},
            h(
              'span',
              { className: 'player-cell' },
              token(p.colour, isYou),
              isYou ? `${p.name} (you)` : p.name,
              isTurn ? h('span', { className: 'turn-badge' }, 'Turn') : null,
            ),
          ),
          h('td', { className: 'num' }, p.position === 0 ? 'Start' : p.position),
          h('td', { className: 'num' }, p.score),
        );
      }),
    );
    if (!players.length) {
      scoresBody.replaceChildren(h('tr', {}, h('td', { colspan: 4, className: 'muted' }, 'No players yet.')));
    }

    if (lastMove) {
      const who = lastMove.playerId === youId ? 'You' : lastMove.name;
      const result = lastMove.correct ? `+${lastMove.points} points` : 'wrong answer, 0 points';
      lastMoveBox.replaceChildren(
        h('strong', {}, 'Last move'),
        `${who} answered card ${lastMove.cardNo}: ${result}, now on ${
          lastMove.positionAfter === 0 ? 'Start' : `space ${lastMove.positionAfter}`
        }.`,
      );
      lastMoveBox.hidden = false;
    } else {
      lastMoveBox.hidden = true;
    }
  };
}

export function winnerText(scoreboard) {
  const names = scoreboard.players.filter((p) => scoreboard.winners.includes(p.playerId)).map((p) => p.name);
  if (!names.length) return 'No points were scored.';
  const top = scoreboard.players[0].score;
  if (names.length === 1) return `Winner: ${names[0]} with ${top} points`;
  return `Joint winners: ${names.join(' and ')} with ${top} points`;
}
