import { $, h } from '../panel/dom.js';
import { featureChanges, leadOf, patchFor, presetOf, presets } from '../layout/presets.js';

// A small picture of each layout, drawn from rectangles on a 20 by 14 board.
const glyphs = {
  Grid: [[1, 1, 8, 5], [11, 1, 8, 5], [1, 8, 8, 5], [11, 8, 8, 5]],
  Left: [[1, 1, 11, 12], [14, 1, 5, 5], [14, 8, 5, 5]],
  Center: [[1, 4, 4, 6], [7, 1, 6, 12], [15, 4, 4, 6]],
  Ring: [[6, 4, 8, 6], [1, 1, 4, 3], [15, 1, 4, 3], [1, 10, 4, 3], [15, 10, 4, 3]],
  Orbit: [[7, 5, 6, 4], [8, 0, 4, 3], [16, 5.5, 4, 3], [8, 11, 4, 3], [0, 5.5, 4, 3]],
  Circle: [[8, 0, 4, 3], [15, 5.5, 4, 3], [8, 11, 4, 3], [1, 5.5, 4, 3]],
  Arc: [[0, 9, 4, 3], [4, 3, 4, 3], [12, 3, 4, 3], [16, 9, 4, 3]],
  Spiral: [[8, 5.5, 4, 3], [13, 8, 4, 3], [6, 10, 4, 3], [1, 3, 4, 3], [12, 0, 4, 3]],
  Scatter: [[1, 1, 4, 3], [9, 5, 4, 3], [15, 1, 4, 3], [4, 10, 4, 3], [14, 9, 4, 3]],
};
function glyph(rects) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 14');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y, width, height] of rects) {
    const rect = document.createElementNS(svg.namespaceURI, 'rect');
    for (const [key, value] of Object.entries({ x, y, width, height, rx: 1 })) rect.setAttribute(key, value);
    svg.append(rect);
  }
  return svg;
}

// One-click layouts for the open grid. Every change goes through the
// canvas, so the players stay loaded and Undo covers Chat's edits too.
export function arrangePanel(canvas, tiles) {
  const toggle = $('stage-toggle'), panel = $('stage'), undo = $('undo-layout');
  let featured = 1;
  const buttons = presets.map(preset => h('button', { 'aria-pressed': 'false',
    onclick: event => {
      if (event.currentTarget.getAttribute('aria-pressed') !== 'true') canvas.edit(patchFor(preset, featured));
    } }, glyph(glyphs[preset.name]), preset.name));
  $('presets').replaceChildren(...buttons);
  function open(active) {
    panel.hidden = !active;
    toggle.setAttribute('aria-expanded', String(active));
  }
  toggle.onclick = () => open(panel.hidden);
  panel.onkeydown = event => {
    if (event.key === 'Escape') {
      open(false);
      toggle.focus();
    }
  };
  undo.onclick = () => canvas.undo().catch(error => { $('status').textContent = error.message; });

  function feature(index) {
    if (canvas.busy()) return false;
    const layout = canvas.layout();
    if (leadOf(layout) === index + 1) return false;
    const change = featureChanges(layout, index + 1).find(option => !canvas.refuses(option));
    if (change) canvas.edit(change);
    return !!change;
  }
  function refresh() {
    const layout = canvas.layout();
    const lead = leadOf(layout), current = presetOf(layout);
    // A card can sit in the middle of a ring, but only a video can lead the other layouts.
    if (lead && lead <= tiles.length) featured = lead;
    if (featured > tiles.length) featured = 1;
    presets.forEach((preset, i) => {
      const why = current === preset.name ? '' : canvas.refuses(patchFor(preset, featured));
      buttons[i].disabled = !!why;
      buttons[i].title = why;
      buttons[i].setAttribute('aria-pressed', String(current === preset.name));
    });
    undo.disabled = !canvas.undoable();
    tiles.forEach((tile, i) => tile.feature.setAttribute('aria-pressed', String(lead === i + 1)));
  }
  toggle.hidden = false;
  refresh();
  return { refresh, feature };
}
