import { manualPlayback } from './videos.js';

export function checkSignalSources(layout, sources, follow) {
  if (!layout?.signals && !layout?.spotlight) return;
  if (sources.every(manualPlayback)) throw new Error('Playback signals need a YouTube or TikTok video.');
  for (const rule of layout.signals ?? []) {
    if (rule.fade_seconds && sources.some(s => s.provider !== 'YouTube')) throw new Error('Signal fades need all YouTube videos.');
    if (follow && rule.actions.includes('audio')) throw new Error('Choose Follow center or an audio signal.');
  }
}

export function sceneFor({ tracks, cards, draw, spotlight, signals = [] }, videoCount) {
  for (const card of cards ?? []) {
    if (Object.keys(card).length !== 2 || card.table?.some(row => row.length !== card.table[0].length)) {
      throw new Error('Use a title and one card body. Keep table rows the same length.');
    }
  }
  const count = videoCount + (cards?.length ?? 0);
  const all = Array.from({ length: count }, (_, i) => i + 1);
  const actions = new Set(spotlight ? ['center'] : []);
  for (const rule of signals) {
    for (const action of rule.actions) {
      if (actions.has(action)) throw new Error('Use only one rule for ' + action + '.');
      actions.add(action);
    }
    if (rule.fade_seconds && (!rule.actions.includes('audio') || rule.fade_seconds > rule.seconds)) {
      throw new Error('Use fade_seconds with audio, within the interval.');
    }
  }
  for (const rule of spotlight ? [...signals, spotlight] : signals) {
    if ((rule.when === 'interval') !== (rule.seconds !== undefined)) throw new Error('Give seconds only for an interval, from 2 to 3600.');
  }
  const groups = tracks ?? [{ frames: [{ at: 0, shape: actions.has('center') ? 'ring' : 'grid' }] }];
  if (actions.has('center')) {
    const { frames, tiles } = groups[0];
    const first = frames[0].primary ?? tiles?.[0] ?? 1;
    if (groups.length !== 1 || frames[0].shape !== 'ring' || first > videoCount ||
        frames.some(f => (f.shape && f.shape !== 'ring') || (f.primary && f.primary !== first))) {
      throw new Error('A spotlight needs one ring with a video at center. Remove timed primary changes.');
    }
  }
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
