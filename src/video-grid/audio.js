import { $, h } from '../panel/dom.js';

// One selection survives layout changes. Only a deliberate choice or
// Follow center may transfer sound to a different player.
export function gridAudio(audio, tiles, sources, nameOf) {
  const volume = $('volume');
  const mix = $('audio');
  const mute = $('mute');
  let muted = audio === 'mute';
  let center = 0;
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
    for (const control of [mute, mix]) control.hidden = !shared.length;
    $('level').hidden = !sources.some(s => s.provider === 'YouTube');
    $('level').firstChild.textContent = sources.some(s => s.provider !== 'YouTube') ? 'YouTube volume ' : 'Volume ';
    audioChanged(replaced);
  }

  function applyAudio(tile, i) {
    if (!tile.player.send) return;
    const selected = mix.value === 'follow' ? center : Number(mix.value);
    const audible = !muted && (mix.value === 'mix' || i === selected);
    tile.listen.setAttribute('aria-pressed', String(audible));
    if (tile.state === 'loading' || tile.state === 'error') return;
    tile.player.send('volume', Number(volume.value));
    tile.player.send(audible ? 'unmute' : 'mute');
  }
  function audioChanged(replaced) {
    mute.textContent = muted ? 'Unmute' : 'Mute all';
    document.querySelector('output').textContent = volume.value + '%';
    if (replaced === undefined) tiles.forEach(applyAudio);
    else applyAudio(tiles[replaced], replaced);
  }

  function listen(index) {
    mix.value = String(index);
    muted = false;
    audioChanged();
  }
  mute.onclick = () => { muted = !muted; audioChanged(); };
  mix.onchange = () => { muted = false; audioChanged(); };
  volume.oninput = () => { muted = false; audioChanged(); };
  return { configure, applyAudio, listen, refresh: () => audioChanged(), followCenter: audio === 'follow' ? followCenter : null };
}
