import '../nav-buttons.js';
import { api } from '../api.js';
import { rules } from '../rules.js';
import { clearErrors, liveValidate, showFieldErrors, showFormAlert, validateForm, withBusy } from '../forms.js';
import { showView } from '../ui.js';

const form = document.querySelector('#forgot-form');
const checks = { email: rules.email };
liveValidate(form, checks);

try {
  form.elements.email.value = sessionStorage.getItem('cq.forgotEmail') || '';
  sessionStorage.removeItem('cq.forgotEmail');
} catch {
}
form.elements.email.focus();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(form);
  if (!validateForm(form, checks)) return;

  await withBusy(form.querySelector('[type=submit]'), 'Sending…', async () => {
    try {
      const data = await api('/api/auth/forgot-password', { method: 'POST', body: { email: form.elements.email.value } });
      document.querySelector('[data-sent-text]').textContent = data.message;
      showView('sent');
    } catch (err) {
      if (Object.keys(err.fields).length) showFieldErrors(form, err.fields);
      else showFormAlert(form, err.message);
    }
  });
});
