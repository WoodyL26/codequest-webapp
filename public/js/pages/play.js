import { api } from '../api.js';
import { initSession } from '../session.js';
import { showFormAlert, withBusy } from '../forms.js';
import { h, showView } from '../ui.js';
import { bindScanButton } from '../scanner.js';
import { watchRoom } from '../realtime.js';
import { createTurnTimer, skipMessage } from '../turn-timer.js';

const SPACE_RULES = {
  normal: 'Right answer: +10 points and forward 2. Wrong answer: 0 points, stay on this space.',
  boost: 'Boost space: a right answer earns 15 points and moves you forward 3. Wrong answer: 0 points, stay on this space.',
  bug: 'Bug space: a right answer earns 10 points and moves you forward 2, but a wrong answer sends you back 4.',
};

const answerForm = document.querySelector('#answer-form');
const submitButton = answerForm.querySelector('[type=submit]');
let cardNo = null;
let turnCode = '';
let roomCode = null;
let turnDone = false;
let answering = false;
let pendingEnd = null;
let endTurn = () => {};
let socket = null;
const SKIP_NOTICE_KEY = 'cq.skipNotice';

const scoreboardUrl = () => (roomCode ? `/scoreboard?code=${encodeURIComponent(roomCode)}` : '/lobby');
const q = (sel) => document.querySelector(sel);

function showMessage(title, text, actions = [['See scoreboard', scoreboardUrl()]], tag = null) {
  q('[data-message-title]').textContent = title;
  q('[data-message-text]').textContent = text;
  const tagEl = q('[data-message-tag]');
  tagEl.hidden = !tag;
  tagEl.textContent = tag || '';
  q('[data-message-actions]').replaceChildren(
    ...actions.map(([label, href], i) => h('a', { className: `btn ${i === 0 ? 'btn-primary' : 'btn-secondary'}`, href }, label)),
  );
  showView('message');
}

function showQuestion(data) {
  const { question, spaceType } = data;
  document.title = `Card ${cardNo} - CodeQuest`;
  q('[data-card-title]').textContent = `Card ${cardNo}`;
  const badge = q('[data-space-badge]');
  badge.className = `space-badge space-badge--${spaceType}`;
  badge.textContent = spaceType === 'boost' ? 'Boost' : spaceType === 'bug' ? 'Bug' : '';
  q('[data-space-rule]').textContent = SPACE_RULES[spaceType];
  q('[data-question-text]').textContent = question.text;

  const codeBlock = q('[data-code]');
  codeBlock.hidden = !question.code;
  codeBlock.querySelector('code').textContent = question.code || '';

  q('[data-options]').replaceChildren(
    ...Object.entries(question.options).map(([letter, text]) =>
      h(
        'label',
        { className: 'option' },
        h('input', { type: 'radio', name: 'option', value: letter }),
        h('span', { className: 'option-letter', 'aria-hidden': 'true' }, letter),
        h('span', { className: 'option-text' }, h('span', { className: 'visually-hidden' }, `${letter}: `), text),
      ),
    ),
  );
  showView('question');
  startTurnWatch(data);
}

function startTurnWatch(data) {
  const overtimeNote = q('[data-overtime]');
  const timer = createTurnTimer(q('[data-turn-timer]'), {
    onTick: ({ overtime }) => {
      overtimeNote.hidden = !(overtime > 0);
    },
  });
  timer.set(data.turn);

  endTurn = (scoreboard, skipped) => {
    const ended = scoreboard.room.status !== 'active';
    turnDone = true;
    timer.set(null);
    socket?.disconnect();
    const text = ended
      ? 'The game has ended.'
      : skipped?.playerId === data.you
        ? skipMessage(skipped)
        : 'Your turn has ended.';
    if (!ended) {
      try {
        sessionStorage.setItem(SKIP_NOTICE_KEY, text);
      } catch {
      }
    }
    showMessage(ended ? 'Game over' : 'Your turn was skipped', `${text} Going back to the board…`, [['Back to the board now', scoreboardUrl()]]);
    setTimeout(() => location.replace(scoreboardUrl()), 4000);
  };

  socket = watchRoom(roomCode, {
    onUpdate: (scoreboard, { skipped }) => {
      if (turnDone) return;
      if (scoreboard.room.status === 'active' && scoreboard.turn?.number === data.turn.number) {
        timer.set(scoreboard.turn);
        return;
      }
      if (answering) pendingEnd = { scoreboard, skipped };
      else endTurn(scoreboard, skipped);
    },
  });
}

answerForm.addEventListener('change', () => {
  submitButton.disabled = !answerForm.querySelector('input[name=option]:checked');
});

answerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const choice = answerForm.querySelector('input[name=option]:checked');
  if (!choice) return showFormAlert(answerForm, 'Choose one answer first.');

  answering = true;
  await withBusy(submitButton, 'Checking…', async () => {
    try {
      const result = await api('/api/answers', { method: 'POST', body: { cardNo, option: choice.value, code: turnCode } });
      turnDone = true;
      socket?.disconnect();
      showResult(result);
    } catch (err) {
      if (pendingEnd) return;
      const saved = err.status === 0 || err.status === 409 ? await savedAnswer() : null;
      if (saved) {
        turnDone = true;
        socket?.disconnect();
        showResult(saved);
      } else if (err.status === 409) showMessage(`Card ${cardNo}`, err.message);
      else showFormAlert(answerForm, err.message);
    } finally {
      answering = false;
    }
  });
  if (!turnDone && pendingEnd) endTurn(pendingEnd.scoreboard, pendingEnd.skipped);
});

function moveMessage(from, to) {
  const moved = to - from;
  let text = 'Stay on this space';
  if (moved > 0) text = `Move forward ${moved} space${moved === 1 ? '' : 's'}`;
  if (moved < 0) text = `Move back ${-moved} space${moved === -1 ? '' : 's'}`;
  if (to === 0 && moved < 0) text += ' (back to Start)';
  if (to === 30) text = moved > 0 ? `${text} to Finish` : 'You reached Finish';
  return text;
}

async function savedAnswer() {
  try {
    const code = encodeURIComponent(roomCode);
    const [{ answers }, board] = await Promise.all([
      api(`/api/users/me/games/${code}/answers`),
      api(`/api/games/${code}/scores`),
    ]);
    const a = answers.find((x) => x.cardNo === cardNo);
    if (!a) return null;
    const me = board.players.find((p) => p.playerId === board.you);
    return {
      correct: a.correct,
      points: a.points,
      score: me ? me.score : a.points,
      spaceType: a.spaceType,
      correctOption: a.correctOption,
      correctText: a.question.options[a.correctOption],
      explanation: a.explanation,
      move: { from: cardNo, to: a.to, message: moveMessage(cardNo, a.to) },
      gameOver: a.to === 30,
    };
  } catch (err) {
    console.warn('Could not load the saved answer:', err.message);
    return null;
  }
}

function showResult(r) {
  const banner = q('[data-result-banner]');
  banner.className = `result-banner result-banner--${r.correct ? 'correct' : 'wrong'}`;
  q('[data-result-title]').textContent = r.correct ? 'Correct!' : 'Not quite';
  q('[data-result-points]').textContent =
    `${r.correct ? `+${r.points}` : '0'} points${r.spaceType === 'boost' && r.correct ? ' (Boost)' : ''}. Total: ${r.score}`;

  q('[data-move]').textContent = r.move.message;
  q('[data-move-detail]').textContent = r.gameOver
    ? 'You reached Finish. The game is over!'
    : r.move.to === r.move.from
      ? `Leave your token on space ${r.move.from}.`
      : `Move your token from space ${r.move.from} to ${r.move.to === 0 ? 'Start' : `space ${r.move.to}`}.`;

  const key = q('[data-answer-key]');
  key.hidden = r.correct;
  key.textContent = r.correct ? '' : `Correct answer: ${r.correctOption}. ${r.correctText}`;
  q('[data-explanation]').textContent = r.explanation;
  q('[data-scoreboard-link]').href = scoreboardUrl();
  showView('result');
}

async function stayOnSpace(data, title, text) {
  try {
    const result = await api(`/api/games/${roomCode}/position`, { method: 'PUT', body: { cardNo, code: turnCode } });
    showMessage(title, result.gameOver ? `${text} You reached Finish. The game is over!` : text, undefined, `Card ${cardNo}`);
  } catch (err) {
    showMessage(
      'Your turn did not finish',
      `${err.message} Try again, or ask your teacher to skip your turn.`,
      [
        ['Try again', location.href],
        ['See scoreboard', scoreboardUrl()],
      ],
      `Card ${cardNo}`,
    );
  }
}

async function main() {
  await initSession();
  const raw = new URLSearchParams(location.search).get('card');

  if (raw === null) {
    showView('scan');
    bindScanButton(q('[data-scan]'));
    return;
  }

  cardNo = Number(raw);
  turnCode = new URLSearchParams(location.search).get('code') || '';
  if (!Number.isInteger(cardNo) || cardNo < 1 || cardNo > 30) {
    showMessage('That card number is not valid', 'Card numbers go from 1 to 30.', [['Type a card number', '/play']]);
    return;
  }

  let data;
  try {
    data = await api(`/api/questions/${cardNo}?code=${encodeURIComponent(turnCode)}`);
  } catch (err) {
    showMessage(`Card ${cardNo}`, err.message, [
      ['Go to my game', '/lobby'],
      ['Scan a different card', '/play'],
    ]);
    return;
  }
  roomCode = data.room.code;

  if (data.state === 'question') return showQuestion(data);
  if (data.state === 'answered') {
    return stayOnSpace(data, 'Already answered', `You answered card ${cardNo} earlier in this game. Stay on space ${cardNo}; your turn ends.`);
  }
  return stayOnSpace(data, 'No question on this card', `Card ${cardNo} has no question right now. Stay on space ${cardNo}; your turn ends.`);
}

main().catch((err) => showMessage('Something went wrong', err.message, [['Try again', location.href]]));
