import { api } from '../api.js';
import { rules } from '../rules.js';
import { attachStrengthMeter, clearErrors, enablePasswordToggles, liveValidate, showFieldErrors, showFormAlert, validateForm, withBusy } from '../forms.js';
import { showView } from '../ui.js';

const form = document.querySelector('#password-form');
const q = (sel) => document.querySelector(sel);
enablePasswordToggles(form);
let person = {};
const passwordRule = (value) => rules.password(value, person);
liveValidate(form, { password: passwordRule });
attachStrengthMeter(form.elements.password, () => person);

const token = new URLSearchParams(location.search).get('token');
history.replaceState(null, '', '/set-password');

function invalid(message) {
  q('[data-invalid-text]').textContent = message;
  showView('invalid');
}

async function main() {
  if (!token) return invalid('This page needs the link from your email. Open the email and select the link again.');

  let link;
  try {
    link = await api(`/api/auth/tokens/${encodeURIComponent(token)}`);
  } catch (err) {
    return invalid(err.message);
  }

  person = { name: link.name, email: link.email };
  const invite = link.purpose === 'invite';
  q('[data-title]').textContent = invite ? 'Set your password' : 'Choose a new password';
  q('[data-submit]').textContent = invite ? 'Complete registration' : 'Save new password';
  q('[data-name]').textContent = link.name;
  q('[data-email]').textContent = link.email;
  q('[data-username]').value = link.email;
  showView('form');
  form.elements.password.focus();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const mismatch =
      form.elements.confirmPassword.value !== form.elements.password.value ? 'Passwords do not match.' : null;
    if (!validateForm(form, { password: passwordRule }, { confirmPassword: mismatch })) return;

    await withBusy(q('[data-submit]'), 'Saving…', async () => {
      try {
        const data = await api('/api/auth/set-password', {
          method: 'POST',
          body: { token, password: form.elements.password.value, confirmPassword: form.elements.confirmPassword.value },
        });
        try {
          sessionStorage.setItem('cq.loginEmail', data.email);
        } catch {
        }
        location.href = `/login?done=${link.purpose}`;
      } catch (err) {
        if (err.status === 410) return invalid(err.message);
        showFormAlert(form, err.message);
        if (Object.keys(err.fields).length) showFieldErrors(form, err.fields);
      }
    });
  });
}

main().catch((err) => invalid(err.message));
