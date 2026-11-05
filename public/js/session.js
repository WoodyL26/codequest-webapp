import { api, ApiError } from './api.js';
import { h } from './ui.js';
import './nav-buttons.js';

const ROLE = { student: 'Student', teacher: 'Teacher', admin: 'Admin' };

const MENU = {
  student: [
    { href: '/lobby', label: 'Play', hint: 'Join a game, or go back to yours', also: ['/scoreboard', '/play'] },
    { href: '/history', label: 'My game history', hint: 'Every game you have played' },
  ],
  teacher: [
    { href: '/teacher', label: 'Dashboard', hint: 'Create and start game rooms', also: ['/teacher/rooms/'] },
    { href: '/teacher/history', label: 'Game history', hint: "Past games and each student's score" },
    { href: '/teacher/questions', label: 'Questions', hint: 'Question sets and the question on each card' },
  ],
  admin: [{ href: '/admin', label: 'User accounts', hint: 'Create users, edit and deactivate accounts' }],
};
const ACCOUNT = { href: '/account', label: 'My account', hint: 'Name, email and password' };

function isCurrent(item) {
  const path = location.pathname;
  return path === item.href || (item.also || []).some((p) => path === p || (p.endsWith('/') && path.startsWith(p)));
}

function buildMenu(user) {
  const items = [...(MENU[user.role] || []), ACCOUNT];
  const close = h('button', { className: 'btn btn-quiet', type: 'button', 'aria-label': 'Close menu' }, 'Close');
  const menu = h(
    'dialog',
    { className: 'side-menu', id: 'side-menu', 'aria-label': 'Menu' },
    h(
      'div',
      { className: 'side-menu-inner' },
      h(
        'div',
        { className: 'side-menu-head' },
        h('div', {}, h('strong', { dataset: { userName: '' } }, user.name), h('br'), h('span', { className: 'muted small' }, ROLE[user.role])),
        close,
      ),
      h(
        'nav',
        { 'aria-label': 'Main' },
        h(
          'ul',
          { className: 'side-menu-links' },
          items.map((item) =>
            h(
              'li',
              {},
              h(
                'a',
                { href: item.href, 'aria-current': isCurrent(item) ? 'page' : null },
                h('span', { className: 'side-menu-label' }, item.label),
                h('span', { className: 'side-menu-hint' }, item.hint),
              ),
            ),
          ),
        ),
      ),
      h('button', { className: 'btn btn-secondary btn-block side-menu-logout', type: 'button', dataset: { logout: '' } }, 'Log out'),
    ),
  );
  document.body.append(menu);

  const buttons = document.querySelectorAll('[data-menu]');
  const setExpanded = (open) => buttons.forEach((b) => b.setAttribute('aria-expanded', String(open)));
  buttons.forEach((button) =>
    button.addEventListener('click', () => {
      menu.showModal();
      setExpanded(true);
    }),
  );
  close.addEventListener('click', () => menu.close());
  menu.addEventListener('click', (event) => {
    if (event.target === menu) menu.close();
  });
  menu.addEventListener('close', () => setExpanded(false));
}

export async function initSession() {
  let user;
  try {
    ({ user } = await api('/api/auth/me'));
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
      return new Promise(() => {});
    }
    throw err;
  }

  buildMenu(user);
  document.querySelectorAll('[data-user-name]').forEach((el) => (el.textContent = user.name));

  document.querySelectorAll('[data-logout]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api('/api/auth/logout', { method: 'POST' });
        location.href = '/login';
      } catch (err) {
        if (err.status === 401) {
          location.href = '/login';
          return;
        }
        button.disabled = false;
        button.textContent = 'Log out failed. Try again';
      }
    });
  });

  return user;
}
