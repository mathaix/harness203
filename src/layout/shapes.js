import { orbitLayout } from './orbit.js';

const radians = Math.PI / 180;
const turn = Math.PI * 2;

// A shape maps a phase in degrees to tile centers and sizes. Compile the
// expensive parts once per resize, independently of playback and the DOM.
export function shapeLayout(width, height, ratios, shape, lead, spacing, overlap) {
  const count = ratios.length;
  const gap = Math.min(spacing ?? 12, Math.min(width, height) / 24);
  if (shape === 'ring') {
    const ring = orbitLayout(width, height, ratios, { primary: lead + 1, gap: spacing, overlap });
    return (i, phase) => ({ ...ring.slots[i], ...ring.position(i, phase * (count - 1) / 360) });
  }

  if (shape === 'grid') {
    // Compare every column count by the picture it leaves, so six portrait
    // clips share one row instead of leaving one alone on a second row.
    const target = ratios.reduce((sum, r) => sum + r, 0) / count;
    let columns = 1, most = 0;
    for (let n = 1; n <= count; n++) {
      const side = Math.min(width / n, height / Math.ceil(count / n) * target);
      if (side > most + 1e-9) { most = side; columns = n; }
    }
    const rows = Math.ceil(count / columns);
    const w = width / columns, h = height / rows;
    return i => {
      const row = Math.floor(i / columns);
      const length = Math.min(columns, count - row * columns);
      // Follow each picture's shape, with the same slack as the paths below.
      return { x: width / 2 + (i % columns - (length - 1) / 2) * w, y: (row + .5) * h,
        width: Math.min(w - gap, (h - gap) * ratios[i] * 1.3), height: Math.min(h - gap, (w - gap) / ratios[i] * 1.3) };
    };
  }

  // The same polar layout can trace a circle, a half circle or a spiral.
  // A golden angle scatters tiles deterministically across the board.
  const step = shape === 'arc' ? Math.PI / Math.max(1, count - 1) : turn / Math.max(3, count);
  const fraction = Math.min(.32, 1 / (1 + Math.SQRT2 / Math.sin(step / 2)));
  const w = width * fraction, h = height * fraction;
  return (i, phase) => {
    const t = i / Math.max(1, count - 1);
    let angle = i / count * turn, radius = 1;
    if (shape === 'arc') angle = (t - .5) * Math.PI;
    if (shape === 'spiral') { angle = t * turn * 1.5; radius = Math.sqrt(t); }
    if (shape === 'scatter') { angle = i * Math.PI * (3 - Math.sqrt(5)); radius = Math.sqrt(t); }
    angle += phase * radians;
    return {
      x: width / 2 + Math.sin(angle) * radius * (width - w) / 2,
      y: height / 2 - Math.cos(angle) * radius * (height - h) / 2,
      width: Math.min(w - gap, h * ratios[i] * 1.3), height: Math.min(h - gap, w / ratios[i] * 1.3),
    };
  };
}

// Clamp the rotated bounding box so a path near an edge stays reachable.
export function fitTransform(tile, width, height) {
  const a = tile.rotate * radians;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const w = c * tile.width + s * tile.height, h = s * tile.width + c * tile.height;
  const scale = Math.min(1, width / w, height / h);
  tile.width *= scale;
  tile.height *= scale;
  tile.x = Math.max(w * scale / 2, Math.min(width - w * scale / 2, tile.x));
  tile.y = Math.max(h * scale / 2, Math.min(height - h * scale / 2, tile.y));
  return tile;
}
