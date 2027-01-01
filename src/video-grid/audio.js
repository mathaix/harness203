import { $, h } from '../panel/dom.js';
import { fadeClock } from './fades.js';
import { routing } from './routing.js';
import { mixer } from './mixer.js';

// One selection survives layout changes. Only a deliberate choice or
// an approved playlist or center change may transfer sound.
export function gridAudio(audio, tiles, sources, nameOf, program, advance) {
  const volume = $('volume');
  const mix = $('audio');
  const mute = $('mute');
  let muted = audio === 'mute';
  const playlist = advance && (audio === 'focus' || muted);
  const initial = playlist ? 'playlist' : audio === 'mix' || audio === 'follow' ? audio : '0';
  let center = 0, manualSource = false;
  const silenced = new Set();
  const manual = new Map();
  const router = routing(mix, tiles, () => audioChanged());
  let slots = sources.map((_, i) => i);
  let levels = program?.volumes ?? sources.map(() => 100);
  const levelAt = i => manual.get(i) ?? levels[slots[i]] ?? 100;
  const fades = program?.keyframes && fadeClock(program, next => {
    const previous = levels;
    levels = next;
    tiles.forEach((tile, i) => {
      if (next[slots[i]] !== previous[slots[i]] && !manual.has(i)) applyAudio(tile, i);
    });
  });
  const controls = mixer({
    timed: !!fades,
    change(i, level) {
      manual.set(i, level);
      controls.canRestore(true);
      applyAudio(tiles[i], i);
    },
    mute(i) {
      if (silenced.has(i)) silenced.delete(i);
      else silenced.add(i);
      audioChanged();
    },
    solo(i) {
      if (mix.value !== String(i)) listen(i);
      else {
        mix.value = 'mix';
        audioChanged();
      }
    },
    restore() {
      manual.clear();
      controls.canRestore(false);
      audioChanged();
    },
  });
  function followCenter(index) {
    if (index === center) return;
    center = index;
    if (mix.value === 'follow' || mix.value === 'playlist') audioChanged();
  }

  function configure(replaced, selected = replaced !== undefined ? mix.value : initial) {
    if (replaced !== undefined && router.replaced(replaced)) muted = true;
    const shared = tiles.filter(t => t.player.send);
    mix.replaceChildren(h('option', { value: 'mix', text: 'Mix audio' }));
    if (audio === 'follow') mix.append(h('option', { value: 'follow', text: 'Follow center' }));
    router.configure();
    if (playlist) mix.append(h('option', { value: 'playlist', text: 'Follow playlist' }));
    for (const [i, tile] of tiles.entries()) {
      if (tile.player.send) mix.append(h('option', { value: i, text: nameOf(sources[i], i) }));
    }
    mix.value = selected;
    if (!mix.value && shared.length) {
      mix.selectedIndex = 1;
      // Replacing the audible player with Instagram must not unmute a neighbor.
      if (replaced !== undefined || selected !== initial) muted = true;
    }
    if (replaced !== undefined && sources[replaced].provider !== 'YouTube') {
      // TikTok cannot honor a YouTube fade or reduced channel level.
      const level = levelAt(replaced);
      if (sources[replaced].provider === 'TikTok' && (fades || level < 100)) silenced.add(replaced);
      if (manual.delete(replaced)) controls.canRestore(manual.size > 0);
    }
    for (const control of [mute, mix]) control.hidden = !shared.length;
    $('level').hidden = !sources.some(s => s.provider === 'YouTube');
    $('level').firstChild.textContent = sources.some(s => s.provider !== 'YouTube') ? 'YouTube volume ' : 'Master ';
    controls.configure(tiles, sources, nameOf, replaced);
    audioChanged();
  }

  function channels() {
    return slots.map((slot, i) => ({ slot, level: manual.get(i), silent: silenced.has(i) }));
  }

  // Program keyframes refer to the original channels. Removing a video
  // must not hand its timed levels or mute state to the next one.
  function remap(previous, edit) {
    const old = channels();
    let selected = mix.value;
    if (/^\d+$/.test(selected)) {
      const index = edit.slots.indexOf(+selected);
      if (index < 0 || !tiles[index].player.send) muted = true;
      selected = String(Math.max(0, index));
    }
    center = Math.max(0, edit.slots.indexOf(center));
    if (router.remap(edit.slots)) muted = true;
    silenced.clear();
    manual.clear();
    slots = edit.slots.map((from, i) => {
      const changed = sources[i] !== previous[from];
      const channel = (changed && edit.channels?.[i]) || old[from];
      if (!channel) return -1;
      const { slot, silent, level } = channel;
      if (silent || (changed && sources[i].provider === 'TikTok' && (fades || (level ?? levels[slot]) < 100))) silenced.add(i);
      if (level !== undefined && sources[i].provider === 'YouTube') manual.set(i, level);
      return slot;
    });
    controls.canRestore(manual.size > 0);
    configure(undefined, selected);
  }

  function applyAudio(tile, i, force = false) {
    if (!tile.player.send) return;
    const selected = mix.value === 'follow' || mix.value === 'playlist' ? center : Number(mix.value);
    const youtube = sources[i].provider === 'YouTube';
    const level = levelAt(i);
    const weight = mix.value === 'signal' ? router.gain(i) : mix.value === 'mix' || i === selected ? 100 : 0;
    const gain = youtube ? Math.round(volume.value * level / 100 * (mix.value === 'signal' ? weight / 100 : 1)) : undefined;
    const audible = !muted && !silenced.has(i) && gain !== 0 && weight > 0;
    controls.show(i, level, silenced.has(i), mix.value === String(i), manual.has(i));
    tile.listen.setAttribute('aria-pressed', String(audible));
    if (tile.state === 'loading' || tile.state === 'error') return;
    // A fade can change level twenty times a second. Send only changed
    // commands and set the gain before unmuting a newly audible player.
    if (youtube && (force || tile.gain !== gain)) tile.player.send('volume', gain);
    if (force || tile.audible !== audible) tile.player.send(audible ? 'unmute' : 'mute');
    tile.gain = gain;
    tile.audible = audible;
  }
  function audioChanged(force = false) {
    mute.textContent = muted ? 'Unmute' : 'Mute all';
    $('level').querySelector('output').textContent = volume.value + '%';
    tiles.forEach((tile, i) => applyAudio(tile, i, force));
  }

  function listen(index) {
    manualSource = true;
    mix.value = String(index);
    silenced.delete(index);
    muted = false;
    audioChanged(true);
  }
  // Featuring a video brings the sound with it while one video is the
  // source. Mix, Follow center and Mute all stay as the person set them.
  function spotlight(index) {
    if (!/^\d+$/.test(mix.value) || !tiles[index].player.send) return;
    mix.value = String(index);
    audioChanged(true);
  }
  mute.onclick = () => { muted = !muted; audioChanged(true); };
  mix.onchange = () => {
    manualSource = mix.value !== 'signal';
    muted = false;
    silenced.delete(Number(mix.value));
    audioChanged(true);
  };
  volume.oninput = () => audioChanged();
  // A live fader edit uses the same override as the mixer. Undoing one
  // releases it back to the running fade, without restarting the clock.
  function overrides(values) {
    if (!values) return sources.map((_, i) => manual.get(i) ?? null);
    manual.clear();
    values.forEach((level, i) => { if (level !== null) manual.set(i, level); });
    controls.canRestore(manual.size > 0);
    audioChanged();
  }
  const faders = () => sources.map((s, i) => s.provider === 'YouTube' ? levelAt(i) : null);
  return { configure, applyAudio, listen, spotlight, channels, remap, overrides, faders, fades, router,
    bind: rules => router.bind(rules, manualSource),
    selection: () => [mix.value, muted, [...silenced], manualSource], refresh: () => audioChanged(true),
    followCenter: audio === 'follow' ? followCenter : null, followPlaylist: playlist ? followCenter : null };
}
