const { Server } = require('socket.io');
const config = require('../config/env');
const { findActiveUser, sessionTooOld } = require('../middleware/auth');
const rooms = require('../services/rooms');

let io = null;

const ACTIVITY_LIMIT = 12;
const ACTIVITY_ROOMS = 100;
const SOCKETS_PER_USER = 10;
const EVENTS_PER_WINDOW = 20;
const EVENT_WINDOW_MS = 10 * 1000;
const activity = new Map();
const socketsByUser = new Map();
const queues = new Map();

function sameOriginHandshake(req, callback) {
  const origin = req.headers.origin;
  if (!origin) return callback(null, true);
  try {
    const host = new URL(origin).host;
    callback(null, host === req.headers.host || host === new URL(config.publicUrl).host);
  } catch {
    callback(null, false);
  }
}

function inOrder(key, task) {
  const run = (queues.get(key) || Promise.resolve()).then(task);
  const tail = run.catch(() => {});
  queues.set(key, tail);
  tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return run;
}

function limitEvents(socket) {
  let windowStart = Date.now();
  let count = 0;
  socket.use((packet, next) => {
    const now = Date.now();
    if (now - windowStart > EVENT_WINDOW_MS) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    if (count > EVENTS_PER_WINDOW) {
      next(new Error('Too many requests.'));
      socket.disconnect(true);
      return;
    }
    next();
  });
}

function initRealtime(httpServer, sessionMiddleware) {
  io = new Server(httpServer, { allowRequest: sameOriginHandshake, maxHttpBufferSize: 10_000 });

  io.engine.use(sessionMiddleware);

  io.use(async (socket, next) => {
    try {
      const session = socket.request.session;
      const user = session?.userId && !sessionTooOld(session) && (await findActiveUser(session.userId));
      if (!user) return next(new Error('Please log in.'));
      if ((socketsByUser.get(user.id) || 0) >= SOCKETS_PER_USER) {
        return next(new Error('Too many open pages. Close some CodeQuest tabs, then reload.'));
      }
      socket.data.userId = user.id;
      socket.data.sessionId = socket.request.sessionID;
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    socketsByUser.set(userId, (socketsByUser.get(userId) || 0) + 1);
    socket.on('disconnect', () => {
      const left = (socketsByUser.get(userId) || 1) - 1;
      if (left > 0) socketsByUser.set(userId, left);
      else socketsByUser.delete(userId);
    });
    socket.join(`user:${userId}`);
    limitEvents(socket);

    socket.on('room:watch', async (code, options, ack) => {
      if (typeof options === 'function') [ack, options] = [options, {}];
      const reply = typeof ack === 'function' ? ack : () => {};
      const sync = options?.sync !== false;
      try {
        const user = await findActiveUser(userId);
        if (!user) return reply({ ok: false, message: 'Please log in again.' });
        const { room, player } = await rooms.getRoomForViewer(code, user);

        for (const channel of socket.rooms) {
          if (channel.startsWith('room:')) socket.leave(channel);
        }
        socket.join(`room:${room.session_id}`);
        if (!player) socket.join(`room:${room.session_id}:teacher`);
        reply({
          ok: true,
          scoreboard: sync ? await rooms.getScoreboard(room.session_id) : null,
          you: player ? player.session_player_id : null,
          activity: player ? null : activity.get(room.session_id) || [],
        });
      } catch (err) {
        reply({ ok: false, message: err.status ? err.message : 'Could not load this room.' });
      }
    });

    socket.on('dashboard:watch', async (options, ack) => {
      if (typeof options === 'function') [ack, options] = [options, {}];
      const reply = typeof ack === 'function' ? ack : () => {};
      const sync = options?.sync !== false;
      try {
        const user = await findActiveUser(userId);
        if (!user || user.role !== 'teacher') return reply({ ok: false, message: 'Teachers only.' });
        socket.join(`teacher:${user.id}`);
        reply({ ok: true, rooms: sync ? await rooms.getTeacherRooms(user.id) : null });
      } catch {
        reply({ ok: false, message: 'Could not load your rooms.' });
      }
    });
  });

  return io;
}

function pushRoom(sessionId, event = null, extra = {}) {
  if (!io) return Promise.resolve();
  return inOrder(`room:${sessionId}`, async () => {
    try {
      const scoreboard = await rooms.getScoreboard(sessionId);
      io.to(`room:${sessionId}`).emit('room:update', { scoreboard, event, ...extra });
    } catch (err) {
      console.error('Live update failed:', err);
    }
  });
}

function pushActivity(sessionId, item) {
  const entry = { ...item, at: new Date().toISOString() };
  const list = [entry, ...(activity.get(sessionId) || [])].slice(0, ACTIVITY_LIMIT);
  activity.delete(sessionId);
  activity.set(sessionId, list);
  if (activity.size > ACTIVITY_ROOMS) activity.delete(activity.keys().next().value);
  if (io) io.to(`room:${sessionId}:teacher`).emit('room:activity', entry);
}

function pushDashboard(teacherId) {
  if (!io) return Promise.resolve();
  return inOrder(`teacher:${teacherId}`, async () => {
    try {
      io.to(`teacher:${teacherId}`).emit('dashboard:update', { rooms: await rooms.getTeacherRooms(teacherId) });
    } catch (err) {
      console.error('Dashboard update failed:', err);
    }
  });
}

async function disconnectUser(userId, exceptSessionId = null) {
  if (!io) return;
  const sockets = await io.in(`user:${userId}`).fetchSockets();
  for (const socket of sockets) {
    if (socket.data.sessionId !== exceptSessionId) socket.disconnect(true);
  }
}

module.exports = { initRealtime, pushRoom, pushActivity, pushDashboard, disconnectUser };
