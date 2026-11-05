export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function showView(name) {
  document.querySelectorAll('[data-view]').forEach((section) => {
    section.hidden = section.dataset.view !== name;
  });
  const shown = document.querySelector(`[data-view="${name}"]`);
  const heading = shown?.querySelector('h1, h2');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo({ top: 0 });
}

export function token(colour, isYou = false) {
  return h('span', { className: `token token--${colour}${isYou ? ' token--you' : ''}`, 'aria-hidden': 'true' });
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function showPageError(message) {
  let box = document.querySelector('[data-page-error]');
  if (!box) {
    box = h('div', { className: 'form-alert', role: 'alert' });
    document.querySelector('main')?.prepend(box);
  }
  box.hidden = false;
  box.replaceChildren(
    `${message} `,
    h('button', { className: 'btn btn-quiet', type: 'button', onClick: () => location.reload() }, 'Reload'),
  );
}

export const STATUS_TEXT = { waiting: 'Waiting', active: 'Playing', ended: 'Ended' };

export const LEVEL_TEXT = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function levelBadge(level) {
  const bars = { easy: 1, medium: 2, hard: 3 }[level] || 0;
  return h(
    'span',
    { className: `level-badge level-badge--${level}` },
    h('span', { className: 'level-bars', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('i', { className: n <= bars ? 'on' : null }))),
    LEVEL_TEXT[level] || level,
  );
}

export function setTag(set, { label = true } = {}) {
  if (!set) return '';
  return h(
    'span',
    { className: 'set-tag' },
    label ? h('span', { className: 'visually-hidden' }, 'Question set: ') : null,
    h('span', { className: 'set-tag-name' }, set.name),
    h('span', { className: 'visually-hidden' }, ', '),
    levelBadge(set.level),
  );
}

export function statusPill(pill, status) {
  pill.className = `pill pill--${status}`;
  pill.textContent = STATUS_TEXT[status];
}

export function bindCodeForm(form, getCardNo) {
  const input = form.elements.code;
  const error = form.querySelector('.field-error');
  input.addEventListener('input', () => {
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const code = input.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      input.setAttribute('aria-invalid', 'true');
      error.textContent = "Enter the 6-character code under the QR code on your teacher's screen.";
      input.focus();
      return;
    }
    location.href = `/play?card=${getCardNo()}&code=${code}`;
  });
}
