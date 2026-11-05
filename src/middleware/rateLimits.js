const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

function limitMessage(message) {
  return (req, res) => res.status(429).json({ error: { message } });
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `${ipKeyGenerator(req.ip)}|${email}`;
  },
  handler: limitMessage('Too many failed login attempts. Wait 15 minutes, then try again.'),
});

const loginIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitMessage('Too many failed login attempts from this network. Wait 15 minutes, then try again.'),
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitMessage('Too many accounts created from this network. Try again later.'),
});

const tokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitMessage('Too many attempts. Wait 15 minutes, then open the link again.'),
});

const forgotEmailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) =>
    `forgot:${ipKeyGenerator(req.ip)}|${typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''}`,
  handler: limitMessage('A reset link was already sent to this email several times. Check your inbox and spam folder, or try again in an hour.'),
});
const forgotIpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitMessage('Too many reset requests from this network. Try again in an hour.'),
});

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => !res.locals.wrongPassword,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  handler: limitMessage('Too many failed attempts. Wait 15 minutes, then try again.'),
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: limitMessage('Too many requests. Wait a minute, then try again.'),
});

module.exports = {
  loginLimiter,
  loginIpLimiter,
  registerLimiter,
  tokenLimiter,
  forgotEmailLimiter,
  forgotIpLimiter,
  passwordLimiter,
  apiLimiter,
};
