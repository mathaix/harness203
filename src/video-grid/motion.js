import { $ } from '../panel/dom.js';
import { transport } from './transport.js';

// One clock per board. Rendering and playback have independent pause controls.
export function motionClock(board, duration, name, draw, signal, span) {
  if (!duration) return () => 0;
  const button = $('orbit');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, last, paused, elapsed = 0, rate = 1;
  const show = transport(span, duration === Infinity, { seek, setRate: value => { rate = value; } }, signal);

  // Scrubbing moves the scene, never the videos. A running clock keeps
  // running from the new time, and a paused one stays paused.
  function seek(seconds) {
    elapsed = Math.max(0, Math.min(duration, seconds));
    draw(elapsed);
    show(elapsed);
    setPaused(paused);
  }
  function tick(now) {
    if (last !== undefined) elapsed = Math.min(duration, elapsed + rate * (now - last) / 1000);
    last = now;
    draw(elapsed);
    show(elapsed);
    if (elapsed === duration) setPaused(true);
    else frame = requestAnimationFrame(tick);
  }
  function update() {
    // Status text also mutates the board. Only reset the clock on a real pause.
    const running = !paused && !document.hidden && !board.querySelector('.editor, footer:hover');
    if (running === (frame !== undefined)) return;
    if (running) frame = requestAnimationFrame(tick);
    else {
      cancelAnimationFrame(frame);
      frame = last = undefined;
    }
  }
  function setPaused(value) {
    paused = value;
    const action = elapsed === duration ? 'Replay' : paused ? 'Resume' : 'Pause';
    button.textContent = action + ' ' + name;
    update();
  }
  button.hidden = false;
  button.onclick = () => {
    if (elapsed === duration) elapsed = 0;
    setPaused(!paused);
  };
  reduced.onchange = () => setPaused(reduced.matches || elapsed === duration);
  document.addEventListener('visibilitychange', update);
  const edits = new MutationObserver(update);
  edits.observe(board, { childList: true, subtree: true });
  // A tile's buttons are too small to press while it glides, so the scene
  // waits while the pointer is on a tile's bar. The videos keep playing.
  for (const type of ['pointerover', 'pointerout']) board.addEventListener(type, update, { signal });
  setPaused(reduced.matches);
  show(elapsed);
  signal.addEventListener('abort', () => {
    button.hidden = true;
    button.onclick = null;
    cancelAnimationFrame(frame);
    edits.disconnect();
    document.removeEventListener('visibilitychange', update);
    reduced.onchange = null;
  }, { once: true });
  return () => elapsed;
}
