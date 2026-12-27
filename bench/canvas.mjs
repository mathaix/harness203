// Measure the same grid between actual chat turns. The intermediate
// change and its undo must both work, even if the final image looks right.
export function canvasCheck(prompts) {
  let original, frames, turn = 0;
  return async (grids, row) => {
    const [grid] = grids;
    if (grids.length !== 1 || (original && original !== grid)) throw new Error('Expected one persistent canvas');
    original = grid;
    frames ??= await grid.locator('main iframe').elementHandles();
    if (frames.length !== 5 || !(await Promise.all(frames.map(f => f.evaluate(el => el.isConnected)))).every(Boolean)) {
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
    if (state.audio !== '0' || (turn === 1 ? !state.center || state.lines !== 4 : !state.left || state.lines !== 0)) {
      row.failed.push('wrong canvas placement, connectors or audio on turn ' + (turn + 1));
    }
    return prompts[turn++];
  };
}
