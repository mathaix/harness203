import { fitLayout } from '../layout/fit.js';
import { scenePlayers } from './scene.js';

// Third-party frames don't expose their picture dimensions. Use the
// requested aspect ratio or a provider hint, without inspecting the embed.
export function positionPlayers(board, sources, hints, onCenter, signal) {
  if (hints.tracks || hints.orbit_seconds || hints.connectors || hints.overlap !== undefined || hints.layers) {
    return scenePlayers(board, sources, hints, onCenter, signal);
  }
  const [w, h] = hints.aspect_ratio?.split(':').map(Number) ?? [];
  board.classList.add('adaptive');
  board.classList.toggle('centered', hints.anchor === 'center');
  function resize() {
    const cinema = document.body.classList.contains('cinema');
    const style = getComputedStyle(board);
    const inset = parseFloat(style.paddingLeft);
    const ratios = sources.map(s => w ? w / h : s.provider === 'YouTube' ? 16 / 9 : 9 / 16);
    const layout = fitLayout(board.clientWidth - 2 * inset, board.clientHeight - 2 * inset, ratios, hints, {
      minWidth: 202, minHeight: cinema ? 240 : 248, gap: hints.gap ?? parseFloat(style.gap),
      bar: cinema ? (matchMedia('(hover: hover) and (pointer: fine)').matches ? 0 : 40) : 48,
    });
    board.style.setProperty('--layout-height', Math.max(...layout.map(tile => tile.y + tile.height)) + 'px');
    for (const { index, x, y, width, height } of layout) {
      Object.assign(board.children[index].style, {
        left: x + inset + 'px', top: y + inset + 'px', width: width + 'px', height: height + 'px',
      });
    }
  }
  // Cinema, the toolbar and fullscreen can change the usable size
  // without firing a window resize event.
  const observer = new ResizeObserver(resize);
  observer.observe(board);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  return resize;
}
