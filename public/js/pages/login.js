import { api } from '../api.js';
import { rules } from '../rules.js';
import {
  clearErrors,
  enablePasswordToggles,
  showFieldErrors,
  showFormAlert,
  validateForm,
  withBusy,
} from '../forms.js';
import { startBoardDemo } from '../board-demo.js';

const form = document.querySelector('#login-form');
enablePasswordToggles(form);
const next = new URLSearchParams(location.search).get('next');

let card = null;
try {
  card = next && new URL(next, location.origin).searchParams.get('card');
} catch {
}
if (card && /^\d{1,2}$/.test(card)) {
  showFormAlert(form, `Log in to see the question on card ${card}.`, 'info');
}

const params = new URLSearchParams(location.search);
const done = params.get('done');
if (done === 'invite' || done === 'reset') {
  showFormAlert(
    form,
    done === 'invite' ? 'Your account is ready. Log in with your new password.' : 'Password changed. Log in with your new password.',
    'success',
  );
  try {
    form.elements.email.value = sessionStorage.getItem('cq.loginEmail') || '';
    sessionStorage.removeItem('cq.loginEmail');
  } catch {
  }
  form.elements.password.focus();
}

if (next) {
  document.querySelector('#register-link').href = `/register?next=${encodeURIComponent(next)}`;
}

document.querySelector('#forgot-link').addEventListener('click', () => {
  try {
    sessionStorage.setItem('cq.forgotEmail', form.elements.email.value.trim());
  } catch {
  }
});

const checks = {
  email: rules.required('Enter your email address.'),
  password: rules.required('Enter your password.'),
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  if (!validateForm(form, checks)) return;

  await withBusy(form.querySelector('[type=submit]'), 'Logging in…', async () => {
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { email: form.elements.email.value, password: form.elements.password.value, next },
      });
      location.href = data.redirect;
    } catch (err) {
      showFormAlert(form, err.message);
      if (Object.keys(err.fields).length) showFieldErrors(form, err.fields);
      form.elements.password.value = '';
    }
  });
});

startBoardDemo(document.querySelector('[data-track]')).catch(() => {});
