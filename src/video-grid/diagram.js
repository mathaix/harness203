// All SVG elements and attributes come from this module. Labels are text.
function set(node, attrs) {
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
}
function add(parent, name, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  set(node, attrs);
  parent.append(node);
  return node;
}

// Intersect a ray with the tile in its own coordinate system, so arrowheads
// stay visible beside rotated players.
function edge(tile, dx, dy) {
  const angle = tile.rotate * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return 1 / Math.max(2 * Math.abs(dx * c + dy * s) / tile.width, 2 * Math.abs(dy * c - dx * s) / tile.height);
}

function element(svg, { kind, from, to, label, x, y }) {
  const text = label && add(svg, 'text');
  if (text) text.textContent = label;
  if (kind === 'text') {
    set(text, { x: x + '%', y: y + '%' });
    return () => {};
  }
  if (kind === 'rectangle' || kind === 'circle') {
    const round = kind === 'circle';
    const outline = add(svg, round ? 'circle' : 'rect');
    return tiles => {
      const tile = tiles[from - 1];
      const w = tile.width / 2 + 5, h = tile.height / 2 + 5;
      const r = Math.hypot(w, h);
      set(outline, round ? { cx: tile.x, cy: tile.y, r } : {
        x: tile.x - w, y: tile.y - h, width: 2 * w, height: 2 * h, rx: 12,
        transform: 'rotate(' + tile.rotate + ' ' + tile.x + ' ' + tile.y + ')',
      });
      if (text) set(text, { x: tile.x, y: tile.y - (round ? r : h) - 12 });
    };
  }
  const line = add(svg, 'line');
  if (kind === 'arrow') line.setAttribute('marker-end', 'url(#tip)');
  return tiles => {
    const a = tiles[from - 1], b = tiles[to - 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    const start = edge(a, dx, dy), end = length - edge(b, dx, dy) - 4;
    const visible = end > start;
    line.style.display = visible ? '' : 'none';
    if (text) text.style.display = line.style.display;
    if (!visible) return;
    set(line, { x1: a.x + dx * start, y1: a.y + dy * start, x2: a.x + dx * end, y2: a.y + dy * end });
    if (text) set(text, { x: a.x + dx * (start + end) / 2, y: a.y + dy * (start + end) / 2 });
  };
}

export function diagram(board, count, hints) {
  const connect = hints.signals?.some(r => r.actions.includes('connect'));
  if (!hints.draw && !hints.connectors && !connect) return () => {};
  const summary = hints.draw?.map(({ kind, from, to, label }) =>
    [kind, from, to && 'to ' + to, label].filter(Boolean).join(' ')).join('. ');
  const svg = add(board, 'svg', summary ? { role: 'img', 'aria-label': summary } : { 'aria-hidden': 'true' });
  if (hints.draw?.some(item => item.kind === 'arrow')) {
    const marker = add(add(svg, 'defs'), 'marker', { id: 'tip', markerWidth: 7, markerHeight: 8,
      orient: 'auto', refX: 7, refY: 4 });
    add(marker, 'path', { d: 'M0 0L7 4L0 8Z', fill: 'currentColor', stroke: 'none' });
  }
  const draws = (hints.draw ?? []).map(item => element(svg, item));
  if (hints.connectors) {
    const lines = Array.from({ length: count - 1 }, () => add(svg, 'line'));
    draws.push(tiles => {
      const lead = tiles.find(tile => tile.primary);
      let index = 0;
      for (const tile of tiles) {
        if (tile !== lead) set(lines[index++], { x1: lead.x, y1: lead.y, x2: tile.x, y2: tile.y });
      }
    });
  }
  const paint = tiles => { for (const draw of draws) draw(tiles); };
  if (connect) {
    const line = element(svg, { kind: 'line', from: 1, to: 2 });
    let pair;
    paint.connect = (from, to) => { pair = [from, to]; };
    draws.push(tiles => { if (pair) line(pair.map(i => tiles[i])); });
  }
  // Paint labels last so no connector crosses the lettering.
  svg.append(...svg.querySelectorAll('text'));
  return paint;
}
