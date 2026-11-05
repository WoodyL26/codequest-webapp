import { api } from '../api.js';
import { initSession } from '../session.js';
import { clearErrors, showFieldErrors, showFormAlert, withBusy } from '../forms.js';
import { loadBoard } from '../track.js';
import { LEVEL_TEXT, h, levelBadge } from '../ui.js';

const LETTERS = ['A', 'B', 'C', 'D'];
const SPACE_TEXT = {
  normal: 'Normal space: right +10 points, forward 2; wrong 0 points, stay.',
  boost: 'Boost space: right +15 points, forward 3; wrong 0 points, stay.',
  bug: 'Bug space: right +10 points, forward 2; wrong back 4.',
};

const q = (sel) => document.querySelector(sel);
const form = q('#question-form');
const deleteDialog = q('[data-delete-dialog]');
const setDialog = q('[data-set-dialog]');
const setForm = q('#set-form');

let sets = [];
let set = null;
let spaces = [];
let active = new Map();
let archived = [];
let editing = null;
let dirty = false;
let filter = 'all';
let confirmAction = null;

const canEdit = () => set.editable && !set.openRooms.length;
const questionsUrl = (cardNo = '') => `/api/question-sets/${set.id}/questions${cardNo ? `/${cardNo}` : ''}`;

function codePreview(question) {
  const lines = (question.code || '').split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => /^(if|elif|for|while)\b/.test(line)) || lines[0] || '';
}

function shown({ spaceNo, type }) {
  const question = active.get(spaceNo);
  if (filter === 'boost' || filter === 'bug') return type === filter;
  if (filter === 'empty') return !question;
  if (filter === 'hard') return Boolean(question?.answers) && question.correctAnswers / question.answers < 0.5;
  return true;
}

function statsText(question) {
  if (!question.answers) return [h('span', {}, 'Not answered yet')];
  const pct = Math.round((question.correctAnswers / question.answers) * 100);
  const times = `${question.answers} answer${question.answers === 1 ? '' : 's'}`;
  return [`${times}, `, h('span', { className: pct < 50 ? 'hard' : '' }, `${pct}% right`)];
}

function renderList() {
  const cards = spaces.filter(shown);
  q('[data-cards]').replaceChildren(
    ...cards.map(({ spaceNo, type }) => {
      const question = active.get(spaceNo);
      const current = editing?.cardNo === spaceNo;
      const preview = question ? codePreview(question) : '';
      return h(
        'li',
        {},
        h(
          'button',
          {
            type: 'button',
            className: 'card-item',
            'aria-current': current ? 'true' : null,
            onClick: () => (question ? openEdit(spaceNo) : openAdd(spaceNo)),
          },
          h('span', { className: `card-no card-no--${type}`, title: type === 'normal' ? null : `${type} space` }, spaceNo),
          preview
            ? h('code', { className: 'card-text card-code', title: question.text }, preview)
            : h(
                'span',
                { className: `card-text${question ? '' : ' card-text--empty'}` },
                question ? question.text : 'No question yet',
              ),
          h('span', { className: 'card-stats' }, question ? statsText(question) : canEdit() ? 'Add a question' : ''),
        ),
      );
    }),
  );
  if (!cards.length) {
    q('[data-cards]').replaceChildren(h('li', { className: 'muted small card-list-empty' }, 'No cards match this filter.'));
  }

  const count = active.size;
  q('[data-summary]').textContent =
    count === 30
      ? `All 30 cards in ${set.name} have a question.`
      : `${count} of 30 cards in ${set.name} have a question. ${30 - count} empty.`;
  q('[data-add-next]').hidden = !canEdit() || count === 30;

  const box = q('[data-archived]');
  box.hidden = archived.length === 0;
  q('[data-archived-title]').textContent = `Archived questions (${archived.length})`;
  q('[data-archived-list]').replaceChildren(
    ...archived.map((a) =>
      h(
        'li',
        {},
        h('strong', {}, `Card ${a.cardNo}: `),
        a.text,
        h('br'),
        h('span', { className: 'card-stats' }, statsText(a)),
      ),
    ),
  );
}

async function loadQuestions() {
  const data = await api(questionsUrl());
  set = data.set;
  sets = sets.map((s) => (s.id === set.id ? set : s));
  active = new Map(data.questions.filter((x) => !x.archived).map((x) => [x.cardNo, x]));
  archived = data.questions.filter((x) => x.archived);
  renderSetBar();
  renderList();
}

function setOptionText(s) {
  const parts = [LEVEL_TEXT[s.level], s.builtIn ? 'built in' : null, s.complete ? null : `${s.questionCount}/30 cards`];
  return `${s.name} (${parts.filter(Boolean).join(', ')})`;
}

function renderSetBar() {
  q('[data-set-select]').replaceChildren(
    ...sets.map((s) => h('option', { value: s.id, selected: s.id === set.id }, setOptionText(s))),
  );
  q('[data-set-meta]').replaceChildren(
    levelBadge(set.level),
    h(
      'span',
      { className: set.complete ? 'set-ready' : 'set-short' },
      set.complete ? 'Ready to play' : `${30 - set.questionCount} card${30 - set.questionCount === 1 ? '' : 's'} to go before it can be played`,
    ),
  );
  q('[data-cards-hint]').textContent = canEdit()
    ? 'One question per board space (card 7 is the question for space 7). Pick a card to edit it, or an empty card to add one.'
    : 'One question per board space (card 7 is the question for space 7). Pick a card to see its question.';
  q('[data-editor-empty]').textContent = canEdit()
    ? 'Pick a card on the left to edit its question, or press Add question.'
    : 'Pick a card on the left to see its question.';
  q('[data-edit-set]').hidden = !set.editable;
  q('[data-delete-set]').hidden = !set.editable;
  q('[data-delete-set]').disabled = set.openRooms.length > 0;

  const note = q('[data-set-note]');
  const rooms = set.openRooms.join(', ');
  note.textContent = set.builtIn
    ? `${set.name} is built in: every teacher can play it, but nobody can change it. Copy it to make a version you can edit.`
    : set.openRooms.length
      ? `${rooms} ${set.openRooms.length > 1 ? 'are' : 'is'} using this set, so its questions can't be changed until ${set.openRooms.length > 1 ? 'those games end' : 'that game ends'} or you close the room.`
      : set.complete
        ? ''
        : 'A set can be played once all 30 cards have a question. Pick an empty card to add one.';
  note.hidden = !note.textContent;
}

async function chooseSet(id) {
  if (!confirmDiscard()) {
    q('[data-set-select]').value = set.id;
    return;
  }
  set = sets.find((s) => s.id === id) || sets[0];
  history.replaceState(null, '', `?set=${set.id}`);
  dirty = false;
  editing = null;
  await loadQuestions();
  closeEditor();
}

async function loadSets() {
  ({ sets } = await api('/api/question-sets'));
}

q('[data-set-select]').addEventListener('change', (event) => {
  chooseSet(Number(event.target.value)).catch((err) => flash(err.message, true));
});

let setDialogMode = 'new';
function openSetDialog(mode) {
  if (mode !== 'edit' && !confirmDiscard()) return;
  setDialogMode = mode;
  clearErrors(setForm);
  const copyName = `${set.name} copy`.slice(0, 40);
  const values = { new: { name: '', level: 'medium' }, copy: { name: copyName, level: set.level }, edit: set }[mode];
  setForm.elements.name.value = values.name;
  setForm.querySelectorAll('input[name=level]').forEach((r) => (r.checked = r.value === values.level));
  q('[data-set-dialog-title]').textContent = { new: 'New question set', copy: `Copy ${set.name}`, edit: `Edit ${set.name}` }[mode];
  q('[data-set-dialog-text]').textContent = {
    new: 'An empty set: add a question to each of the 30 cards, then choose it when you create a game room.',
    copy: `Starts with all ${set.questionCount} of ${set.name}'s questions. Change any card to make it your own.`,
    edit: 'The questions stay the same.',
  }[mode];
  q('[data-save-set]').textContent = { new: 'Create set', copy: 'Copy set', edit: 'Save' }[mode];
  setDialog.showModal();
}

q('[data-new-set]').addEventListener('click', () => openSetDialog('new'));
q('[data-copy-set]').addEventListener('click', () => openSetDialog('copy'));
q('[data-edit-set]').addEventListener('click', () => openSetDialog('edit'));
setDialog.querySelector('[data-cancel]').addEventListener('click', () => setDialog.close());

setForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(setForm);
  const body = {
    name: setForm.elements.name.value.trim(),
    level: setForm.querySelector('input[name=level]:checked')?.value || '',
  };
  if (!body.name) return showFieldErrors(setForm, { name: 'Enter a name, like Loops practice.' });
  if (setDialogMode === 'copy') body.copyFrom = set.id;

  await withBusy(q('[data-save-set]'), 'Saving…', async () => {
    try {
      const data =
        setDialogMode === 'edit'
          ? await api(`/api/question-sets/${set.id}`, { method: 'PUT', body })
          : await api('/api/question-sets', { method: 'POST', body });
      setDialog.close();
      await loadSets();
      dirty = false;
      await chooseSet(data.set.id);
      flash(data.message);
    } catch (err) {
      const { level, ...fields } = err.fields;
      if (level) q('#level-error').textContent = level;
      if (Object.keys(fields).length) showFieldErrors(setForm, fields);
      else if (!level) showFormAlert(setForm, err.message);
    }
  });
});

q('[data-delete-set]').addEventListener('click', () => {
  const doomed = set;
  openConfirm({
    title: `Delete ${doomed.name}?`,
    text: `Its ${doomed.questionCount} question${doomed.questionCount === 1 ? '' : 's'} go with it. Games already played with this set keep their answers in Game history.`,
    button: 'Delete set',
    action: async () => {
      const data = await api(`/api/question-sets/${doomed.id}`, { method: 'DELETE' });
      await loadSets();
      dirty = false;
      await chooseSet(sets[0].id);
      flash(data.message);
    },
  });
});

function confirmDiscard() {
  return !dirty || window.confirm('You have unsaved changes. Discard them?');
}

function fillForm(values) {
  form.elements.cardNo.value = values.cardNo ?? '';
  form.elements.text.value = values.text ?? '';
  form.elements.code.value = values.code ?? '';
  for (const l of LETTERS) form.elements[`option${l}`].value = values.options?.[l] ?? '';
  form.querySelectorAll('input[name=correct]').forEach((r) => (r.checked = r.value === values.correct));
  form.elements.explanation.value = values.explanation ?? '';
  updateSpaceHint();
}

function showEditor(title) {
  clearErrors(form);
  const editable = canEdit();
  q('[data-editor-title]').textContent = title;
  q('[data-editor-empty]').hidden = true;
  q('[data-form-fields]').disabled = !editable;
  q('[data-save]').hidden = !editable;
  q('[data-cancel-edit]').textContent = editable ? 'Cancel' : 'Close';
  form.hidden = false;
  dirty = false;
  renderList();
  if (window.matchMedia('(max-width: 899px)').matches) q('[data-editor]').scrollIntoView({ behavior: 'smooth' });
  if (editable) form.elements.text.focus({ preventScroll: true });
}

function openAdd(cardNo) {
  if (!canEdit() || !confirmDiscard()) return;
  editing = { mode: 'add', cardNo };
  fillForm({ cardNo });
  q('[data-save]').textContent = 'Add question';
  q('[data-delete]').hidden = true;
  q('[data-version-note]').hidden = true;
  showEditor(cardNo ? `Add a question to card ${cardNo}` : 'Add a question');
}

function openEdit(cardNo) {
  if (!confirmDiscard()) return;
  const question = active.get(cardNo);
  editing = { mode: 'edit', cardNo };
  fillForm(question);
  q('[data-save]').textContent = 'Save changes';
  q('[data-delete]').hidden = !canEdit();
  const note = q('[data-version-note]');
  note.hidden = !question.answers || !canEdit();
  note.textContent = question.answers
    ? `Students have answered this question ${question.answers} time${question.answers === 1 ? '' : 's'}. Saving keeps that version archived (so their scores stay accurate) and makes your edit the new question for this card.`
    : '';
  showEditor(canEdit() ? `Edit card ${cardNo}` : `Card ${cardNo}`);
}

function closeEditor() {
  editing = null;
  dirty = false;
  form.hidden = true;
  q('[data-editor-empty]').hidden = false;
  q('[data-editor-title]').textContent = 'Choose a card';
  renderList();
}

function updateSpaceHint() {
  const n = Number(form.elements.cardNo.value);
  const space = spaces[n - 1];
  q('[data-space-hint]').textContent = space ? SPACE_TEXT[space.type] : '';
}

function flash(message, isError = false) {
  const box = q('[data-flash]');
  box.hidden = false;
  box.textContent = message;
  box.className = `form-alert${isError ? '' : ' form-alert--success'}`;
}

function readForm() {
  const e = form.elements;
  const values = {
    cardNo: Number(e.cardNo.value),
    text: e.text.value.trim(),
    code: e.code.value,
    options: Object.fromEntries(LETTERS.map((l) => [l, e[`option${l}`].value.trim()])),
    correct: form.querySelector('input[name=correct]:checked')?.value || '',
    explanation: e.explanation.value.trim(),
  };
  const errors = {};
  if (!Number.isInteger(values.cardNo) || values.cardNo < 1 || values.cardNo > 30) {
    errors.cardNo = 'Choose a card number from 1 to 30.';
  } else if (active.has(values.cardNo) && values.cardNo !== (editing.mode === 'edit' ? editing.cardNo : null)) {
    errors.cardNo = `Card ${values.cardNo} already has a question. Edit that one, or choose another card.`;
  }
  if (!values.text) errors.text = 'Enter the question.';
  const seen = new Map();
  for (const l of LETTERS) {
    const v = values.options[l];
    if (!v) errors[`option${l}`] = `Enter option ${l}.`;
    else if (seen.has(v)) errors[`option${l}`] = `Option ${l} is the same as option ${seen.get(v)}. All four options must be different.`;
    else seen.set(v, l);
  }
  if (!values.correct) errors.correct = 'Choose which option is correct.';
  if (!values.explanation) errors.explanation = 'Explain the answer: students see this after answering.';
  return { values, errors };
}

form.addEventListener('input', (event) => {
  dirty = true;
  if (event.target.name === 'cardNo') updateSpaceHint();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  const { values, errors } = readForm();
  if (Object.keys(errors).length) {
    if (errors.correct) {
      q('#correct-error').textContent = errors.correct;
      delete errors.correct;
    }
    showFieldErrors(form, errors);
    return;
  }

  await withBusy(q('[data-save]'), 'Saving…', async () => {
    try {
      const data =
        editing.mode === 'add'
          ? await api(questionsUrl(), { method: 'POST', body: values })
          : await api(questionsUrl(editing.cardNo), { method: 'PUT', body: values });
      flash(data.message);
      dirty = false;
      await loadQuestions();
      openEdit(values.cardNo);
    } catch (err) {
      if (Object.keys(err.fields).length) {
        const { correct, ...fields } = err.fields;
        if (correct) q('#correct-error').textContent = correct;
        showFieldErrors(form, fields);
      } else {
        showFormAlert(form, err.message);
      }
    }
  });
});

document.querySelectorAll('[data-filter]').forEach((chip) => {
  chip.addEventListener('click', () => {
    filter = chip.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    renderList();
  });
});

q('[data-cancel-edit]').addEventListener('click', () => {
  if (confirmDiscard()) closeEditor();
});

q('[data-add-next]').addEventListener('click', () => {
  const free = spaces.find((s) => !active.has(s.spaceNo));
  if (!free) return flash('All 30 cards have a question. Edit a card, or delete its question first.');
  openAdd(free.spaceNo);
});

let escapeTab = false;
form.elements.code.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    escapeTab = true;
    return;
  }
  if (event.key === 'Tab' && !event.shiftKey && !escapeTab) {
    event.preventDefault();
    const box = event.target;
    const { selectionStart: start, selectionEnd: end } = box;
    box.setRangeText('    ', start, end, 'end');
    dirty = true;
    return;
  }
  escapeTab = false;
});

function openConfirm({ title, text, button, action }) {
  q('[data-delete-title]').textContent = title;
  q('[data-delete-text]').textContent = text;
  deleteDialog.querySelector('[data-confirm]').textContent = button;
  confirmAction = action;
  deleteDialog.showModal();
}

q('[data-delete]').addEventListener('click', () => {
  const { cardNo } = editing;
  const question = active.get(cardNo);
  const archive = question.answers > 0;
  openConfirm({
    title: archive ? `Archive card ${cardNo}'s question?` : `Delete card ${cardNo}'s question?`,
    text: archive
      ? `Students have answered it ${question.answers} time${question.answers === 1 ? '' : 's'}, so it will be archived, not deleted, to keep their scores. Card ${cardNo} will have no question until you add one.`
      : `This deletes it for good. Card ${cardNo} will have no question until you add one, and the set can't be played until then.`,
    button: archive ? 'Archive' : 'Delete',
    action: async () => {
      const data = await api(questionsUrl(cardNo), { method: 'DELETE' });
      dirty = false;
      await loadQuestions();
      closeEditor();
      flash(data.message);
    },
  });
});
deleteDialog.querySelector('[data-cancel]').addEventListener('click', () => deleteDialog.close());
deleteDialog.querySelector('[data-confirm]').addEventListener('click', async (event) => {
  await withBusy(event.currentTarget, 'Working…', async () => {
    try {
      await confirmAction();
    } catch (err) {
      flash(err.message, true);
    }
    deleteDialog.close();
  });
});

window.addEventListener('beforeunload', (event) => {
  if (dirty) event.preventDefault();
});

async function main() {
  await initSession();
  spaces = await loadBoard();
  await loadSets();
  const params = new URLSearchParams(location.search);
  const wanted = params.get('set');
  set = sets.find((s) => s.id === Number(wanted)) || sets[0];
  await loadQuestions();
  if (wanted && set.id !== Number(wanted)) {
    history.replaceState(null, '', `?set=${set.id}`);
    flash(`That question set no longer exists or isn't yours, so ${set.name} is shown instead.`, true);
  }
  const card = Number(params.get('card'));
  if (card >= 1 && card <= 30) (active.has(card) ? openEdit : openAdd)(card);
}

main().catch((err) => flash(err.message, true));
