// A spotlight can select an existing video, never start it. Time counts
// only during playback and the layout owns the timer's lifetime.
export function spotlight(rule, first, select, signal) {
  let current = first, playing = [];
  const period = (rule.seconds ?? 0) * 1000;
  let timer, started, remaining = period;
  function center(index) {
    if (index === current) return;
    current = index;
    select(index);
  }
  function stop() {
    clearTimeout(timer);
    if (started !== undefined) remaining = Math.max(0, remaining - (performance.now() - started));
    started = undefined;
  }
  function schedule() {
    started = performance.now();
    timer = setTimeout(() => {
      center(playing.find(i => i > current) ?? playing[0]);
      remaining = period;
      schedule();
    }, remaining);
  }
  signal.addEventListener('abort', stop, { once: true });
  return (tiles, changed) => {
    if (signal.aborted) return;
    playing = tiles.flatMap((tile, i) => tile.state === 'playing' ? [i] : []);
    if (!playing.length) return stop();
    if (rule.when === 'playing') {
      if (playing.includes(changed)) center(changed);
      else if (changed === undefined && !playing.includes(current)) center(playing[0]);
    } else if (started === undefined && (changed === undefined || playing.includes(changed))) {
      // Pause acknowledgements arrive one by one. Only a fresh playing
      // event or installing the rule on a running grid can start the timer.
      schedule();
    }
  };
}

// Each event picks one target. Actions share it, but never dispatch player
// commands or fire more events. Only the playlist can start another video.
export function bindSignals(hints, first, apply, signal) {
  const rules = [...(hints.signals ?? [])];
  if (hints.spotlight) rules.push({ ...hints.spotlight, actions: ['center'] });
  if (!rules.length) return {};
  const listeners = rules.map(rule => {
    let last = first;
    function fire(index, from = last) {
      if (index < 0 || signal.aborted) return;
      apply(rule, index, from);
      last = index;
    }
    if (rule.when === 'interval') return { update: spotlight(rule, first, fire, signal) };
    if (rule.when === 'select') return { select: fire };
    let started = new WeakSet();
    return { update(tiles, i) {
      if (!tiles.length) {
        started = new WeakSet();
        return;
      }
      if (i === undefined) {
        const active = tiles.findIndex(t => t.state === 'playing');
        if (rule.when === 'playing' && active >= 0) fire(tiles[last]?.state === 'playing' ? last : active);
        tiles.forEach(t => { if (t.state === 'playing') started.add(t); });
        return;
      }
      const tile = tiles[i];
      if (tile.state === 'playing') {
        started.add(tile);
        if (rule.when === 'playing') fire(i);
      } else if (tile.state !== 'buffering' && started.delete(tile) && rule.when === 'ended' && tile.state === 'ended') {
        fire(tiles.findIndex((t, j) => j > i && t.player.send && t.state !== 'error'), i);
      }
    } };
  });
  return {
    playback(tiles, index) { for (const listener of listeners) listener.update?.(tiles, index); },
    select(index) {
      for (const listener of listeners) listener.select?.(index);
      return rules.some(rule => rule.when === 'select' && rule.actions.includes('audio'));
    },
  };
}
