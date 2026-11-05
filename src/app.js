const path = require('path');
const express = require('express');
const helmet = require('helmet');
const config = require('./config/env');
const { sessionMiddleware } = require('./config/session');
const { loadUser } = require('./middleware/auth');
const { sameOrigin } = require('./middleware/sameOrigin');
const { apiLimiter } = require('./middleware/rateLimits');
const { apiNotFound, errorHandler } = require('./middleware/errors');
const authRoutes = require('./routes/auth');
const { router: boardRoutes } = require('./routes/board');
const { router: gameRoutes } = require('./routes/games');
const { questionsRouter, answersRouter } = require('./routes/play');
const userRoutes = require('./routes/users');
const questionRoutes = require('./routes/questions');
const questionSetRoutes = require('./routes/questionSets');
const adminRoutes = require('./routes/admin');
const pageRoutes = require('./routes/pages');

const app = express();

app.set('trust proxy', config.trustProxy);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'"],
        'font-src': ["'self'"],
        'img-src': ["'self'", 'data:'],
        'connect-src': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': null,
      },
    },
  }),
);

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use('/fonts', express.static(path.join(PUBLIC_DIR, 'fonts'), { maxAge: '30d', immutable: true }));
app.use(express.static(PUBLIC_DIR, { maxAge: config.isProduction ? '10m' : 0 }));
const JSQR_DIR = path.dirname(require.resolve('jsqr'));
app.use('/vendor/jsqr', express.static(JSQR_DIR, { maxAge: '30d', index: false }));

app.use(express.json({ limit: '20kb' }));
app.use(sessionMiddleware);
app.use(loadUser);

app.use('/api', apiLimiter, sameOrigin);
app.use('/api/auth', authRoutes);
app.use('/api/board', boardRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/questions', questionsRouter);
app.use('/api/question-sets', questionSetRoutes);
app.use('/api/question-sets/:setId/questions', questionRoutes);
app.use('/api/answers', answersRouter);
app.use('/api/users', userRoutes);
app.use('/api/admin/users', adminRoutes);
app.use('/api', apiNotFound);

app.use(pageRoutes);

app.use(errorHandler);

module.exports = app;
