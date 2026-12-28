import { $, h } from '../panel/dom.js';
import { fadeClock } from './fades.js';
import { mixer } from './mixer.js';

// One selection survives layout changes. Only a deliberate choice or
// Follow center may transfer sound to a different player.
export function gridAudio(audio, tiles, sources, nameOf, program) {
  const volume = $('volume');
  const mix = $('audio');
  const mute = $('mute');
  let muted = audio === 'mute';
  let center = 0;
  const silenced = new Set();
  const manual = new Map();
  let levels = program?.volumes ?? sources.map(() => 100);
  const fades = program?.keyframes && fadeClock(program, next => {
    const previous = levels;
    levels = next;
    tiles.forEach((tile, i) => {
      if (next[i] !== previous[i] && !manual.has(i)) applyAudio(tile, i);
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
    if (mix.value === 'follow') audioChanged();
  }

  function configure(replaced) {
    const selected = replaced !== undefined ? mix.value : audio === 'mix' || audio === 'follow' ? audio : '0';
    const shared = tiles.filter(t => t.player.send);
    mix.replaceChildren(h('option', { value: 'mix', text: 'Mix audio' }));
    if (audio === 'follow') mix.append(h('option', { value: 'follow', text: 'Follow center' }));
    for (const [i, tile] of tiles.entries()) {
      if (tile.player.send) mix.append(h('option', { value: i, text: nameOf(sources[i], i) }));
    }
    mix.value = selected;
    if (!mix.value && shared.length) {
      mix.selectedIndex = 1;
      // Replacing the audible player with Instagram must not unmute a neighbor.
      if (replaced !== undefined) muted = true;
    }
    if (replaced !== undefined && sources[replaced].provider !== 'YouTube') {
      // TikTok cannot honor a YouTube fade or reduced channel level.
      const level = manual.get(replaced) ?? levels[replaced];
      if (sources[replaced].provider === 'TikTok' && (fades || level < 100)) silenced.add(replaced);
      if (manual.delete(replaced)) controls.canRestore(manual.size > 0);
    }
    for (const control of [mute, mix]) control.hidden = !shared.length;
    $('level').hidden = !sources.some(s => s.provider === 'YouTube');
    $('level').firstChild.textContent = sources.some(s => s.provider !== 'YouTube') ? 'YouTube volume ' : 'Master ';
    controls.configure(tiles, sources, nameOf, replaced);
    audioChanged();
  }

  function applyAudio(tile, i, force = false) {
    if (!tile.player.send) return;
    const selected = mix.value === 'follow' ? center : Number(mix.value);
    const youtube = sources[i].provider === 'YouTube';
    const level = manual.get(i) ?? levels[i];
    const gain = youtube ? Math.round(volume.value * level / 100) : undefined;
    const audible = !muted && !silenced.has(i) && gain !== 0 && (mix.value === 'mix' || i === selected);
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
  const faders = () => sources.map((s, i) => s.provider === 'YouTube' ? manual.get(i) ?? levels[i] : null);
  return { configure, applyAudio, listen, spotlight, overrides, faders, fades, refresh: () => audioChanged(true), followCenter: audio === 'follow' ? followCenter : null };
}
