import { $, h } from '../panel/dom.js';

const stamp = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

// A view of the motion clock. The slider covers one pass of the scene,
// with a tick at each keyframe. A loop keeps the passes already made.
export function transport({ cycle, marks }, loops, { seek, setRate }, signal) {
  const box = $('transport'), scrub = $('scrub'), clock = $('clock'), speed = $('rate');
  let lap = 0;
  scrub.max = cycle;
  scrub.value = 0;
  speed.value = '1';
  $('marks').replaceChildren(...marks.map(at => h('option', { value: at })));
  // The far end of a loop is the start of the next pass. Stop just short
  // of it so the thumb doesn't jump back while it is held there.
  scrub.oninput = () => seek(lap + (loops ? Math.min(scrub.valueAsNumber, cycle - .05) : scrub.valueAsNumber));
  speed.onchange = () => setRate(Number(speed.value));
  box.hidden = false;
  signal.addEventListener('abort', () => {
    box.hidden = true;
    scrub.oninput = speed.onchange = null;
  }, { once: true });
  return elapsed => {
    const at = loops ? elapsed % cycle : elapsed;
    lap = elapsed - at;
    scrub.value = at;
    clock.textContent = stamp(at) + ' / ' + stamp(cycle);
    scrub.setAttribute('aria-valuetext', clock.textContent);
  };
}
