import { orbitLayout } from '../layout/orbit.js';
import { $ } from '../panel/dom.js';

// Keep each embed mounted and upright. Only its containing article moves.
// The lines live behind all players and never intercept their controls.
export function orbitPlayers(board, sources, hints) {
  const button = $('orbit');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = (hints.orbit_seconds ?? 0) * 1000;
  const lines = new Map();
  const [w, h] = hints.aspect_ratio?.split(':').map(Number) ?? [];
  let geometry, frame, last, elapsed = 0;
  let paused = reduced.matches;
  board.classList.add('orbit');
  if (hints.connectors) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < sources.length; i++) {
      if (i === (hints.primary ?? 1) - 1) continue;
      const line = document.createElementNS(ns, 'line');
      svg.append(line);
      lines.set(i, line);
    }
    board.append(svg);
  }

  function draw() {
    const steps = duration ? elapsed / duration : 0;
    // Ease through each station without stopping or snapping at the seam.
    const phase = steps - .55 * Math.sin(2 * Math.PI * steps) / (2 * Math.PI);
    for (const { index, width, height } of geometry.slots) {
      const point = geometry.position(index, phase);
      const tile = board.children[index];
      tile.style.translate = (point.x - width / 2) + 'px ' + (point.y - height / 2) + 'px';
      const line = lines.get(index);
      if (line) {
        line.setAttribute('x2', point.x);
        line.setAttribute('y2', point.y);
      }
    }
  }

  function resize() {
    const ratios = sources.map(source => w ? w / h : source.provider === 'YouTube' ? 16 / 9 : 9 / 16);
    geometry = orbitLayout(board.clientWidth, board.clientHeight, ratios, hints);
    for (const { index, width, height, layer } of geometry.slots) {
      // On small screens scale the whole player, including its controls,
      // rather than cropping the embedded page or reloading it.
      const scale = Math.min(1, width / 202, height / 248);
      if (scale <= 0) continue;
      Object.assign(board.children[index].style, {
        width: width / scale + 'px', height: height / scale + 'px', scale, zIndex: layer,
      });
    }
    for (const line of lines.values()) {
      line.setAttribute('x1', geometry.cx);
      line.setAttribute('y1', geometry.cy);
    }
    draw();
  }

  function tick(now) {
    if (last !== undefined) elapsed += now - last;
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    last = undefined;
    button.textContent = paused ? 'Resume orbit' : 'Pause orbit';
    if (!paused && !document.hidden && !board.querySelector('.editor')) frame = requestAnimationFrame(tick);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(board);
  const edits = new MutationObserver(update);
  if (duration) {
    button.hidden = false;
    button.onclick = () => { paused = !paused; update(); };
    reduced.onchange = () => { paused = reduced.matches; update(); };
    document.addEventListener('visibilitychange', update);
    edits.observe(board, { childList: true, subtree: true });
    update();
  }
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    edits.disconnect();
    document.removeEventListener('visibilitychange', update);
    reduced.onchange = null;
  }, { once: true });
  return resize;
}
