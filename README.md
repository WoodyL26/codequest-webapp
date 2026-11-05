# CodeQuest: Control Flow Race

The web app (digital component) of a phygital board game that assesses
Python control flow: `if`/`elif`/`else`, `for` and `while` loops, `break`
and `continue`. Players roll the dice in the app and move their token on the
physical Race Board; the QR code for the space they land on pops up on the
teacher's screen, they scan it with their phone, and answer that space's
question here.

Node.js + Express, MySQL 8, plain HTML/CSS/JavaScript, Socket.io.

GitHub: https://github.com/WoodyL26/codequest-webapp

## Run it on your Mac

You need Node.js 20 or newer and MySQL 8 running (the same server you
open in MySQL Workbench).

```bash
cd codequest-webapp
npm install                 # installs the packages into node_modules/
cp .env.example .env        # then edit .env (see below)
npm run dev                 # starts the server and restarts it when you save a file
```

(`npm start` runs it without restarting on save and lets browsers cache CSS
and JavaScript for 10 minutes: use that for the demo.)

`npm test` runs the unit tests in `test/` (game rules, input checks,
redirect and turn-code checks). They need no database and no `.env`.

On the first start the server finds the `DB_NAME` database missing or
empty and builds it: tables, the admin account, the 30 board spaces, the built-in
Default set of 30 questions and five example sets (below). A database that
already has tables keeps all its data; it only gets any new tables, columns
and example sets added (for example question sets: its 30 questions become
the Default set). Then it prints a health check, for example:

```
  ✓ MySQL:     connected to "codequest" (9 tables)
  ✓ Accounts:  1 admin, 2 teachers, 30 students (active)
  ✓ Questions: Default set complete (30 of 30 cards); 6 question sets in all
  ✓ Address:   https://your-name.ngrok-free.app (QR codes and email links)
  ✓ Email:     not set up: the admin copies invitation and reset links instead
```

Lines marked `!` (in red) need attention before a game, such as no teacher
account or missing Default questions.

Open http://localhost:3000.

In `.env`, fill in:

- `DB_USER` / `DB_PASSWORD`: your MySQL login (as in Workbench).
- `SESSION_SECRET`: paste the output of
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- `ADMIN_PASSWORD`: at least 8 characters, with a letter and a number. It
  can't be a common password or contain the admin's name or email. Setup stops
  before changing anything if it is refused.

To wipe the database and start again: `npm run db:setup -- --reset`. It
first saves everything to `database/backups/codequest-<date>_<time>.sql`;
to undo the reset, import that file in MySQL Workbench (Server > Data
Import > Import from Self-Contained File). Don't run `schema.sql` or
`seed.sql` by hand: schema.sql drops every table, and seed.sql needs the
accounts that setup creates in between.

### Accounts created by setup

Setup creates only the admin account (`ADMIN_EMAIL`, `ADMIN_PASSWORD`). Log in
as the admin and use **Create user** on the User accounts page for teachers and
students. Students can also register themselves.

### Email (invitations and password resets)

Anyone can reset their own password from **Forgot your password?** on the
log-in page: CodeQuest emails them a one-time link (24 hours). The admin
can still send a reset link from User accounts. Self-service resets need
the SMTP settings below; without them only the admin's copy-the-link
option works.

Without SMTP settings the app still works: when an email can't be sent, the
admin sees the one-time link with a Copy button. To send real emails, fill in
the SMTP_ lines in `.env`:

- **Mailtrap** (testing, emails land in a fake inbox): host
  `sandbox.smtp.mailtrap.io`, port `2525`, user and password from the inbox's
  SMTP settings.
- **Gmail** (live demo): host `smtp.gmail.com`, port `465`, your Gmail address,
  and an app password (Google Account > Security > 2-Step Verification >
  App passwords).

Set `PUBLIC_URL` to your ngrok address so links in emails open on any phone.

## Play on phones with ngrok

Phones can't open `localhost`, so ngrok gives the app a public HTTPS address.
The free plan includes one fixed address (like `your-name.ngrok-free.app`),
so it stays the same between demos.

1. Install ngrok (`brew install ngrok`, or download it from ngrok.com) and sign
   up for a free account.
2. Connect it once: `ngrok config add-authtoken <your token from the ngrok dashboard>`.
3. Start CodeQuest (`npm start`), then in a second Terminal: `ngrok http 3000`.
4. Copy the `https://….ngrok-free.app` address it shows into `PUBLIC_URL` in
   `.env`, and restart CodeQuest. The server prints the address it will use.
5. Open that address on a phone. The first time, ngrok shows a "You are about
   to visit" page: tap **Visit Site** (it is remembered for 7 days per phone).

Notes:
- The free plan allows about 20,000 requests a month. CodeQuest keeps this low
  (live updates use one WebSocket per phone; fonts, CSS and JavaScript are
  cached), so one board's full game is roughly 500 to 1,000 requests: plenty
  for practice runs and the demo, but don't leave ngrok running for a class
  of many boards every day.
- `app.set('trust proxy', 1)` makes logins use secure HTTPS-only cookies
  behind ngrok and rate limits see each phone's real address.

## The question QR code on the teacher's screen

Keep the teacher's room page open on a laptop or projector beside the board.
When a player rolls, the QR code for the space they land on pops up there by
itself. The player taps **Scan card** on their phone and points it at the
screen; the pop-up closes once they have scanned it (**Show QR code** opens it
again). The codes contain `PUBLIC_URL/play?card=N`, so set `PUBLIC_URL` to your
ngrok address first: the pop-up warns you if it is still `localhost`.

## Export the database

```bash
npm run db:export          # writes database/codequest.sql
```

The file creates the database named by `DB_NAME` and every table, then inserts all
rows (login sessions and unused email links excepted). To check it, import it in MySQL Workbench
(Server > Data Import > Import from Self-Contained File) or with
`mysql -u root -p < database/codequest.sql`. Run the export again after your
final test games so the file includes them.

## Demo-day checklist

1. MySQL running; `npm start`; `ngrok http 3000`; `PUBLIC_URL` matches ngrok.
   Check the health check lines are all ✓.
2. Each phone opens the ngrok address once and taps Visit Site.
3. Teacher: Dashboard > create one room per board; read out the codes.
4. Students: log in, join, put tokens on Start; teacher presses Start all ready,
   then opens the room page on the screen beside the board (QR pop-ups).
5. Afterwards: `npm run db:export` to save a copy of the results.

## Question sets

Each set is 30 control-flow questions, one per card, with a level. A room
plays one set, so a class can play again with new questions. Built-in sets
(every teacher can play them; copy one to edit it):

| Set | Level | Covers |
| --- | ----- | ------ |
| Default | Medium | A mix of everything below |
| If and else basics | Easy | `if`/`elif`/`else`, comparisons, `and`/`or`/`not` |
| For loops and range | Easy | `for` over `range()`, lists and text; counting and totals |
| While loops | Medium | `while` tests, counters, off-by-one and endless loops |
| Break and continue | Medium | Leaving a loop early, skipping a pass, `while True` |
| Nested logic challenge | Hard | Nested loops and ifs, operator order, short-circuit, loop `else` |

Levels have a colour and one to three bars, so they read without colour
too: Easy (teal), Medium (orange), Hard (raspberry). These avoid the board's
green Boost and red Bug colours and the yellow Waiting label.

## Race Board layout

Boost spaces: 4, 9, 15, 20, 26. Bug spaces: 7, 12, 18, 23, 28.
The physical board must match `database/seed.sql`.

| Space  | Correct answer          | Wrong answer        |
| ------ | ----------------------- | ------------------- |
| Normal | +10 points, forward 2   | 0 points, stay      |
| Boost  | +15 points, forward 3   | 0 points, stay      |
| Bug    | +10 points, forward 2   | 0 points, back 4    |

## Project structure

```
codequest-webapp/
├── database/
│   ├── schema.sql        8 game tables + login sessions table
│   ├── seed.sql          30 board spaces + the Default set of 30 questions (all answers checked in Python)
│   ├── example-sets.sql  5 example sets of 30 questions, Easy to Hard (all answers checked in Python)
│   └── backups/          copies saved automatically before each reset
├── scripts/
│   ├── setup-db.js       npm run db:setup (-- --reset backs up first)
│   └── export-db.js      writes database/codequest.sql
├── test/                 unit tests (npm test, Node's built-in test runner)
├── src/
│   ├── server.js         entry point (builds an empty database, health check, HTTP + Socket.io)
│   ├── app.js            Express app: Helmet, static files, sessions, routes, errors
│   ├── config/           .env loader, MySQL pool, session store
│   ├── database/         setup.js (build), export.js (export + backup), health.js (startup check)
│   ├── middleware/       login/role guards, rate limits, error handler
│   ├── routes/           REST API (/api/...) and page routes
│   ├── services/         gameRules.js, rooms.js, roomCodes.js, scores.js, questionSets.js, accountTokens.js (one-time links),
│   │                     mailer.js (Nodemailer), userSessions.js (log out everywhere)
│   ├── realtime/         socket.js: live updates per room and per teacher
│   └── utils/            validation rules, passwordStrength, safeNext (login redirects), HttpError
├── views/                HTML pages (served only after a role check)
└── public/               CSS, browser JavaScript, fonts
    └── js/
        ├── api.js        one fetch() wrapper with error handling
        ├── forms.js      field errors, busy buttons
        ├── rules.js      browser copy of the validation rules
        ├── password-strength.js  browser copy of the password scorer (a test checks it matches the server's)
        ├── session.js    header name + the side menu (Menu button) for each role, with Log out
        ├── track.js      draws the 30-space board and tokens (board cached in sessionStorage)
        ├── board-demo.js  the animated board on the log-in and register pages
        ├── turn-timer.js  the turn timer (time left, then overtime) and the skip message
        ├── realtime.js   Socket.io connection with reconnect catch-up
        ├── scoreboard-view.js  board + score table used by student and teacher pages
        ├── ui.js         small DOM helpers (all text via textContent)
        ├── nav-buttons.js  makes the "Back to …" buttons go to their page (data-href)
        ├── history-list.js  a student's past games, used by My game history and the game-over panel
        ├── answer-review.js  Review answers: each question, the choice, the right answer, the explanation
        ├── scanner.js    in-app QR scanner (camera + jsQR, served from /vendor/jsqr/)
        └── pages/        one script per page
```

## REST API

| Method | Endpoint | Purpose | Who |
| ------ | -------- | ------- | --- |
| POST | /api/auth/register | Create a student account | Public |
| POST | /api/auth/login | Log in, start a session | Public |
| POST | /api/auth/logout | End the session | Logged in |
| GET | /api/auth/me | The logged-in user | Logged in |
| PUT | /api/users/me | Change my own name and email | Logged in |
| PUT | /api/users/me/password | Change my password (needs the current one; logs out my other devices) | Logged in |
| GET | /api/auth/tokens/:token | Check an invitation or reset link; shows the account's name and email | Public (valid link) |
| POST | /api/auth/forgot-password | Email a one-time reset link (same reply whether or not the email has an account; 3 per email per hour) | Public |
| POST | /api/auth/set-password | Set a password from a valid link; activates a pending teacher | Public (valid link) |
| GET | /api/board | The 30 board spaces (cached) | Public |
| GET | /api/games | My open rooms, each with its question set | Teacher |
| POST | /api/games | Create a labelled room with a question set (complete sets only; Default if none chosen) and a time per turn (1, 2, 3, 5 min or none), get a join code | Teacher |
| POST | /api/games/:code/join | Join a waiting room (one open room per student) | Student |
| DELETE | /api/games/:code/players/me | Leave a room before it starts | Student |
| PUT | /api/games/:code/start | Start a room with 1-4 players (warns about missing cards) | Teacher |
| PUT | /api/games/:code/end | End a game early, or close a waiting room | Teacher |
| POST | /api/games/:code/roll | Roll the dice (1-6) for this turn; returns the space to move to (rolling again returns the same roll) | Student whose turn it is |
| PUT | /api/games/:code/skip | Pass the turn to the next player (overtime, or a phone died); the skipped player's phone is told why | Teacher |
| GET | /api/games/:code/scores | Live scoreboard: positions, scores, whose turn, last move, winners | Room players, teacher |
| PUT | /api/games/:code/position | Move onto an already-answered or question-less card; ends the turn | Student whose turn it is |
| GET | /api/questions/:cardNo?code= | The question on a scanned card (never the answer); needs this turn's code from the QR | Student whose turn it is |
| POST | /api/answers | Check an answer, award points, move the token, pass the turn | Student whose turn it is |
| GET | /api/users/me/game | The room I'm in now, if any | Student |
| GET | /api/question-sets | The built-in Default set and my own sets, with question counts and open rooms | Teacher |
| POST | /api/question-sets | Create a set (name, easy/medium/hard), empty or as a copy of another set (`copyFrom`) | Teacher |
| PUT | /api/question-sets/:id | Rename a set or change its level | Teacher who made it |
| DELETE | /api/question-sets/:id | Delete a set (archived if games used it) | Teacher who made it, no open room using it |
| GET | /api/question-sets/:id/questions | The set and every question in it (active and archived) with answer stats | Teacher (Default or own set) |
| POST | /api/question-sets/:id/questions | Add a question to a card with none | Teacher who made it, no open room using it |
| PUT | /api/question-sets/:id/questions/:cardNo | Edit a card's question (new version if already answered) | Teacher who made it, no open room using it |
| DELETE | /api/question-sets/:id/questions/:cardNo | Delete a card's question (archived if already answered) | Teacher who made it, no open room using it |
| GET | /api/games/history | My finished games, newest first, each with its players' places, points and right answers | Teacher |
| GET | /api/users/me/history | My past games (with each room's code, to open its board) and totals | Student |
| GET | /api/games/:code/turn-qr | This turn's QR code (space + one-time code) and backup code, for the room page pop-up | Room's teacher |
| GET | /api/games/:code/answers | Answer review: every player's answered cards (question, choice, correct answer, explanation) | Room's teacher |
| GET | /api/users/me/games/:code/answers | Answer review: my own answered cards in one game | Student who played it |
| GET | /api/admin/users | All accounts with role, status and whether they have records | Admin |
| POST | /api/admin/users | Create a pending student or teacher (`role`) and email the invitation or return the link to copy (`delivery`: `email` or `copy`) | Admin |
| POST | /api/admin/users/:id/send-link | New invitation (pending) or reset link (active); returns the link if the email fails, or for a pending account with `delivery: copy` | Admin |
| PUT | /api/admin/users/:id | Edit name and email, activate or deactivate | Admin |
| DELETE | /api/admin/users/:id | Delete an account: records kept under "Name (deleted)", or removed completely if it has none; refused during an open game | Admin |

Live updates use Socket.io on the same login session: `room:watch` (room
players and its teacher) pushes `room:update`; the room's teacher also gets
`room:activity` (cards scanned, the question being read, answers, moves),
which players never receive; `dashboard:watch` (teachers) pushes
`dashboard:update`.

### Turns

Players take turns in the order they joined: the first to join rolls
first. `game_sessions.turn_no` counts the turns taken, so whose turn it is
= players in join order, `turn_no` mod the number of players.

1. The player taps **Roll dice**. The server rolls 1-6 (`crypto.randomInt`)
   and saves it in `game_sessions.turn_roll`; everyone sees the roll. A roll
   is never the same number as the previous player's (`last_roll`); the other
   five numbers stay equally likely.
2. The player moves their token to the space it lands on (a roll past 30
   stops on 30). The teacher's screen pops up this turn's QR code, which holds
   the space number and a one-time code (`game_sessions.turn_code`, 6 random
   characters, never sent to the player). **Scan-to-unlock:** the card opens,
   and can be answered, only with that code, so typing a space number alone
   doesn't work and only the rolled card opens. If a phone's camera won't
   work, the teacher reads out the backup code shown under the QR and the
   player types it on their scoreboard.
3. Answering (or staying on an answered or question-less card) passes the
   turn on and clears the roll and the code. The teacher can skip a turn.
4. **Time per turn** (chosen when the room is created, 2 minutes by default)
   is soft: a timer counts down on every phone and the teacher's screen
   (`game_sessions.turn_started_at`; MySQL works out the seconds so phone
   clocks don't matter), then counts up the overtime. A player in overtime
   can still answer; the teacher's Skip button turns red. When the teacher
   skips, the skipped player's phone leaves the question, says why ("Mr Lee
   skipped your turn because you went over the 2:00 time limit by 0:45")
   and goes back to the board.

Databases built before these columns existed get them automatically on the
next `npm start`, keeping their data.

## Pages

Every logged-in page has a **Menu** button (top right) that opens a side menu
with that role's pages, My account and Log out:
Student: Play, My game history. Teacher: Dashboard, Game history, Questions.
Admin: User accounts.

| Page | Who | What it does |
| ---- | --- | ------------ |
| /login, /register | Everyone | Log in; students create accounts (Show/Hide password) |
| /forgot-password | Everyone | Forgot your password? Emails a link to choose a new one |
| /lobby | Student | Join with a code, see the room's question set and level, wait for the teacher, leave the room |
| /play?card=N | Student | Opened by the QR code: question, answer, result and board move |
| /play | Student | How to scan: Scan card button (camera in the app), or typing a card number |
| /scoreboard?code=X | Student | Whose turn it is and the turn order; Scan card on your turn; live board, scores, last move, game over |
| /teacher | Teacher | Create rooms (each plays one question set, shown with its level), see who joined, start, start all ready, close |
| /teacher/rooms/:code | Teacher | Join code; then the QR pop-up after each roll, whose turn it is, the card being read (question and options, then the answer), a live activity feed, skip a turn, large live board, end early. After the game: final board, scores and Students' answers (pick a student to see each question, their choice and the explanation) |
| /teacher/questions | Teacher | Question sets: pick a set, make a new or copied one, rename it, set its level (easy, medium, hard) or delete it. Its 30 cards with % right; add, edit, move, delete or archive questions (the Default set is read-only) |
| /teacher/history | Teacher | Game history: every finished game, each with its own score table (place, points, right answers); search by board or student; Open board and answers goes to the finished room |
| /history | Student | My game history: totals and every game's place, points and answers; open any game's board, or Review answers (each question, my choice, the right answer and the explanation) |
| /set-password?token= | From an email link | Teachers finish registering; anyone resets a password |
| /admin | Admin | Accounts by role, create students and teachers (email the link or copy it), invite or reset links, edit, deactivate, delete |
| /account | Everyone logged in | My name and email; change my password |

## Security in place

- Passwords hashed with bcrypt (12 rounds); login sessions stored in MySQL.
- A fresh session ID on every login (prevents session fixation); HttpOnly,
  SameSite=Lax cookies, HTTPS-only behind ngrok.
- Role checks on the server for every API route and every page.
- Accounts are reloaded on each request, so deactivation takes effect at once.
- Parameterised SQL everywhere (no SQL injection); `textContent` for all
  user text plus a strict Content Security Policy (no XSS).
- Login rate limits (per email and per network), identical errors for unknown
  emails and wrong passwords, and only internal redirects after login.
- Secrets live in `.env`, which is git-ignored.
- Scoring is server-only: the browser sends A-D, never points or positions.
  Answers run in a database transaction with the room and player rows
  locked, so double taps and simultaneous answers can't corrupt scores.
- The card's correct answer is never sent until after the player answers.
- Invitation and reset links: 32 random bytes, stored only as a SHA-256 hash,
  expire after 24 hours, work once (locked while used), and a new link cancels
  older ones. No password is ever emailed. Setting a new password logs the
  account out on every device; deactivating an account does the same.
- Forgot password gives the same reply whether or not an email has an
  account, and sends the email in the background, so neither the message
  nor the response time reveals who is registered. It is limited to 3 emails
  per address and 10 requests per network per hour (no inbox flooding), and
  only active accounts get a link.
- Changing your own password needs your current password (10 wrong tries per
  15 minutes, then locked), logs out your other devices and cancels unused
  reset links. The account changed is always the logged-in one, taken from
  the session, never from the request.
- Requests that change data must come from CodeQuest's own pages (Origin
  check), and so must live Socket.io connections: other websites can't act
  for a logged-in user (CSRF), on top of the SameSite cookie.
- Passwords: register, set password and change password show a Weak, Fair or
  Strong meter. Weak is refused by the browser and again by the server: under 8
  characters, no letter or number, a common password, too few different
  characters, or containing the person's own name or email name. Existing
  passwords keep working, and the login page has no meter.
- Every API route is rate limited (600 requests per minute per address).
- `trust proxy` follows `PUBLIC_URL` (1 proxy for an https ngrok address,
  none for localhost), or `TRUST_PROXY` in `.env`, so nobody can fake
  their address to dodge the limits.
- A login lasts at most 24 hours, even when it is in use.
- Changing an account's email (yourself or by the admin) cancels its unused
  invitation and reset links; changing your own also logs out your other
  devices.
- Forgot password sends at most 3 links an hour per account and keeps the
  earlier links valid, so nobody can cancel someone else's reset.
- Changing the email you log in with needs your current password, so
  someone at an unlocked device can't change it and then reset the password.
- Email addresses may only use letters, digits and `. _ % + -` before the
  @, so a crafted address can't add extra mail recipients.
- Tested against SQL injection, XSS (hostile names, questions and
  explanations show as plain text everywhere), CSRF and cross-site sockets.
- The admin cannot deactivate or delete their own account, or delete anyone
  in an open game room.
- The admin creates students and teachers without ever setting a password:
  each person chooses their own with a one-time link. A link can be copied
  only for a new invitation; a reset link for an active account goes by email
  (the admin sees it only if the email fails). Admin accounts can't be created
  this way.
- Deleting an account with game records removes its password, email, logins
  and links, and keeps its scores, answers and rooms under "Name (deleted)".
  A teacher's question sets are hidden too. An account with no records is
  removed completely. Deactivate is the option that can be undone.
- Past answers always point at the exact question the student saw: deleting
  an answered question archives it, and editing one saves a new version.
  Deleting a set that games used archives it too.
- Question sets: a teacher sees and plays only the Default set and their own
  sets (checked on the server for every request). The Default set can't be
  changed, and a set can't be changed while a room using it is open, so a
  game never loses a card halfway through.
- Live updates: at most 10 open pages per account and 20 messages per 10
  seconds per page (more is disconnected). Deactivating an account or a
  password reset closes its open pages straight away.
- Socket.io connections need a valid login, and each room channel checks
  that the viewer is that room's teacher or one of its players. The live
  activity feed (which shows the question a player is reading) goes only to
  the room's teacher, so players can't read each other's questions early.
- Scan-to-unlock: opening, answering or staying on a card needs this turn's
  one-time code from the QR on the teacher's screen (compared in constant
  time). The roll response and scoreboard never include it.
- Answer reviews: a student sees only their own answers; a teacher only
  their own rooms.
- Turns and dice are checked on the server: a player can only roll, open a
  card, answer or move on their own turn, and only the card their roll
  lands on, inside the same locked transaction as the answer. The server
  rolls the dice, so a player can't choose their number.
- A teacher's Game history only includes games in that teacher's own rooms;
  a student's history only their own games.

## Build progress

- [x] Phase 1: database, accounts, login/register, roles, security
- [x] Phase 2: game rooms, QR question page, answers and moves, live scoreboard
- [x] Phase 3: teacher dashboard, question management, scores
- [x] Phase 4: admin user management, email invitations, password reset, history
- [x] Phase 5: QR codes, ngrok, security and accessibility pass, .sql export
- [x] Phase 6: turns, dice rolled in the app, QR pop-up on the teacher's screen, in-app scanner, live teacher view
