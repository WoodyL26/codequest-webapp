function safeNext(next) {
  return typeof next === 'string' && /^\/(?![/\\])[^\s\\\x00-\x1f\x7f]*$/.test(next) ? next : null;
}

module.exports = { safeNext };
