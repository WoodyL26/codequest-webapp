import { api } from '../api.js';
import { initSession } from '../session.js';
import { renderGames } from '../history-list.js';
import { showPageError } from '../ui.js';

const q = (sel) => document.querySelector(sel);

async function main() {
  await initSession();
  try {
    const { summary, games } = await api('/api/users/me/history');
    q('[data-stat="games"]').textContent = summary.games;
    q('[data-stat="wins"]').textContent = summary.wins;
    q('[data-stat="totalPoints"]').textContent = summary.totalPoints;
    q('[data-stat="accuracy"]').textContent = summary.answered
      ? `${Math.round((summary.correct / summary.answered) * 100)}%`
      : '-';
    renderGames(q('[data-games]'), games);
    q('[data-empty]').hidden = games.length > 0;
  } catch (err) {
    const box = q('[data-page-error]');
    box.hidden = false;
    box.textContent = err.message;
  }
}

main().catch((err) => showPageError(err.message));
