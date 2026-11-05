export function clock(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function skipMessage(skipped) {
  return skipped.overtimeSeconds > 0
    ? `${skipped.by} skipped your turn because you went over the ${clock(skipped.limitSeconds)} time limit by ${clock(skipped.overtimeSeconds)}.`
    : `${skipped.by} skipped your turn.`;
}

export function createTurnTimer(el, { onTick = () => {} } = {}) {
  let startedAt = null;
  let limit = null;
  let interval = null;

  function render() {
    if (startedAt === null) {
      el.hidden = true;
      return;
    }
    const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
    const left = limit ? limit - elapsed : null;
    el.hidden = false;
    if (!limit) {
      el.textContent = `⏱ ${clock(elapsed)} (no time limit)`;
      el.className = 'turn-timer';
    } else if (left >= 0) {
      el.textContent = `⏱ ${clock(left)} left`;
      el.className = `turn-timer${left <= 20 ? ' turn-timer--low' : ''}`;
    } else {
      el.textContent = `⏱ Overtime +${clock(-left)}`;
      el.className = 'turn-timer turn-timer--over';
    }
    onTick({ elapsed, limit, left, overtime: left !== null && left < 0 ? -left : 0 });
  }

  return {
    set(turn) {
      if (!turn || turn.elapsedSeconds === null || turn.elapsedSeconds === undefined) {
        startedAt = null;
        clearInterval(interval);
        interval = null;
      } else {
        startedAt = Date.now() - turn.elapsedSeconds * 1000;
        limit = turn.limitSeconds;
        interval ??= setInterval(render, 1000);
      }
      render();
    },
  };
}
