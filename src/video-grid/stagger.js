// The first available player may spend seconds buffering. Count gaps from its
// playing event, including on resume, so the next copy can't catch up.
export function stagger(gap) {
  const waiting = new Map();
  let lead, started, lastAttempt;
  let elapsed = 0;

  function pause() {
    if (started !== undefined) elapsed += performance.now() - started;
    started = lead = undefined;
    for (const entry of waiting.values()) clearTimeout(entry.timer);
    waiting.clear();
  }
  function cancel(tile) {
    if (tile === lead) return pause();
    clearTimeout(waiting.get(tile)?.timer);
    waiting.delete(tile);
  }
  function playing(tile) {
    if (tile !== lead) return cancel(tile);
    lead = undefined;
    started = performance.now();
    for (const [copy, entry] of waiting) {
      entry.timer = setTimeout(() => {
        waiting.delete(copy);
        copy.player.send('play');
      }, entry.delay);
    }
  }
  const replay = tiles => !waiting.size && tiles.some(t => t.state === 'ended') &&
    tiles.every(t => ['ended', 'error', 'manual', 'blocked', 'ready'].includes(t.state));
  function play(tiles) {
    if (waiting.size) {
      // A provider can ignore play without reporting a blocked start.
      // Retry only the pending lead. Coalesce double clicks.
      if (lead && performance.now() - lastAttempt >= 250) {
        lastAttempt = performance.now();
        lead.player.send('play');
      }
      return;
    }
    const restarting = replay(tiles);
    if (restarting) {
      started = undefined;
      elapsed = 0;
    }
    // While later copies finish, restarting the earlier ones would
    // collapse their offsets. Ordinary independent videos can replay.
    const playable = tile => tile.player.send && tile.state !== 'error' &&
      (!gap || restarting || tile.state !== 'ended');
    const firstIndex = tiles.findIndex(playable);
    if (firstIndex < 0) return;
    const first = tiles[firstIndex];
    const staggered = gap && started === undefined;
    if (staggered) {
      // Skip unavailable opening slots without counting them twice if
      // the new lead was already playing before Pause all.
      elapsed = Math.max(elapsed, firstIndex * gap);
      lead = first;
      lastAttempt = performance.now();
    }
    tiles.forEach((tile, i) => {
      if (!playable(tile) || (gap && tile.state === 'playing')) return;
      const delay = i * gap - elapsed;
      if (staggered && delay > 0) waiting.set(tile, { delay });
      else tile.player.send('play');
    });
    // A player already running may not emit another state change.
    if (staggered && first.state === 'playing') playing(first);
  }
  return { play, playing, pause, cancel, replay };
}
