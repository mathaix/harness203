// The first player may spend seconds buffering. Count the gaps from its
// playing event, including on resume, so the next copy can't catch up.
export function stagger(gap) {
  const waiting = new Map();
  let lead, started;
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
  function play(tiles) {
    if (waiting.size) return;
    if (tiles.every(t => ['ended', 'error', 'manual'].includes(t.state))) {
      started = undefined;
      elapsed = 0;
    }
    const first = tiles[0];
    const staggered = gap && first.player.send && first.state !== 'error' && started === undefined;
    if (staggered) lead = first;
    tiles.forEach((tile, i) => {
      if (!tile.player.send || tile.state === 'error') return;
      const delay = i * gap - elapsed;
      if (staggered && delay > 0 && tile.state !== 'playing') waiting.set(tile, { delay });
      else tile.player.send('play');
    });
    // A player already running may not emit another state change.
    if (staggered && first.state === 'playing') playing(first);
  }
  return { play, playing, pause, cancel };
}
