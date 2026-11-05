const HttpError = require('../utils/httpError');

function apiNotFound(req, res, next) {
  next(new HttpError(404, 'That API route does not exist.'));
}

function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') err = new HttpError(400, 'The request body is not valid JSON.');
  if (err.type === 'entity.too.large') err = new HttpError(413, 'The request is too large.');
  if (err.code === 'ER_DUP_ENTRY') err = new HttpError(409, 'That record already exists.');

  const status = err.status || 500;
  if (status >= 500) {
    console.error(err);
  }
  const message = status >= 500 ? 'Something went wrong on the server. Please try again.' : err.message;

  if (req.originalUrl.startsWith('/api/')) {
    const body = { error: { message } };
    if (err.fields) body.error.fields = err.fields;
    return res.status(status).json(body);
  }
  res.status(status).type('text').send(message);
}

module.exports = { apiNotFound, errorHandler };
