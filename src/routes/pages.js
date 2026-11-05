const path = require('path');
const express = require('express');
const { requirePage, safeNext, HOME_BY_ROLE } = require('../middleware/auth');

const router = express.Router();
const VIEWS = path.join(__dirname, '..', '..', 'views');

function page(file) {
  return (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(VIEWS, file));
  };
}

function redirectIfLoggedIn(req, res, next) {
  if (req.user) return res.redirect(safeNext(req.query.next) || HOME_BY_ROLE[req.user.role]);
  next();
}

router.get('/', (req, res) => res.redirect(req.user ? HOME_BY_ROLE[req.user.role] : '/login'));

router.get('/login', redirectIfLoggedIn, page('login.html'));
router.get('/register', redirectIfLoggedIn, page('register.html'));
router.get('/forgot-password', redirectIfLoggedIn, page('forgot-password.html'));
router.get('/set-password', page('set-password.html'));

router.get('/lobby', requirePage('student'), page('student/lobby.html'));
router.get('/play', requirePage('student'), page('student/play.html'));
router.get('/scoreboard', requirePage('student'), page('student/scoreboard.html'));
router.get('/history', requirePage('student'), page('student/history.html'));

router.get('/teacher', requirePage('teacher'), page('teacher/dashboard.html'));
router.get('/teacher/rooms/:code', requirePage('teacher'), page('teacher/room.html'));
router.get('/teacher/questions', requirePage('teacher'), page('teacher/questions.html'));
router.get('/teacher/history', requirePage('teacher'), page('teacher/history.html'));

router.get('/admin', requirePage('admin'), page('admin/users.html'));

router.get('/account', requirePage(), page('account.html'));

router.use((req, res) => {
  res.status(404);
  page('404.html')(req, res);
});

module.exports = router;
