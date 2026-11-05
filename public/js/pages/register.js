import { api } from '../api.js';
import { rules } from '../rules.js';
import {
  attachStrengthMeter,
  clearErrors,
  enablePasswordToggles,
  liveValidate,
  showFieldErrors,
  showFormAlert,
  validateForm,
  withBusy,
} from '../forms.js';
import { startBoardDemo } from '../board-demo.js';

const form = document.querySelector('#register-form');
enablePasswordToggles(form);
const next = new URLSearchParams(location.search).get('next');
if (next) {
  document.querySelector('#login-link').href = `/login?next=${encodeURIComponent(next)}`;
}

const person = () => ({ name: form.elements.name.value, email: form.elements.email.value });
const checks = {
  name: rules.name,
  email: rules.email,
  password: (value) => rules.password(value, person()),
};
liveValidate(form, checks);
const updateStrength = attachStrengthMeter(form.elements.password, person);
form.elements.name.addEventListener('input', updateStrength);
form.elements.email.addEventListener('input', updateStrength);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  const mismatch =
    form.elements.confirmPassword.value !== form.elements.password.value ? 'Passwords do not match.' : null;
  if (!validateForm(form, checks, { confirmPassword: mismatch })) return;

  await withBusy(form.querySelector('[type=submit]'), 'Creating account…', async () => {
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: {
          name: form.elements.name.value,
          email: form.elements.email.value,
          password: form.elements.password.value,
          confirmPassword: form.elements.confirmPassword.value,
          next,
        },
      });
      location.href = data.redirect;
    } catch (err) {
      showFormAlert(form, err.message);
      if (Object.keys(err.fields).length) showFieldErrors(form, err.fields);
    }
  });
});

startBoardDemo(document.querySelector('[data-track]')).catch(() => {});
