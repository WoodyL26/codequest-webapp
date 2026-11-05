const RETRY_FIRST_MS = 2000;
const RETRY_MAX_MS = 30000;
const WATCH_ATTEMPTS = 5;

function connect() {
  return window.io({
    transports: ['websocket', 'polling'],
    extraHeaders: { 'ngrok-skip-browser-warning': '1' },
  });
}

function keepConnected(socket, onStatus) {
  let delay = RETRY_FIRST_MS;
  const retry = () => {
    setTimeout(() => {
      if (!socket.connected) socket.connect();
    }, delay);
    delay = Math.min(delay * 2, RETRY_MAX_MS);
  };
  socket.on('connect', () => {
    delay = RETRY_FIRST_MS;
  });
  socket.on('connect_error', (err) => {
    if (err?.message === 'Please log in.') {
      onStatus('error', 'Please log in again.');
      location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
      return;
    }
    onStatus('offline');
    if (!socket.active) retry();
  });
  socket.on('disconnect', (reason) => {
    if (reason === 'io client disconnect') return onStatus('closed');
    onStatus('offline');
    if (reason === 'io server disconnect') retry();
  });
}

function joinWithRetry(socket, emit, onStatus, fallbackMessage) {
  const join = (attempt) => {
    emit((reply) => {
      if (reply?.ok) return;
      onStatus('error', reply?.message || fallbackMessage);
      if (attempt < WATCH_ATTEMPTS && socket.connected) setTimeout(() => join(attempt + 1), 3000);
    });
  };
  socket.on('connect', () => join(1));
}

export function watchRoom(code, { onUpdate, onStatus = () => {}, onActivity = null }) {
  const socket = connect();
  keepConnected(socket, onStatus);
  joinWithRetry(
    socket,
    (done) =>
      socket.emit('room:watch', code, { sync: true }, (reply) => {
        done(reply);
        if (!reply?.ok) return;
        onStatus('live');
        if (reply.scoreboard) onUpdate(reply.scoreboard, { event: null, you: reply.you });
        if (reply.activity && onActivity) onActivity(reply.activity, { replace: true });
      }),
    onStatus,
    'Could not load this room.',
  );
  socket.on('room:update', ({ scoreboard, event, skipped }) => onUpdate(scoreboard, { event, skipped }));
  if (onActivity) socket.on('room:activity', (item) => onActivity([item], { replace: false }));
  return socket;
}

export function watchDashboard({ onUpdate, onStatus = () => {} }) {
  const socket = connect();
  keepConnected(socket, onStatus);
  joinWithRetry(
    socket,
    (done) =>
      socket.emit('dashboard:watch', { sync: true }, (reply) => {
        done(reply);
        if (!reply?.ok) return;
        onStatus('live');
        if (reply.rooms) onUpdate(reply.rooms);
      }),
    onStatus,
    'Could not load your rooms.',
  );
  socket.on('dashboard:update', ({ rooms }) => onUpdate(rooms));
  return socket;
}

export function showConnection(pill, status) {
  pill.hidden = status === 'closed';
  if (status === 'live') {
    pill.className = 'pill pill--live';
    pill.textContent = 'Live';
  } else {
    pill.className = 'pill pill--offline';
    pill.textContent = status === 'error' ? 'Not connected' : 'Reconnecting…';
  }
}
