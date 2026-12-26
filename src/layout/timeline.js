import { shapeLayout, fitTransform } from './shapes.js';

const defaults = { shape: 'grid', x: 50, y: 50, radius: 1, scale: 1, phase: 0, rotate: 0, opacity: 1 };
const mix = (a, b, t) => a + (b - a) * t;

function localTime(seconds, duration, repeat) {
  if (!duration) return 0;
  if (repeat === 'loop') return seconds % duration;
  if (repeat === 'alternate') return duration - Math.abs(seconds % (2 * duration) - duration);
  return Math.min(duration, seconds);
}

// Lower the simple orbit to a track once. Only the easing and default
// stacking differ from a ring written with explicit keyframes.
export function sceneTracks(hints, count) {
  if (hints.tracks) return hints.tracks;
  const frames = [{ at: 0, shape: 'ring', primary: hints.primary ?? 1 }];
  if (hints.orbit_seconds) frames.push({ at: hints.orbit_seconds * (count - 1), phase: 360, ease: 'stations' });
  return [{ frames, repeat: hints.orbit_seconds ? 'loop' : 'once', overlap: hints.overlap, centerBehind: true }];
}

function ease(kind, t, count) {
  if (kind === 'smooth') return t * t * (3 - 2 * t);
  if (kind === 'step') return Math.floor(t);
  if (kind === 'stations') {
    const cycle = 2 * Math.PI * (count - 1);
    return t - .55 * Math.sin(cycle * t) / cycle;
  }
  return t;
}

function compileTrack(width, height, ratios, gap, track) {
  const ids = track.tiles ?? ratios.map((_, i) => i + 1);
  const pictures = ids.map(id => ratios[id - 1]);
  let state = { ...defaults, primary: ids[0] };
  const frames = track.frames.map(({ ease = 'linear', ...frame }) => {
    state = { ...state, ...frame };
    const layout = shapeLayout(width, height, pictures, state.shape, ids.indexOf(state.primary), gap, track.overlap);
    return { ...state, layout, ease };
  });
  const duration = frames.at(-1).at;

  return (time, tiles) => {
    const at = localTime(time, duration, track.repeat);
    const i = frames.findIndex(f => f.at >= at);
    const a = frames[Math.max(0, i - 1)], b = frames[i];
    const u = i ? (at - a.at) / (b.at - a.at) : 0;
    const t = ease(b.ease, u, ids.length);
    const value = key => mix(a[key], b[key], t);
    // Interpolate angles before sampling a path. A 360° turn ends at
    // the same point but must travel all the way around to get there.
    const phase = value('phase'), radius = value('radius'), scale = value('scale');
    const current = t < .5 ? a : b;
    ids.forEach((id, j) => {
      const start = a.layout(j, phase), end = b.layout(j, phase);
      const primary = current.shape === 'ring' && current.primary === id;
      tiles[id - 1] = fitTransform({
        index: id - 1, primary, layer: primary !== !!track.centerBehind ? 2 : 1,
        x: width * value('x') / 100 + (mix(start.x, end.x, t) - width / 2) * radius,
        y: height * value('y') / 100 + (mix(start.y, end.y, t) - height / 2) * radius,
        width: mix(start.width, end.width, t) * scale,
        height: mix(start.height, end.height, t) * scale,
        rotate: value('rotate'), opacity: value('opacity'),
      }, width, height);
    });
  };
}

// The same time produces the same picture after a resize, pause or replay.
export function timeline(width, height, ratios, hints) {
  const groups = hints.tracks.map(track => compileTrack(width, height, ratios, hints.gap, track));
  return seconds => {
    const tiles = [];
    for (const sample of groups) sample(seconds, tiles);
    if (hints.layers) hints.layers.forEach((id, layer) => { tiles[id - 1].layer = layer + 1; });
    return tiles;
  };
}
