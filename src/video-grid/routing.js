import { h } from '../panel/dom.js';
import { fadeClock } from './fades.js';

// Signal gain sits below the faders. A handoff never changes the saved mix,
// master mute, solo or channel settings. Retarget from the in-flight gains.
export function routing(menu, tiles, refresh) {
  let active = false, previous, target = 0, gains, fade;
  const one = index => tiles.map((_, i) => i === index ? 100 : 0);
  const option = h('option', { value: 'signal', text: 'Follow signals' });
  function stop() {
    fade?.stop();
    fade = undefined;
  }
  // An Instagram embed has independent audio. Never route a managed
  // channel to it, even when a manual edit keeps the same slot number.
  const playable = index => tiles[index]?.player.send ? index : tiles.findIndex(t => t.player.send);
  function bind(rules, manual) {
    const enabled = !!rules?.some(r => r.actions.includes('audio'));
    if (enabled === active) return;
    active = enabled;
    if (active) {
      previous = menu.value;
      target = playable(+previous);
      gains = one(target);
      menu.append(option);
      if (!manual) menu.value = 'signal';
    } else {
      stop();
      if (menu.value === 'signal') menu.value = previous;
      option.remove();
    }
    refresh();
  }
  function route(index, seconds) {
    if (!active || index === target || !tiles[index]?.player.send) return;
    target = index;
    stop();
    const volumes = one(index);
    if (!seconds || tiles.some(t => !t.youtube)) {
      gains = volumes;
      refresh();
      return;
    }
    fade = fadeClock({ volumes: gains, keyframes: [{ at: seconds, volumes }] }, levels => {
      gains = levels;
      if (menu.value === 'signal') refresh();
    });
    fade.playing(tiles.some(t => t.state === 'playing'));
  }
  function remap(slots) {
    if (!active) return;
    stop();
    const index = slots.indexOf(target);
    const lost = !tiles[index]?.player.send && menu.value === 'signal';
    target = playable(index);
    if (/^\d+$/.test(previous)) previous = String(playable(slots.indexOf(+previous)));
    gains = one(target);
    return lost;
  }
  function replaced(index) {
    // Leave an unrelated handoff alone unless the new player cannot fade.
    if (!active || (tiles[index].youtube && target >= 0)) return;
    return remap(tiles.map((_, i) => i));
  }
  return { bind, route, remap, replaced, gain: i => gains[i], configure: () => { if (active) menu.append(option); },
    playing: value => fade?.playing(value), stop };
}
