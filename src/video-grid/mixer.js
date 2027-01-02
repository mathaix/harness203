import { $, h } from '../panel/dom.js';

// The same channel has a compact fader beside the player and a full row
// in the mixer. Both are views of the levels owned by gridAudio.
export function mixer({ change, mute, solo, restore, timed }) {
  const toggle = $('mixer-toggle');
  const panel = $('mixer');
  const reset = $('restore-mix');
  const channels = $('channels');
  const rows = [];
  function open(active) {
    panel.hidden = !active;
    toggle.setAttribute('aria-expanded', String(active));
  }
  toggle.onclick = () => open(panel.hidden);
  if (timed) {
    $('mix-mode').textContent = 'Timed fades · Move a fader to take control of that channel.';
    reset.textContent = 'Restore fades';
  }
  reset.onclick = restore;
  panel.onkeydown = event => {
    if (event.key === 'Escape') {
      open(false);
      toggle.focus();
    }
  };
  function channel(tile, i, name, youtube) {
    const fader = () => h('input', { type: 'range', min: 0, max: 100, 'aria-label': 'Volume for ' + name,
      oninput: event => change(i, Number(event.target.value)) });
    const quick = youtube && fader();
    if (quick) tile.article.querySelector('.actions').prepend(quick);
    const input = youtube && fader();
    const percent = h('span', { class: 'percent' });
    const muted = h('button', { text: 'Mute', 'aria-label': 'Mute ' + name, onclick: () => mute(i) });
    const single = h('button', { text: 'Solo', 'aria-label': 'Solo ' + name, onclick: () => solo(i) });
    const row = h('div', { class: 'channel' },
      h('span', { class: 'number', text: String(i + 1).padStart(2, '0') }), h('bdi', { text: name, title: name }),
      input || h('span', { class: 'manual', text: 'Use TikTok volume' }), youtube && percent, muted, single);
    rows[i] = { row, input, quick, percent, muted, single };
  }
  function configure(tiles, sources, nameOf, replaced) {
    rows.length = tiles.length;
    tiles.forEach((tile, i) => {
      if (replaced !== undefined && i !== replaced) return;
      tile.article.querySelector('.actions input')?.remove();
      if (tile.player.send) channel(tile, i, nameOf(sources[i], i), sources[i].provider === 'YouTube');
      else rows[i] = null;
    });
    const visible = rows.filter(Boolean);
    channels.replaceChildren(...visible.map(r => r.row));
    toggle.hidden = !visible.some(r => r.input);
    if (toggle.hidden) open(false);
  }
  function show(i, level, muted, solo, manual) {
    const row = rows[i];
    if (!row) return;
    row.muted.setAttribute('aria-pressed', String(muted));
    row.single.setAttribute('aria-pressed', String(solo));
    if (!row.input) return;
    row.row.classList.toggle('manual-level', manual);
    if (row.level === level) return;
    row.level = level;
    row.input.value = row.quick.value = level;
    row.percent.textContent = level + '%';
    row.quick.title = level + '% of master';
  }
  return { configure, show, canRestore: value => { reset.hidden = !value; } };
}
