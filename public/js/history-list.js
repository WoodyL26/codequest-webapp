import { h, ordinal, setTag } from './ui.js';
import { myAnswers, reviewToggle } from './answer-review.js';

const DATE = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function renderGames(list, games) {
  list.replaceChildren(
    ...games.map((g) => {
      const playing = g.status === 'active';
      const review = g.answered ? reviewToggle(myAnswers(g.code)) : null;
      return h(
        'li',
        {},
        h(
          'span',
          { className: `place-badge${g.place === 1 && g.score > 0 && !playing ? ' place-badge--first' : ''}`, 'aria-hidden': 'true' },
          playing ? '…' : ordinal(g.place),
        ),
        h(
          'span',
          {},
          h('strong', {}, playing ? `${g.label} (playing now)` : `${ordinal(g.place)} of ${g.players} on ${g.label}`),
          h('br'),
          h(
            'span',
            { className: 'game-meta' },
            `${DATE.format(new Date(g.startedAt))}. ${g.correct} of ${g.answered} answers right${g.endReason === 'teacher' ? '. Ended early' : ''}.`,
          ),
          h('span', { className: 'game-set' }, setTag(g.questionSet)),
          h(
            'span',
            { className: 'game-actions' },
            h(
              'button',
              { className: 'btn btn-quiet game-link', type: 'button', dataset: { href: `/scoreboard?code=${encodeURIComponent(g.code)}` } },
              playing ? 'Back to this game' : 'View board and scores',
            ),
            review?.button,
          ),
        ),
        h('span', { className: 'game-points' }, `${g.score} pts`),
        review?.panel,
      );
    }),
  );
}
