import { motionSpan } from '../layout/presets.js';
import { pictureRatios } from '../layout/ratios.js';
import { timeline, sceneTracks } from '../layout/timeline.js';
import { motionClock } from './motion.js';
import { dataCard } from './card.js';
import { diagram } from './diagram.js';

// Keep each iframe mounted. Scale the entire player on small displays,
// including its controls, instead of cropping the embedded page.
function place(node, { width, height, x, y, layer, rotate, opacity }) {
  const scale = Math.min(1, width / 202, height / 248);
  const w = width / scale, h = height / scale;
  Object.assign(node.style, {
    width: w + 'px', height: h + 'px', scale, rotate: rotate + 'deg', opacity, zIndex: layer,
    translate: (x - w / 2) + 'px ' + (y - h / 2) + 'px',
  });
}

export function scenePlayers(board, sources, hints, onCenter, signal) {
  const { cards = [] } = hints;
  const tracks = sceneTracks(hints, sources.length);
  const composition = { ...hints, tracks };
  board.classList.add('orbit');
  for (const card of cards) board.append(dataCard(card));
  const draw = diagram(board, sources.length + cards.length, hints);
  const duration = Math.max(...tracks.map(({ repeat, frames }) =>
    repeat && repeat !== 'once' ? Infinity : frames.at(-1).at));
  let sample;
  function paint(seconds) {
    if (!sample) return;
    const tiles = sample(seconds);
    for (const tile of tiles) place(board.children[tile.index], tile);
    draw(tiles);
    if (onCenter) onCenter(tiles.findIndex(tile => tile.primary));
  }
  const elapsed = motionClock(board, duration, hints.tracks ? 'motion' : 'orbit', paint, signal, motionSpan(tracks, sources.length + cards.length));
  function resize() {
    const { clientWidth: width, clientHeight: height } = board;
    if (!width || !height) return;
    sample = timeline(width, height, pictureRatios(sources, hints).concat(cards.map(() => 4 / 3)), composition);
    paint(elapsed());
  }
  const observer = new ResizeObserver(resize);
  observer.observe(board);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  return resize;
}
