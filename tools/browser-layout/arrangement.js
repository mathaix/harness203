// Accept geometry hints only. Copy the arrays so the approval and the
// receiving tab see the same values, even if the caller changes its input.
export function arrangementFor(input, count) {
  if (input === undefined) return;
  const { primary, weights, rows, aspect_ratio, gap, cinema, orbit_seconds, connectors, overlap, layers } = input;
  const valid = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const ring = orbit_seconds !== undefined || connectors === true || overlap !== undefined || layers !== undefined;
  const anchor = input.anchor === undefined && ring ? 'center' : input.anchor;
  if (ring && (anchor !== 'center' || rows !== undefined || weights !== undefined)) {
    throw new Error('A ring needs a center video. Omit rows, weights and other anchors.');
  }
  if (orbit_seconds !== undefined && !valid(orbit_seconds, 1, 120)) throw new Error('Use 1 to 120 whole seconds per orbit step.');
  if (connectors !== undefined && typeof connectors !== 'boolean') throw new Error('Connectors must be true or false.');
  if (overlap !== undefined && !valid(overlap, 0, 50)) throw new Error('Use 0 to 50 percent overlap.');
  if (layers !== undefined && (!Array.isArray(layers) || layers.length !== count || new Set(layers).size !== count ||
      !Array.from(layers).every(n => valid(n, 1, count)))) throw new Error('List every tile number once, back to front.');
  if (anchor !== undefined && !['left', 'right', 'top', 'bottom', 'center'].includes(anchor)) {
    throw new Error('Choose left, right, top, bottom or center for the main video.');
  }
  if (primary !== undefined && (!anchor || !valid(primary, 1, count))) throw new Error('Choose an anchor and a video number starting at 1.');
  if (anchor === 'center' && count === 2) throw new Error('Use at least three videos to center one between the others.');
  if (weights !== undefined && (!Array.isArray(weights) || weights.length !== count ||
      !Array.from(weights).every(n => valid(n, 1, 100)))) throw new Error(`Supply ${count} weights from 1 to 100, one per tile including the main video.`);
  if (rows !== undefined) {
    if (anchor === 'center') throw new Error('Omit arrangement.rows for a centered video. The browser places its companions.');
    const remaining = count - (anchor ? 1 : 0);
    if (!Array.isArray(rows) || !valid(rows.length, 1, remaining) || !Array.from(rows).every(n => valid(n, 1, remaining)) ||
        rows.reduce((a, b) => a + b) !== remaining) {
      throw new Error(`Row counts must total ${remaining}.` + (anchor ? ' Exclude the anchored video.' : ' Count every video.'));
    }
  }
  if (aspect_ratio !== undefined && !['16:9', '4:3', '1:1', '9:16', '3:4'].includes(aspect_ratio)) {
    throw new Error('Choose a supported video aspect ratio.');
  }
  if (gap !== undefined && !valid(gap, 0, 32)) throw new Error('Choose a gap of 0 to 32 pixels.');
  if (cinema !== undefined && typeof cinema !== 'boolean') throw new Error('Cinema must be true or false.');
  const result = { anchor, primary, weights: weights?.slice(), rows: rows?.slice(), aspect_ratio, gap, cinema };
  if (orbit_seconds !== undefined) result.orbit_seconds = orbit_seconds;
  if (connectors !== undefined) result.connectors = connectors;
  if (overlap !== undefined) result.overlap = overlap;
  if (layers) result.layers = layers.slice();
  return result;
}
