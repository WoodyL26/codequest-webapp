const nodemailer = require('nodemailer');
const config = require('../config/env');

let transporter = null;

function isEmailConfigured() {
  return Boolean(config.smtp.host);
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const TEMPLATES = {
  invite: {
    subject: 'You are invited to CodeQuest',
    preheader: 'Set your password to finish registering as a teacher.',
    heading: 'Welcome to CodeQuest',
    paragraphs: [
      'An admin has created a teacher account for you on CodeQuest: Control Flow Race, the board game that tests Python control flow.',
      "Set your password to finish registering. Then you can create game rooms, run games and review your students' answers.",
    ],
    button: 'Set my password',
    note: 'This link works once and expires in 24 hours. If it expires, ask the admin for a new invitation.',
    footer: 'You got this email because an admin added this address as a CodeQuest teacher.',
  },
  inviteStudent: {
    subject: 'You are invited to CodeQuest',
    preheader: 'Set your password to finish registering as a student.',
    heading: 'Welcome to CodeQuest',
    paragraphs: [
      'An admin has created a student account for you on CodeQuest: Control Flow Race, the board game that tests Python control flow.',
      'Set your password to finish registering. Then you can join game rooms, play and review your answers.',
    ],
    button: 'Set my password',
    note: 'This link works once and expires in 24 hours. If it expires, ask the admin for a new invitation.',
    footer: 'You got this email because an admin added this address as a CodeQuest student.',
  },
  reset: {
    subject: 'Reset your CodeQuest password',
    preheader: 'An admin sent you a link to choose a new password.',
    heading: 'Choose a new password',
    paragraphs: ['An admin has sent you a link to choose a new password for your CodeQuest account.'],
    button: 'Choose a new password',
    note: "This link works once and expires in 24 hours. Didn't expect this? You can ignore this email: your password stays the same.",
    footer: 'You got this email because a CodeQuest admin sent you a password reset link.',
  },
  forgot: {
    subject: 'Reset your CodeQuest password',
    preheader: 'Use this link to choose a new password. It expires in 24 hours.',
    heading: 'Reset your password',
    paragraphs: ['We got a request to reset the password for your CodeQuest account. Press the button to choose a new one.'],
    button: 'Choose a new password',
    note: "This link works once and expires in 24 hours. Didn't ask for this? Ignore this email: your password stays the same, and nobody can change it without this link.",
    footer: 'You got this email because someone asked to reset the password for this address on CodeQuest.',
  },
};

const C = {
  ink: '#1c2b4a',
  inkSoft: '#52607a',
  paper: '#f7f9fc',
  action: '#2a55c4',
  warnSoft: '#fff4d6',
  warn: '#c98a00',
  tokens: ['#d64036', '#2f6fdb', '#2e9b57', '#e5ac16'],
};
const FONT = "'Segoe UI', Helvetica, Arial, sans-serif";

function logoBars() {
  return [7, 11, 16, 22]
    .map(
      (height, i) =>
        `<td style="vertical-align:bottom;padding-right:2px;"><div style="width:7px;height:${height}px;background:${C.tokens[i]};border-radius:2px;font-size:0;line-height:0;">&nbsp;</div></td>`,
    )
    .join('');
}

function renderEmail(purpose, name, link) {
  const t = TEMPLATES[purpose];
  const p = (text, style = '') =>
    `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.ink};${style}">${text}</p>`;
  const safeLink = escapeHtml(link);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(t.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(t.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.paper};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td style="padding:0 4px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        ${logoBars()}
        <td style="padding-left:8px;font-family:${FONT};font-size:22px;font-weight:800;color:${C.ink};">CodeQuest</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:#ffffff;border:2px solid ${C.ink};border-radius:12px;padding:32px 28px;">
      <h1 style="margin:0 0 20px;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:800;color:${C.ink};">${escapeHtml(t.heading)}</h1>
      ${p(`Hi ${escapeHtml(name)},`)}
      ${t.paragraphs.map((text) => p(escapeHtml(text))).join('\n      ')}
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
        <td style="background:${C.action};border-radius:8px;">
          <a href="${safeLink}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(t.button)}</a>
        </td>
      </tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="background:${C.warnSoft};border-left:4px solid ${C.warn};border-radius:6px;padding:12px 14px;font-family:${FONT};font-size:14px;line-height:1.5;color:${C.ink};">${escapeHtml(t.note)}</td>
      </tr></table>
      <p style="margin:24px 0 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${C.inkSoft};">Button not working? Copy this link into your browser:<br><a href="${safeLink}" style="color:${C.action};word-break:break-all;">${safeLink}</a></p>
    </td></tr>
    <tr><td style="padding:16px 4px 0;text-align:center;font-family:${FONT};font-size:12px;line-height:1.5;color:${C.inkSoft};">
      ${escapeHtml(t.footer)}<br>CodeQuest: Control Flow Race
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `${t.heading.toUpperCase()}`,
    '',
    `Hi ${name},`,
    '',
    ...t.paragraphs.flatMap((para) => [para, '']),
    `${t.button}: ${link}`,
    '',
    t.note,
    '',
    '--',
    t.footer,
    'CodeQuest: Control Flow Race',
    '',
  ].join('\n');

  return { subject: t.subject, html, text };
}

async function sendAccountLink(purpose, { name, email }, link) {
  if (!isEmailConfigured()) {
    throw new Error('Email is not set up on this server (SMTP settings in .env).');
  }
  const { subject, html, text } = renderEmail(purpose, name, link);
  await getTransporter().sendMail({ from: config.smtp.from, to: email, subject, text, html });
}

module.exports = { sendAccountLink, isEmailConfigured, renderEmail };
