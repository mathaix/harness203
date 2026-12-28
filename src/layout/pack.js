// All rectangles are integer pixels. Share rounding at the cut so the
// last tile always ends exactly at the far edge. Clamp small tiles first.
export function split(box, across, weights, gap, minimum) {
  const length = across ? 'width' : 'height';
  const start = across ? 'x' : 'y';
  let space = box[length] - (weights.length - 1) * gap;
  if (space < weights.length * minimum) return;
  const sizes = [];
  let sum = weights.reduce((a, b) => a + b, 0);
  for (const i of weights.map((_, i) => i).sort((a, b) => weights[a] - weights[b])) {
    if (space * weights[i] >= minimum * sum) break;
    sizes[i] = minimum;
    space -= minimum;
    sum -= weights[i];
  }
  let offset = box[start], used = 0;
  return weights.map((weight, i) => {
    const size = sizes[i] ?? (Math.round(space * (used + weight) / sum) - Math.round(space * used / sum));
    if (!sizes[i]) used += weight;
    const result = { ...box, [start]: offset, [length]: size };
    offset += size + gap;
    return result;
  });
}

// MaxRects with best short-side fit. A placement can cross several free
// rectangles, so split every one it touches and discard contained pieces.
export function pack(box, sizes, gap) {
  const right = r => r.x + r.width;
  const bottom = r => r.y + r.height;
  let free = [{ ...box, width: box.width + gap, height: box.height + gap }];
  const placed = [];
  for (const { index, width, height } of sizes) {
    let fit, best = Infinity;
    for (const r of free) {
      const slack = Math.min(r.width - width, r.height - height);
      if (slack >= gap && slack < best) {
        best = slack;
        fit = r;
      }
    }
    if (!fit) return;
    const { x, y } = fit;
    placed.push({ index, x, y, width, height });
    const end = x + width + gap, base = y + height + gap;
    const pieces = [];
    for (const r of free) {
      if (x >= right(r) || y >= bottom(r) || end <= r.x || base <= r.y) {
        pieces.push(r);
        continue;
      }
      if (x > r.x) pieces.push({ ...r, width: x - r.x });
      if (y > r.y) pieces.push({ ...r, height: y - r.y });
      if (end < right(r)) pieces.push({ ...r, x: end, width: right(r) - end });
      if (base < bottom(r)) pieces.push({ ...r, y: base, height: bottom(r) - base });
    }
    const contains = (a, b) => a.x <= b.x && a.y <= b.y && right(a) >= right(b) && bottom(a) >= bottom(b);
    free = pieces.filter((a, i) => !pieces.some((b, j) => contains(b, a) && (j < i || !contains(a, b))));
  }
  return placed;
}
