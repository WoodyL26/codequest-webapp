const config = require('../config/env');
const HttpError = require('../utils/httpError');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();

  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return next(new HttpError(403, 'This request did not come from CodeQuest.'));
  }
  const allowed = [req.get('host'), new URL(config.publicUrl).host];
  if (!allowed.includes(host)) return next(new HttpError(403, 'This request did not come from CodeQuest.'));
  next();
}

module.exports = { sameOrigin };
