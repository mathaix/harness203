// The layouts the Arrange panel offers. Each is an ordinary canvas patch,
// so the grid checks it exactly as it checks an edit from Chat.
const paths = ['circle', 'arc', 'spiral', 'scatter'];
export const presets = [
  { name: 'Grid', lead: false, change: { shape: 'grid' } },
  { name: 'Left', lead: true, change: { shape: 'left' } },
  { name: 'Center', lead: true, change: { shape: 'center' } },
  { name: 'Ring', lead: true, change: { shape: 'ring' } },
  { name: 'Orbit', lead: true, change: { shape: 'ring', orbit_seconds: 8 } },
  { name: 'Circle', lead: false, change: { shape: 'circle' } },
  { name: 'Arc', lead: false, change: { shape: 'arc' } },
  { name: 'Spiral', lead: false, change: { shape: 'spiral' } },
  { name: 'Scatter', lead: false, change: { shape: 'scatter' } },
];

// Keep the featured video when moving between layouts that have one.
export const patchFor = ({ lead, change }, featured) => lead && featured > 1 ? { ...change, primary: featured } : change;

// The one-based featured tile, or 0 when every tile is a peer.
export function leadOf(layout) {
  if (!layout) return 0;
  const [track] = layout.tracks ?? [];
  if (track) return layout.tracks.length === 1 && track.frames[0].shape === 'ring' ? track.frames[0].primary ?? track.tiles?.[0] ?? 1 : 0;
  return layout.anchor ? layout.primary ?? 1 : 0;
}

// Name the preset a layout matches. A custom scene from Chat matches none.
export function presetOf(layout) {
  if (!layout) return 'Grid';
  const { tracks, anchor, orbit_seconds, rows, weights, overlap, layers } = layout;
  if (rows || weights || overlap !== undefined || layers) return '';
  if (!tracks) {
    if (orbit_seconds) return 'Orbit';
    if (layout.connectors) return 'Ring';
    return !anchor ? 'Grid' : anchor === 'left' ? 'Left' : anchor === 'center' ? 'Center' : '';
  }
  const [{ frames, repeat }] = tracks;
  const [first, turn] = frames;
  const shape = first.shape ?? 'grid';
  if (tracks.length > 1 || Object.keys(first).some(key => !['at', 'shape', 'primary'].includes(key))) return '';
  if (frames.length === 1) return shape === 'ring' ? 'Ring' : shape === 'grid' ? 'Grid' : paths.includes(shape) ? shape[0].toUpperCase() + shape.slice(1) : '';
  return shape === 'ring' && frames.length === 2 && repeat === 'loop' && turn.phase === 360 && turn.ease === 'stations' ? 'Orbit' : '';
}

// Try the gentlest change first: keep the layout and move the lead.
export function featureChanges(layout, tile) {
  return [{ primary: tile }, ...(layout?.tracks ? [{ shape: 'ring', primary: tile }] : []),
    { shape: 'center', primary: tile }, { shape: 'left', primary: tile }];
}

// One pass of the slowest group, and each time worth a tick on the slider:
// every keyframe, and every stop of a ring that pauses at its stations.
export function motionSpan(tracks, total) {
  const cycle = Math.max(...tracks.map(({ frames, repeat }) => frames.at(-1).at * (repeat === 'alternate' ? 2 : 1)));
  const marks = new Set();
  for (const { frames, repeat, tiles } of tracks) {
    const end = frames.at(-1).at, stops = (tiles?.length ?? total) - 1;
    frames.forEach((frame, i) => {
      const from = i ? frames[i - 1].at : frame.at;
      for (let stop = 1; stop <= (frame.ease === 'stations' ? stops : 1); stop++) {
        const at = frame.ease === 'stations' ? from + (frame.at - from) * stop / stops : frame.at;
        marks.add(at);
        if (repeat === 'alternate') marks.add(2 * end - at);
      }
    });
  }
  return { cycle, marks: [...marks].filter(at => at <= cycle).sort((a, b) => a - b) };
}
