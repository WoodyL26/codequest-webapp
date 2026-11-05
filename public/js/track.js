import { api } from './api.js';

const CACHE_KEY = 'cq.board';

export async function loadBoard() {
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) return JSON.parse(cached);
  } catch {
  }
  const { spaces } = await api('/api/board');
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(spaces));
  } catch {
  }
  return spaces;
}

function snakeOrder(spaces) {
  const rows = [spaces.slice(0, 10), spaces.slice(10, 20).reverse(), spaces.slice(20, 30)];
  return rows.flat();
}

export function placeTokens(cells, startZone, players, youId = null) {
  cells.forEach((cell) => cell.querySelector('.track-tokens')?.remove());
  startZone?.querySelectorAll('.token').forEach((t) => t.remove());

  for (const p of players) {
    const token = document.createElement('span');
    token.className = `token token--${p.colour}${p.playerId === youId ? ' token--you' : ''}`;
    token.title = p.name ? `${p.name} (${p.colour})` : p.colour;
    token.textContent = p.name ? p.name.trim().charAt(0).toUpperCase() : '';
    if (p.position === 0) {
      startZone?.append(token);
      continue;
    }
    const cell = cells.get(p.position);
    if (!cell) continue;
    let holder = cell.querySelector('.track-tokens');
    if (!holder) {
      holder = document.createElement('span');
      holder.className = 'track-tokens';
      cell.append(holder);
    }
    holder.append(token);
  }
}

export function renderTrack(container, spaces) {
  const cells = new Map();
  container.replaceChildren();
  for (const space of snakeOrder(spaces)) {
    const cell = document.createElement('div');
    cell.className = `track-space track-space--${space.type}`;
    if (space.spaceNo === 10 || space.spaceNo === 20) cell.classList.add('track-space--turn');
    cell.textContent = space.spaceNo;
    if (space.spaceNo === 30) {
      cell.classList.add('track-space--finish');
      const label = document.createElement('span');
      label.className = 'track-label';
      label.textContent = 'Finish';
      cell.append(label);
    }
    cell.title = `Space ${space.spaceNo}${space.type === 'normal' ? '' : ` (${space.type})`}`;
    container.append(cell);
    cells.set(space.spaceNo, cell);
  }
  return cells;
}
