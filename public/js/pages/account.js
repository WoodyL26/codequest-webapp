import { api } from '../api.js';
import { initSession } from '../session.js';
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

const HOME_BY_ROLE = { student: '/lobby', teacher: '/teacher', admin: '/admin' };
const BACK_TEXT = { student: 'Back to lobby', teacher: 'Back to dashboard', admin: 'Back to user accounts' };
const ROLE = { student: 'Student', teacher: 'Teacher', admin: 'Admin' };

const q = (sel) => document.querySelector(sel);
const profileForm = q('#profile-form');
const passwordForm = q('#password-form');

const profileChecks = { name: rules.name, email: rules.email };
let person = {};
const passwordRule = (value) => rules.password(value, person);
const passwordChecks = { currentPassword: rules.required('Enter your current password.'), password: passwordRule };
liveValidate(profileForm, profileChecks);
liveValidate(passwordForm, { password: passwordRule });
enablePasswordToggles(passwordForm);
const updateStrength = attachStrengthMeter(passwordForm.elements.password, () => person);
enablePasswordToggles(profileForm);

let savedEmail = '';
const emailChanged = () => profileForm.elements.email.value.trim().toLowerCase() !== savedEmail;
const passwordCheckField = q('[data-email-password]');

function showPasswordCheck() {
  passwordCheckField.hidden = !emailChanged();
  if (passwordCheckField.hidden) profileForm.elements.passwordCheck.value = '';
}
profileForm.elements.email.addEventListener('input', showPasswordCheck);

function fill(user) {
  person = user;
  updateStrength();
  savedEmail = user.email;
  profileForm.elements.name.value = user.name;
  profileForm.elements.email.value = user.email;
  showPasswordCheck();
  q('[data-username]').value = user.email;
  document.querySelectorAll('[data-user-name]').forEach((el) => (el.textContent = user.name));
}

function showError(form, err) {
  if (Object.keys(err.fields || {}).length) showFieldErrors(form, err.fields);
  else showFormAlert(form, err.message);
}

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(profileForm);
  const needsPassword = emailChanged();
  const passwordCheck = needsPassword ? { passwordCheck: rules.required('Enter your current password to change your email.') } : {};
  if (!validateForm(profileForm, { ...profileChecks, ...passwordCheck })) return;

  await withBusy(profileForm.querySelector('[type=submit]'), 'Saving…', async () => {
    try {
      const data = await api('/api/users/me', {
        method: 'PUT',
        body: {
          name: profileForm.elements.name.value,
          email: profileForm.elements.email.value,
          ...(needsPassword ? { currentPassword: profileForm.elements.passwordCheck.value } : {}),
        },
      });
      fill(data.user);
      showFormAlert(profileForm, data.message, 'success');
    } catch (err) {
      profileForm.elements.passwordCheck.value = '';
      const { currentPassword, ...fields } = err.fields || {};
      showError(profileForm, { ...err, message: err.message, fields: currentPassword ? { ...fields, passwordCheck: currentPassword } : fields });
    }
  });
});

passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearErrors(passwordForm);
  const e = passwordForm.elements;
  const mismatch = e.confirmPassword.value !== e.password.value ? 'Passwords do not match.' : null;
  const same =
    e.password.value && e.password.value === e.currentPassword.value
      ? 'Choose a new password that is different from your current one.'
      : null;
  if (!validateForm(passwordForm, passwordChecks, { password: same, confirmPassword: mismatch })) return;

  await withBusy(passwordForm.querySelector('[type=submit]'), 'Changing…', async () => {
    try {
      const data = await api('/api/users/me/password', {
        method: 'PUT',
        body: { currentPassword: e.currentPassword.value, password: e.password.value, confirmPassword: e.confirmPassword.value },
      });
      for (const name of ['currentPassword', 'password', 'confirmPassword']) e[name].value = '';
      updateStrength();
      showFormAlert(passwordForm, data.message, 'success');
    } catch (err) {
      e.currentPassword.value = '';
      showError(passwordForm, err);
    }
  });
});

async function main() {
  const user = await initSession();
  q('[data-back]').dataset.href = HOME_BY_ROLE[user.role];
  q('[data-back]').textContent = BACK_TEXT[user.role];
  q('[data-role]').textContent = `Role: ${ROLE[user.role]}`;
  fill(user);
}

main().catch((err) => showFormAlert(profileForm, err.message));
