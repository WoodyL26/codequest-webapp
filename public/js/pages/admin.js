import { api } from '../api.js';
import { initSession } from '../session.js';
import { rules } from '../rules.js';
import { clearErrors, showFieldErrors, showFormAlert, validateForm, withBusy } from '../forms.js';
import { h } from '../ui.js';

const q = (sel, root = document) => root.querySelector(sel);
const ROLE = { student: 'Student', teacher: 'Teacher', admin: 'Admin' };
const STATUS = { active: 'Active', pending: 'Pending', deactivated: 'Deactivated' };
const PILL = { active: 'pill--active', pending: 'pill--waiting', deactivated: 'pill--ended' };
const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

let users = [];
let youId = null;
let roleFilter = '';

function flash(message) {
  const box = q('[data-flash]');
  box.hidden = !message;
  box.textContent = message || '';
}

function statusCell(u) {
  let text = STATUS[u.status];
  if (u.status === 'pending') {
    const expiry = u.inviteExpiresAt && new Date(u.inviteExpiresAt);
    text += expiry && expiry > new Date() ? ` (invite until ${DATE.format(expiry)})` : ' (invite expired)';
  }
  return h('span', { className: `status status--${u.status}` }, text);
}

function renderTable() {
  const term = q('#user-search').value.trim().toLowerCase();
  const shown = users.filter(
    (u) => (!roleFilter || u.role === roleFilter) && (u.name.toLowerCase().includes(term) || u.email.includes(term)),
  );
  q('[data-users]').replaceChildren(
    ...shown.map((u) =>
      h(
        'tr',
        {},
        h(
          'td',
          {},
          h('button', { type: 'button', className: 'student-toggle', onClick: () => openEdit(u.id) }, u.name),
          u.id === youId ? h('span', { className: 'student-inactive' }, ' (you)') : null,
          h('div', { className: 'user-email show-sm' }, u.email),
        ),
        h('td', { className: 'user-email hide-sm' }, u.email),
        h('td', {}, ROLE[u.role]),
        h('td', {}, statusCell(u)),
      ),
    ),
  );
  if (!shown.length) {
    q('[data-users]').replaceChildren(h('tr', {}, h('td', { colspan: 4, className: 'muted' }, 'No accounts match.')));
  }
}

async function loadUsers() {
  const data = await api('/api/admin/users');
  users = data.users;
  youId = data.you;
  renderTable();
}

document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    roleFilter = chip.dataset.role;
    document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    renderTable();
  });
});
q('#user-search').addEventListener('input', renderTable);

function showLinkResult(box, result) {
  if (result.emailSent) {
    box.replaceChildren(h('div', { className: 'link-box', role: 'status' }, h('p', {}, h('strong', {}, result.message))));
    return;
  }
  const input = h('input', { type: 'text', readonly: true, value: result.link, 'aria-label': 'One-time link' });
  const copy = h('button', { className: 'btn btn-secondary', type: 'button' }, 'Copy link');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(result.link);
      copy.textContent = 'Copied';
    } catch {
      input.select();
      copy.textContent = 'Press Ctrl+C';
    }
  });
  if (result.copied) {
    box.replaceChildren(
      h('div', { className: 'link-box', role: 'status' }, h('p', {}, h('strong', {}, result.message)), h('div', { className: 'copy-row' }, input, copy)),
    );
    return;
  }
  box.replaceChildren(
    h(
      'div',
      { className: 'link-box link-box--failed', role: 'alert' },
      h('p', {}, h('strong', {}, 'The email could not be sent.')),
      h('p', {}, result.emailError),
      h('div', { className: 'copy-row' }, input, copy),
      h('p', { className: 'small muted' }, 'The link works once and expires in 24 hours. Expired? Send a new one from the account.'),
    ),
  );
}

const createDialog = q('[data-create-dialog]');
const createForm = q('#create-form');

const createSubmit = q('[data-create-submit]', createDialog);
const showCreateAction = () => {
  createSubmit.textContent = createForm.elements.delivery.value === 'copy' ? 'Create and show link' : 'Create and send invite';
};
createForm.querySelectorAll('input[name=delivery]').forEach((r) => r.addEventListener('change', showCreateAction));

q('[data-create]').addEventListener('click', () => {
  createForm.reset();
  showCreateAction();
  clearErrors(createForm);
  q('[data-create-step="form"]', createDialog).hidden = false;
  q('[data-create-step="result"]', createDialog).hidden = true;
  createDialog.showModal();
  createForm.elements.name.focus();
});
createDialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => createDialog.close()));

createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(createForm);
  if (!validateForm(createForm, { name: rules.name, email: rules.email })) return;
  await withBusy(createForm.querySelector('[type=submit]'), 'Creating…', async () => {
    try {
      const result = await api('/api/admin/users', {
        method: 'POST',
        body: {
          name: createForm.elements.name.value,
          email: createForm.elements.email.value,
          role: createForm.elements.role.value,
          delivery: createForm.elements.delivery.value,
        },
      });
      q('[data-result-title]', createDialog).textContent = result.emailSent
        ? 'Invitation sent'
        : `${result.user.name}'s account was created`;
      showLinkResult(q('[data-link-result]', createDialog), result);
      q('[data-create-step="form"]', createDialog).hidden = true;
      q('[data-create-step="result"]', createDialog).hidden = false;
      await loadUsers();
    } catch (err) {
      const { role, delivery, ...fields } = err.fields;
      if (Object.keys(fields).length) showFieldErrors(createForm, fields);
      else showFormAlert(createForm, role || delivery || err.message);
    }
  });
});

const editDialog = q('[data-edit-dialog]');
const editForm = q('#edit-form');
const confirmBox = q('[data-confirm-box]', editDialog);
let editing = null;
let pendingConfirm = null;

function askConfirm(text, yesLabel, action) {
  q('[data-confirm-text]', editDialog).textContent = text;
  q('[data-confirm-yes]', editDialog).textContent = yesLabel;
  pendingConfirm = action;
  confirmBox.hidden = false;
  q('[data-confirm-no]', editDialog).focus();
}
q('[data-confirm-no]', editDialog).addEventListener('click', () => {
  confirmBox.hidden = true;
  pendingConfirm = null;
});
q('[data-confirm-yes]', editDialog).addEventListener('click', async (e) => {
  const action = pendingConfirm;
  confirmBox.hidden = true;
  pendingConfirm = null;
  if (action) await withBusy(e.currentTarget, 'Working…', action);
});

function fillEdit() {
  const u = editing;
  const isSelf = u.id === youId;
  clearErrors(editForm);
  confirmBox.hidden = true;
  q('[data-link-result]', editDialog).replaceChildren();
  editForm.elements.name.value = u.name;
  editForm.elements.email.value = u.email;
  const pill = q('[data-edit-status]', editDialog);
  pill.className = `pill ${PILL[u.status]}`;
  pill.textContent = STATUS[u.status];
  q('[data-edit-role]', editDialog).textContent = `Role: ${ROLE[u.role]}${isSelf ? ' (this is you)' : ''}`;

  const send = q('[data-send-link]', editDialog);
  send.hidden = u.status === 'deactivated';
  send.textContent = u.status === 'pending' ? 'Resend invitation' : 'Send reset link';
  q('[data-copy-link]', editDialog).hidden = u.status !== 'pending';

  const toggle = q('[data-toggle-status]', editDialog);
  toggle.textContent = u.status === 'deactivated' ? 'Activate' : 'Deactivate';
  toggle.className = `btn ${u.status === 'deactivated' ? 'btn-secondary' : 'btn-danger'}`;
  toggle.disabled = isSelf;

  const del = q('[data-delete]', editDialog);
  del.disabled = isSelf;

  const note = q('[data-edit-note]', editDialog);
  const reasons = [];
  if (isSelf) reasons.push('You cannot deactivate or delete your own account.');
  if (u.status === 'pending') reasons.push(`This ${u.role} has not set a password yet, so they cannot log in.`);
  note.hidden = !reasons.length;
  note.textContent = reasons.join(' ');
}

function openEdit(id) {
  editing = users.find((u) => u.id === id);
  fillEdit();
  editDialog.showModal();
}
editDialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => editDialog.close()));

async function saveAccount(changes) {
  const data = await api(`/api/admin/users/${editing.id}`, {
    method: 'PUT',
    body: { name: editing.name, email: editing.email, status: editing.status === 'deactivated' ? 'deactivated' : 'active', ...changes },
  });
  await loadUsers();
  editing = users.find((u) => u.id === editing.id);
  fillEdit();
  return data.message;
}

editForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(editForm);
  if (!validateForm(editForm, { name: rules.name, email: rules.email })) return;
  await withBusy(editForm.querySelector('[type=submit]'), 'Saving…', async () => {
    try {
      flash(await saveAccount({ name: editForm.elements.name.value, email: editForm.elements.email.value }));
      showFormAlert(editForm, 'Saved.', 'success');
    } catch (err) {
      if (Object.keys(err.fields).length) showFieldErrors(editForm, err.fields);
      else showFormAlert(editForm, err.message);
    }
  });
});

q('[data-toggle-status]', editDialog).addEventListener('click', () => {
  const activating = editing.status === 'deactivated';
  const run = async () => {
    try {
      const message = await saveAccount({ status: activating ? 'active' : 'deactivated' });
      flash(message);
      showFormAlert(editForm, message, 'success');
    } catch (err) {
      showFormAlert(editForm, err.message);
    }
  };
  if (activating) return run();
  askConfirm(`Deactivate ${editing.name}? They are logged out now and cannot log in until you activate the account again.`, 'Deactivate', run);
});

function bindLinkButton(selector, busyText, delivery) {
  q(selector, editDialog).addEventListener('click', async (e) => {
    await withBusy(e.currentTarget, busyText, async () => {
      try {
        const result = await api(`/api/admin/users/${editing.id}/send-link`, { method: 'POST', body: { delivery } });
        showLinkResult(q('[data-link-result]', editDialog), result);
        await loadUsers();
        editing = users.find((u) => u.id === editing.id);
      } catch (err) {
        showFormAlert(editForm, err.message);
      }
    });
  });
}
bindLinkButton('[data-send-link]', 'Sending…', 'email');
bindLinkButton('[data-copy-link]', 'Creating link…', 'copy');

q('[data-delete]', editDialog).addEventListener('click', () => {
  const text = editing.hasRecords
    ? `Delete ${editing.name}'s account? This cannot be undone. They can no longer log in and their email is removed, so it can be registered again. Their game records stay, shown under "${editing.name} (deleted)".${editing.role === 'teacher' ? ' Their question sets can no longer be used.' : ''}`
    : `Delete ${editing.name}'s account for good? This cannot be undone.`;
  askConfirm(text, 'Delete account', async () => {
    try {
      const data = await api(`/api/admin/users/${editing.id}`, { method: 'DELETE' });
      editDialog.close();
      flash(data.message);
      await loadUsers();
    } catch (err) {
      showFormAlert(editForm, err.message);
    }
  });
});

async function main() {
  await initSession();
  await loadUsers();
}

main().catch((err) => flash(err.message));
