import { scorePassword } from './password-strength.js';

export function showFieldErrors(form, fields) {
  let first = null;
  for (const [name, message] of Object.entries(fields)) {
    const input = form.elements[name];
    const slot = form.querySelector(`#${name}-error`);
    if (!input || !slot) continue;
    input.setAttribute('aria-invalid', 'true');
    slot.textContent = message;
    first ??= input;
  }
  first?.focus();
}

export function clearErrors(form) {
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  form.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));
  showFormAlert(form, null);
}

export function showFormAlert(form, message, kind = 'error') {
  const box = form.querySelector('.form-alert');
  if (!box) return;
  box.hidden = !message;
  box.textContent = message || '';
  box.className = `form-alert${kind === 'error' ? '' : ` form-alert--${kind}`}`;
}

export function validateForm(form, rulesByField, extraChecks = {}) {
  const errors = {};
  for (const [name, rule] of Object.entries(rulesByField)) {
    const message = rule(form.elements[name].value);
    if (message) errors[name] = message;
  }
  for (const [name, message] of Object.entries(extraChecks)) {
    if (message && !errors[name]) errors[name] = message;
  }
  if (Object.keys(errors).length) {
    showFieldErrors(form, errors);
    return false;
  }
  return true;
}

export function liveValidate(form, rulesByField) {
  for (const [name, rule] of Object.entries(rulesByField)) {
    const input = form.elements[name];
    const slot = form.querySelector(`#${name}-error`);
    input.addEventListener('blur', () => {
      if (!input.value) return;
      const message = rule(input.value);
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      slot.textContent = message || '';
    });
    input.addEventListener('input', () => {
      if (input.getAttribute('aria-invalid') === 'true' && !rule(input.value)) {
        input.removeAttribute('aria-invalid');
        slot.textContent = '';
      }
    });
  }
}

const STRENGTH_TEXT = { weak: 'Weak', fair: 'Fair', strong: 'Strong' };

export function attachStrengthMeter(input, getPerson = () => ({})) {
  const bars = document.createElement('div');
  bars.className = 'strength-bars';
  bars.setAttribute('aria-hidden', 'true');
  bars.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  const text = document.createElement('p');
  text.className = 'strength-text';
  text.setAttribute('aria-live', 'polite');
  const meter = document.createElement('div');
  meter.hidden = true;
  meter.append(bars, text);
  (input.closest('.password-field') || input).after(meter);

  const update = () => {
    meter.hidden = !input.value;
    if (!input.value) return;
    const { level, tip } = scorePassword(input.value, getPerson());
    meter.className = `strength strength--${level}`;
    text.textContent = tip ? `${STRENGTH_TEXT[level]}. ${tip}` : `${STRENGTH_TEXT[level]}.`;
  };
  input.addEventListener('input', update);
  update();
  return update;
}

export function enablePasswordToggles(root = document) {
  root.querySelectorAll('input[type="password"]').forEach((input) => {
    if (input.dataset.toggleReady) return;
    input.dataset.toggleReady = 'true';

    const wrapper = document.createElement('div');
    wrapper.className = 'password-field';
    input.before(wrapper);
    wrapper.append(input);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'password-toggle';
    button.setAttribute('aria-controls', input.id);
    wrapper.append(button);

    const setVisible = (visible) => {
      input.type = visible ? 'text' : 'password';
      button.textContent = visible ? 'Hide' : 'Show';
      button.setAttribute('aria-pressed', String(visible));
      button.setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} password`);
    };
    setVisible(false);

    button.addEventListener('click', () => {
      setVisible(input.type === 'password');
      input.focus();
    });

    input.form?.addEventListener('submit', () => setVisible(false), { capture: true });
  });
}

export async function withBusy(button, busyLabel, work) {
  const label = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = busyLabel;
  try {
    return await work();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = label;
  }
}
