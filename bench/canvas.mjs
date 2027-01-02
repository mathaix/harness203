// Compare the entire piecewise-linear schedule. A redundant hold is
// harmless, but even a short dip between requested times changes the mix.
export function approvedMix(text, { volumes, keyframes }) {
  const start = volumes.map(n => n + '%').join(', ');
  if (!text.includes('Mix in video order at ' + start + ' of master')) return false;
  const initial = { at: 0, volumes };
  const expected = [initial, ...keyframes], actual = [initial];
  let rest = text.split('Grid content ')[1] ?? '';
  for (;;) {
    const frame = /^(\d+(?:\.\d+)?) s · (\d+%(?:, \d+%)*)\s*/.exec(rest);
    if (!frame) break;
    const levels = frame[2].split(', ').map(n => parseInt(n, 10));
    if (levels.length !== volumes.length || +frame[1] <= actual.at(-1).at) return false;
    actual.push({ at: +frame[1], volumes: levels });
    rest = rest.slice(frame[0].length);
  }
  function matches(frames, point) {
    const i = frames.findIndex(f => f.at > point.at);
    if (i < 0) return frames.at(-1).volumes.join() === point.volumes.join();
    const a = frames[i - 1], b = frames[i];
    const t = (point.at - a.at) / (b.at - a.at);
    return point.volumes.every((v, j) => Math.abs(v - (a.volumes[j] + t * (b.volumes[j] - a.volumes[j]))) < 1e-8);
  }
  return actual.length > 1 && actual.every(f => matches(expected, f)) && expected.every(f => matches(actual, f));
}

// Measure the same grid between actual chat turns. The intermediate
// change and its undo must both work, even if the final image looks right.
export function canvasCheck(prompts, appendId) {
  let original, frames, turn = 0;
  return async (grids, row) => {
    const [grid] = grids;
    if (grids.length !== 1 || (original && original !== grid)) throw new Error('Expected one persistent canvas');
    original = grid;
    frames ??= await grid.locator('main iframe').elementHandles();
    if (frames.length !== (appendId ? 3 : 5) || !(await Promise.all(frames.map(f => f.evaluate(el => el.isConnected)))).every(Boolean)) {
      throw new Error('Canvas edit replaced players');
    }
    const state = await grid.evaluate(() => {
      const board = document.querySelector('main').getBoundingClientRect();
      const rects = [...document.querySelectorAll('main article')].map(el => el.getBoundingClientRect());
      const [first,, center] = rects;
      return {
        left: rects.slice(1).every(r => r.left >= first.right - 1 && r.width * r.height < first.width * first.height),
        center: Math.hypot(center.x + center.width / 2 - board.x - board.width / 2,
          center.y + center.height / 2 - board.y - board.height / 2) < 3 && center.width > first.width,
        lines: document.querySelectorAll('main line').length,
        audio: document.querySelector('#audio').value,
      };
    });
    (row.canvas ??= []).push(state);
    if (appendId) {
      state.players = await grid.locator('main iframe').evaluateAll(list => list.map(el => el.src.split('?')[0]));
    } else if (state.audio !== '0' || (turn === 1 ? !state.center || state.lines !== 4 : !state.left || state.lines !== 0)) {
      row.failed.push('wrong canvas placement, connectors or audio on turn ' + (turn + 1));
    }
    return prompts[turn++];
  };
}
