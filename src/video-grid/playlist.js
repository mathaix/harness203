// Only the grid's Play playlist button arms a run. An embed may report
// its own finish, never choose the next destination or launch a run.
export function playlist(tiles, select) {
  let cursor = 0, armed = false, started = false;
  const available = (tile, i) => i >= cursor && tile.player.send && tile.state !== 'error';

  function pause() {
    armed = started = false;
  }

  function start(manual = false) {
    if (manual && !tiles.some(available)) cursor = 0;
    cursor = tiles.findIndex(available);
    if (cursor < 0) {
      cursor = 0;
      pause();
      return;
    }
    if (manual) {
      for (const [i, other] of tiles.entries()) {
        if (i !== cursor && ['playing', 'buffering'].includes(other.state)) other.player.send('pause');
      }
    }
    const tile = tiles[cursor];
    select(cursor);
    armed = true;
    started = tile.state === 'playing';
    if (!started) tile.player.send('play');
  }

  function changed(index) {
    if (!armed || index !== cursor) return;
    const state = tiles[index].state;
    if (state === 'playing') started = true;
    if (state === 'paused' || state === 'blocked') started = false;
    if (state === 'error') pause();
    if (state === 'ended' && started) {
      cursor++;
      start();
    }
  }
  function reset() {
    pause();
    cursor = 0;
  }
  return { play: () => start(true), pause, changed, reset };
}
