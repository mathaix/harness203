// A rounded rectangular path leaves more space for a large, upright
// center player than an ellipse. Its closest diagonal is 2^(-1/12).
const diagonal = 2 ** (-1 / 12);

export function orbitLayout(width, height, ratios, hints) {
  const lead = (hints.primary ?? 1) - 1;
  const count = ratios.length - 1;
  const short = Math.min(width, height);
  const gap = Math.min(hints.gap ?? short * .04, short * .07);
  const margin = short * .025;
  const cx = width / 2, cy = height / 2;
  // Adjacent stations are at least this far apart along one axis
  // in normalized coordinates, even between the resting positions.
  const separation = Math.min(1, Math.SQRT2 * Math.sin(Math.PI / count));
  function axis(length, fraction) {
    const available = length - 2 * margin;
    const outer = Math.min(length * fraction, (available * separation - 2 * gap) / (2 + separation));
    const radius = (available - outer) / 2;
    const middle = 2 * radius * diagonal - outer - 2 * gap;
    return { outer, middle, radius: radius - outer * (hints.overlap ?? 0) / 100 };
  }
  const x = axis(width, .215), y = axis(height, .225);
  const slots = ratios.map((ratio, index) => {
    const center = index === lead;
    const h = center ? y.middle : y.outer;
    const w = center ? x.middle : x.outer;
    // Keep tall screens from turning a wide player into a narrow strip
    // of picture between two oversized black bars, and vice versa.
    const tileWidth = Math.min(w, Math.max(w * .6, h * ratio));
    const tileHeight = Math.min(h, Math.max(h * .5, w / ratio, tileWidth * .72));
    const layer = hints.layers ? hints.layers.indexOf(index + 1) + 1 : center ? 1 : 2;
    return { index, width: tileWidth, height: tileHeight, layer };
  });
  function position(index, steps) {
    if (index === lead) return { x: cx, y: cy };
    const slot = index < lead ? index : index - 1;
    const angle = Math.PI * 2 * (slot + steps) / count - (count === 4 ? Math.PI * .75 : Math.PI / 2);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const scale = (dx ** 12 + dy ** 12) ** (-1 / 12);
    return { x: cx + x.radius * dx * scale, y: cy + y.radius * dy * scale };
  }
  return { slots, lead, cx, cy, position };
}
