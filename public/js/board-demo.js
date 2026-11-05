import { loadBoard, placeTokens, renderTrack } from './track.js';

const START_POSITIONS = [2, 6, 11, 17];
const COLOURS = ['red', 'blue', 'green', 'yellow'];
const NAMES = ['Aina', 'Ben', 'Chloe', 'Dan'];
const HOP_MS = 380;
const TURN_GAP_MS = 650;
const FINISH = 30;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function flash(el, className, ms) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), ms);
}

export async function startBoardDemo(container) {
  if (!container) return;
  const spaces = await loadBoard();
  const cells = renderTrack(container, spaces);
  const typeOf = new Map(spaces.map((s) => [s.spaceNo, s.type]));
  const players = COLOURS.map((colour, i) => ({ playerId: i, name: NAMES[i], colour, position: START_POSITIONS[i] }));
  placeTokens(cells, null, players);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const visible = () => !document.hidden && container.offsetParent !== null;

  for (let turn = 0; ; turn++) {
    if (!visible()) {
      await sleep(1000);
      continue;
    }
    const player = players[turn % players.length];
    const roll = 1 + Math.floor(Math.random() * 3);

    for (let step = 0; step < roll; step++) {
      player.position = player.position >= FINISH ? 1 : player.position + 1;
      placeTokens(cells, null, players);
      flash(cells.get(player.position)?.querySelector(`.token--${player.colour}`), 'token--hop', HOP_MS);
      await sleep(HOP_MS);
    }

    const landed = cells.get(player.position);
    const type = player.position === FINISH ? 'finish' : typeOf.get(player.position);
    if (type === 'boost' || type === 'finish') flash(landed, 'track-space--glow', 900);
    if (type === 'bug') flash(landed, 'track-space--shake', 500);
    await sleep(TURN_GAP_MS);
  }
}
