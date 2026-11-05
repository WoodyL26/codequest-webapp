import { api } from './api.js';
import { h, token } from './ui.js';

const SPACE_NAME = { boost: 'Boost', bug: 'Bug' };
const where = (n) => (n === 0 ? 'Start' : `space ${n}`);

function answerItem(a) {
  return h(
    'li',
    { className: `review-item ${a.correct ? 'review-item--right' : 'review-item--wrong'}` },
    h(
      'p',
      { className: 'review-head' },
      h('strong', {}, `Card ${a.cardNo}`),
      SPACE_NAME[a.spaceType] ? h('span', { className: `space-badge space-badge--${a.spaceType}` }, SPACE_NAME[a.spaceType]) : null,
      h(
        'span',
        { className: 'review-result' },
        a.correct ? `✓ Right, +${a.points} points` : `✗ Wrong, chose ${a.chosen}`,
        `, then on ${where(a.to)}`,
      ),
    ),
    h('p', { className: 'review-question' }, a.question.text),
    a.question.code ? h('pre', { className: 'code-block' }, h('code', {}, a.question.code)) : null,
    h(
      'ol',
      { className: 'live-options' },
      Object.entries(a.question.options).map(([letter, text]) => {
        const isCorrect = letter === a.correctOption;
        const isChosen = letter === a.chosen;
        const note = isCorrect ? (isChosen ? ' (your answer, correct)' : ' (correct answer)') : isChosen ? ' (chosen, wrong)' : '';
        return h(
          'li',
          { className: ['live-option', isCorrect && 'is-correct', isChosen && !isCorrect && 'is-wrong'].filter(Boolean).join(' ') },
          h('span', { className: 'option-letter', 'aria-hidden': 'true' }, letter),
          h('span', { className: 'option-text' }, h('span', { className: 'visually-hidden' }, `${letter}: `), text, h('span', { className: 'visually-hidden' }, note)),
        );
      }),
    ),
    h('p', { className: 'review-why' }, h('strong', {}, a.correct ? 'Why: ' : `Why the answer is ${a.correctOption}: `), a.explanation),
  );
}

export function answerList(answers, { scroll = false, label = 'Answers' } = {}) {
  if (!answers.length) return h('p', { className: 'muted small m-0' }, 'No cards answered in this game.');
  const right = answers.filter((a) => a.correct).length;
  return h(
    'div',
    { className: 'review' },
    h('p', { className: 'muted small review-summary' }, `${right} of ${answers.length} answers right. Wrong answers show the explanation in red.`),
    h(
      'ol',
      {
        className: `review-list${scroll ? ' review-list--scroll' : ''}`,
        tabindex: scroll ? '0' : null,
        'aria-label': scroll ? label : null,
      },
      answers.map(answerItem),
    ),
  );
}

export function reviewToggle(load, label = 'Review answers') {
  const panel = h('div', { className: 'review-panel', hidden: true });
  const button = h('button', { className: 'btn btn-quiet review-toggle', type: 'button', 'aria-expanded': 'false' }, label);
  let loaded = false;
  button.addEventListener('click', async () => {
    const open = panel.hidden;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Hide answers' : label;
    if (!open || loaded) return;
    panel.replaceChildren(h('p', { className: 'muted small m-0' }, 'Loading answers…'));
    try {
      panel.replaceChildren(await load());
      loaded = true;
    } catch (err) {
      panel.replaceChildren(h('p', { className: 'form-alert' }, err.message));
    }
  });
  return { button, panel };
}

export function myAnswers(code) {
  return async () => answerList((await api(`/api/users/me/games/${encodeURIComponent(code)}/answers`)).answers);
}

export function roomAnswers(code) {
  return async () => {
    const { players } = await api(`/api/games/${encodeURIComponent(code)}/answers`);
    if (!players.length) return h('p', { className: 'muted small m-0' }, 'Nobody played in this room.');

    const shown = h('section', { className: 'review-player', 'aria-live': 'polite' });
    const show = (i) => {
      const { player, answers } = players[i];
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      shown.setAttribute('aria-label', `${player.name}'s answers`);
      shown.replaceChildren(
        h('h3', { className: 'review-player-name' }, token(player.colour), player.name),
        answerList(answers, { scroll: true, label: `${player.name}'s answers (scrollable)` }),
      );
    };
    const buttons = players.map(({ player, answers }, i) => {
      const right = answers.filter((a) => a.correct).length;
      return h(
        'button',
        { className: 'chip review-chip', type: 'button', 'aria-pressed': 'false', onClick: () => show(i) },
        token(player.colour),
        player.name,
        h('span', { className: 'review-chip-score' }, `${right}/${answers.length}`),
      );
    });
    show(0);
    return h(
      'div',
      { className: 'review-players' },
      h('div', { className: 'chip-row', role: 'group', 'aria-label': 'Choose a student' }, buttons),
      shown,
    );
  };
}
