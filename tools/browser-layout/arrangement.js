import { check } from './check.js';
import { sceneFor } from './scene.js';

// The manifest owns field types and bounds. Only relationships between
// fields and the number of approved tiles need additional checks here.
export function arrangementFor(input, count, schema) {
  if (input === undefined) return;
  check(input, schema, 'arrangement');
  const result = structuredClone(input);
  const { layers, primary, weights, rows, orbit_seconds, connectors, overlap } = result;
  const total = count + (result.cards?.length ?? 0);
  if (layers && (layers.length !== total || layers.some(id => id > total))) {
    throw new Error('List every tile number once, back to front.');
  }
  if (schema.properties.tracks) {
    if (!result.tracks && !result.cards && !result.draw && !result.spotlight && !result.signals) throw new Error('Supply tracks, cards, drawings or playback signals for a scene.');
    return { ...result, ...sceneFor(result, count) };
  }
  if (orbit_seconds !== undefined || connectors || overlap !== undefined || layers) {
    result.anchor ??= 'center';
    if (result.anchor !== 'center' || rows || weights) {
      throw new Error('A ring needs a center video. Omit rows, weights and other anchors.');
    }
  }
  const { anchor } = result;
  if (primary && (!anchor || primary > count)) throw new Error('Choose an anchor and a video number starting at 1.');
  if (anchor === 'center' && count === 2) throw new Error('Use at least three videos to center one between the others.');
  if (weights && weights.length !== count) throw new Error(`Supply ${count} weights, one per tile including the main video.`);
  if (rows) {
    if (anchor === 'center') throw new Error('Omit arrangement.rows for a centered video. The browser places its companions.');
    const remaining = count - (anchor ? 1 : 0);
    if (rows.reduce((a, b) => a + b, 0) !== remaining) {
      throw new Error(`Row counts must total ${remaining}.` + (anchor ? ' Exclude the anchored video.' : ' Count every video.'));
    }
  }
  return result;
}
