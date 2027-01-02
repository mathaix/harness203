import patch from '../../tools/canvas-patch/tool.json' with { type: 'json' };
import scene from '../../tools/video-scene/tool.json' with { type: 'json' };
import grid from '../../tools/browser-layout/tool.json' with { type: 'json' };
import { check } from '../../tools/browser-layout/check.js';
import { arrangementFor } from '../../tools/browser-layout/arrangement.js';
import { orbitFrame } from '../layout/timeline.js';

// Reuse the scene grammar. Empty lists explicitly remove cards and drawings.
const { cards, draw, tracks, spotlight, signals } = scene.parameters.arrangement.properties;
const when = spotlight.properties.when;
export const patchFields = { ...patch.parameters, tracks, cards: { ...cards, minItems: 0 }, draw: { ...draw, minItems: 0 },
  signals: { ...signals, minItems: 0 },
  spotlight: { ...spotlight, properties: { ...spotlight.properties, when: { ...when, enum: [...when.enum, 'off'] } } } };
const ringFields = ['primary', 'orbit_seconds'];
const anchored = grid.parameters.arrangement.properties.anchor.enum;

function sameLayout(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameLayout(a[key], b[key]));
}

export function patchLayout(current, changes, count, follow) {
  check(changes, { type: 'object', properties: patchFields }, 'patch');
  const { shape, cinema, volumes, media, ...fields } = changes;
  if (!Object.keys(changes).length) throw new Error('Give at least one canvas change.');
  if (volumes && volumes.length !== count) throw new Error('Give one volume per video.');
  if (fields.spotlight?.when === 'off') {
    if (fields.spotlight.seconds !== undefined) throw new Error('Omit seconds when turning the spotlight off.');
    if (!current?.spotlight) delete fields.spotlight;
  }
  if (!shape && !Object.keys(fields).length && (!media || !current)) return current;
  if (shape && fields.tracks) throw new Error('Choose a shape or tracks, not both.');
  const next = { ...current };
  delete next.cinema;
  if (shape || fields.tracks) {
    for (const key of ['anchor', 'primary', 'rows', 'weights', 'overlap', 'tracks', 'orbit_seconds', 'connectors']) delete next[key];
  }
  for (const key of ['cards', 'draw', 'signals']) {
    if (fields[key]?.length === 0) { delete next[key]; delete fields[key]; }
  }
  Object.assign(next, fields);
  if (next.spotlight?.when === 'off') delete next.spotlight;
  const total = count + (next.cards?.length ?? 0);
  if (total !== count + (current?.cards?.length ?? 0)) delete next.layers;
  if (shape && anchored.includes(shape)) next.anchor = shape;
  const animated = shape && !anchored.includes(shape) && shape !== 'grid';
  if (animated || (shape === 'grid' && (next.cards || next.draw))) {
    next.tracks = [{ frames: [{ at: 0, shape }] }];
  }
  if (!next.tracks && (next.cards || next.draw || follow || next.spotlight || next.signals)) {
    if (next.anchor && next.anchor !== 'center') throw new Error('Choose shape ring to use a spotlight, cards or drawings with a center.');
    if (next.overlap !== undefined) throw new Error('Choose shape ring to switch from overlap to cards or drawings.');
    const wantsCenter = next.spotlight || next.signals?.some(r => r.actions.includes('center'));
    const centered = next.anchor || next.connectors || next.orbit_seconds || (wantsCenter && !shape);
    next.tracks = [{ frames: [{ at: 0, shape: centered ? 'ring' : 'grid' }] }];
    delete next.anchor;
    delete next.rows;
    delete next.weights;
  }
  if (!next.tracks) {
    if (next.orbit_seconds === 0) delete next.orbit_seconds;
    if (next.primary && !next.anchor) next.anchor = 'center';
    const result = arrangementFor(next, count, grid.parameters.arrangement);
    return sameLayout(current, result) ? current : result;
  }

  // Short ring instructions compile to the same timeline as custom groups.
  const [group] = next.tracks;
  const ring = next.tracks.length === 1 && group.frames[0].shape === 'ring' &&
    group.frames.every(frame => !frame.shape || frame.shape === 'ring');
  if (follow && (!ring || next.cards)) throw new Error('Follow audio needs a single ring of videos.');
  if (!ring && (next.connectors || ringFields.some(key => next[key] !== undefined))) {
    throw new Error('Choose shape ring for a center, orbit or connecting lines.');
  }
  if (next.primary || next.orbit_seconds !== undefined) {
    const frames = group.frames.map(f => next.primary ? { ...f, primary: next.primary } : f);
    let repeat = group.repeat ?? 'once';
    if (next.orbit_seconds !== undefined) {
      frames.splice(1);
      if (next.orbit_seconds) frames.push(orbitFrame(next.orbit_seconds, total));
      repeat = next.orbit_seconds ? 'loop' : 'once';
    }
    next.tracks = [{ ...group, frames, repeat }];
    for (const key of ringFields) delete next[key];
  }
  const { connectors, ...layout } = next;
  const result = arrangementFor(layout, count, scene.parameters.arrangement);
  if (connectors) result.connectors = true;
  return sameLayout(current, result) ? current : result;
}
