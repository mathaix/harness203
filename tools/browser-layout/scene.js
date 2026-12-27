export function sceneFor({ tracks, cards, draw }, videoCount) {
  for (const card of cards ?? []) {
    if (Object.keys(card).length !== 2 || card.table?.some(row => row.length !== card.table[0].length)) {
      throw new Error('Use a title and one card body. Keep table rows the same length.');
    }
  }
  const count = videoCount + (cards?.length ?? 0);
  const all = Array.from({ length: count }, (_, i) => i + 1);
  const groups = tracks ?? [{ frames: [{ at: 0, shape: 'grid' }] }];
  const ids = groups.flatMap(group => group.tiles ?? all);
  if (ids.length !== count || !all.every(id => ids.includes(id))) throw new Error('Include every tile exactly once across tracks.');
  for (const { tiles = all, frames, repeat = 'once' } of groups) {
    if (frames[0].at !== 0 || frames.some((f, i) => i && f.at <= frames[i - 1].at) ||
        (repeat !== 'once' && frames.at(-1).at < 1)) {
      throw new Error('Start at 0 and use increasing frame times. Repeats need at least one second.');
    }
    let shape = 'grid';
    for (const frame of frames) {
      shape = frame.shape ?? shape;
      if (shape === 'ring' && tiles.length < 3) throw new Error('Include at least three tiles in a ring.');
      if (frame.ease === 'stations' && shape !== 'ring') throw new Error('Use stations easing only on a ring.');
      if (frame.primary !== undefined && (shape !== 'ring' || !tiles.includes(frame.primary))) {
        throw new Error('Choose a primary from the tiles in this ring.');
      }
    }
  }
  for (const { kind, from, to, x, y, label } of draw ?? []) {
    const link = kind === 'line' || kind === 'arrow';
    if (kind === 'text') {
      if (!label || x === undefined || y === undefined || from || to) throw new Error('Give text a label and x,y percentages.');
    } else if (!all.includes(from) || x !== undefined || y !== undefined ||
        (link ? !all.includes(to) || from === to : to !== undefined)) {
      throw new Error('Connect two different tiles with from and to, or outline one with from.');
    }
  }
  return { tracks: groups, ...(draw && { draw }), ...(cards && { cards }) };
}
