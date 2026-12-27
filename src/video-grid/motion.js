import { $ } from '../panel/dom.js';

// One clock per board. Rendering and playback have independent pause controls.
export function motionClock(board, duration, name, draw, signal) {
  if (!duration) return () => 0;
  const button = $('orbit');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, last, paused, elapsed = 0;

  function tick(now) {
    if (last !== undefined) elapsed = Math.min(duration, elapsed + (now - last) / 1000);
    last = now;
    draw(elapsed);
    if (elapsed === duration) setPaused(true);
    else frame = requestAnimationFrame(tick);
  }
  function update() {
    // Status text also mutates the board. Only reset the clock on a real pause.
    const running = !paused && !document.hidden && !board.querySelector('.editor');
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
  setPaused(reduced.matches);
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
