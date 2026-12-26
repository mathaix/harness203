import { $, h } from '../panel/dom.js';
import { planViews } from '../../tools/browser-layout/plan.js';
import { identifyGrid } from './identity.js';
import { replacementEditor } from './replace.js';
import { stagger } from './stagger.js';
import { cinemaMode } from './cinema.js';
import { positionPlayers } from './layout.js';
import { player } from './players.js';

const board = document.querySelector('main');
const states = {
  loading: 'Loading…', ready: 'Ready', playing: 'Playing', buffering: 'Buffering', paused: 'Paused',
  ended: 'Ended', error: 'Unavailable', blocked: 'Press play',
};

function mount({ sources: approved, audio, copies, delay_seconds, arrangement }) {
  // Expand only after the receiving tab has validated the single approved link.
  const repeated = copies && approved[0].url;
  const sources = copies ? Array(copies).fill(approved[0]) : approved;
  const sequence = stagger(delay_seconds * 1000);
  window.addEventListener('pagehide', sequence.pause);
  const tiles = [];
  const count = sources.length;
  let muted = audio === 'mute';
  const nameOf = (source, i) => {
    if (source.url !== repeated) return source.label || source.provider + ' ' + (i + 1);
    if (!i) return source.label || 'Original';
    if (delay_seconds) return '+' + i * delay_seconds + ' s' + (source.label ? ' · ' + source.label : '');
    return (source.label || 'Copy') + ' ' + (i + 1);
  };
  const volume = $('volume');
  const mix = $('audio');
  const play = $('play');
  const pause = $('pause');
  const mute = $('mute');
  // Touching the footer reveals its actions without intercepting taps inside the player.
  document.addEventListener('pointerdown', event => {
    board.querySelector('.touched')?.classList.remove('touched');
    if (event.pointerType === 'touch') event.target.closest('article')?.classList.add('touched');
  });
  const replaceButton = replacementEditor(sources, async (index, source) => {
    const next = sources.with(index, source);
    await identifyGrid(next);
    sequence.cancel(tiles[index]);
    sources[index] = source;
    const selected = mix.value;
    renderTile(source, index);
    configure(selected, index);
    resize();
    tiles[index].article.querySelector('.replace').focus({ preventScroll: true });
  }, repeated);

  function configure(selected, replaced) {
    const shared = tiles.filter(t => t.player.send);
    mix.replaceChildren(h('option', { value: 'mix', text: 'Mix audio' }));
    for (const [i, tile] of tiles.entries()) {
      if (tile.player.send) mix.append(h('option', { value: i, text: nameOf(sources[i], i) }));
    }
    mix.value = selected;
    if (!mix.value && shared.length) {
      mix.selectedIndex = 1;
      // Replacing the audible player with Instagram must not unmute a neighbor.
      if (replaced !== undefined) muted = true;
    }
    for (const control of [play, pause, mute, mix]) control.hidden = !shared.length;
    $('level').hidden = !sources.some(s => s.provider === 'YouTube');
    $('level').firstChild.textContent = sources.some(s => s.provider !== 'YouTube') ? 'YouTube volume ' : 'Volume ';
    audioChanged(replaced);
    report();
  }

  function applyAudio(tile, i) {
    if (!tile.player.send) return;
    const audible = !muted && (mix.value === 'mix' || i === Number(mix.value));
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
  function report() {
    const total = state => tiles.filter(t => t.state === state).length;
    const loading = total('loading');
    const failed = total('error');
    const manual = total('manual');
    const managed = count - manual;
    reportPlayback(total('playing') > 0);
    play.disabled = loading > 0 || failed === managed;
    pause.disabled = loading + failed === managed;
    if (!managed) {
      $('status').textContent = 'Use the controls in each Instagram post';
      return;
    }
    const summary = loading ? (managed - loading) + ' of ' + managed + ' loaded'
      : total('playing') + ' of ' + managed + ' playing';
    $('status').textContent = summary + (failed ? ' · ' + failed + ' unavailable' : '') +
      (manual ? ' · Control Instagram separately' : '');
  }
  function renderTile(source, index) {
    const name = nameOf(source, index);
    const manual = source.provider === 'Instagram';
    const frame = h('iframe', { title: name, allow: 'autoplay; fullscreen; picture-in-picture', allowfullscreen: true,
      sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox' });
    const listen = h(manual ? 'span' : 'button', { class: 'listen' },
      h('span', { class: 'number', text: String(index + 1).padStart(2, '0') }), h('bdi', { text: name }));
    if (!manual) {
      listen.title = 'Listen to ' + name;
      listen.setAttribute('aria-label', listen.title);
      listen.onclick = () => {
        mix.value = String(index);
        muted = false;
        audioChanged();
      };
    }
    const status = h('span', { class: 'state', text: manual ? 'Manual' : states.loading });
    const link = h('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer',
      'aria-label': 'Open ' + name + ' on ' + source.provider, text: source.provider + ' ↗' });
    const footer = h('footer', { tabindex: -1 }, listen, status);
    footer.append(h('div', { class: 'actions' }, link, replaceButton(footer, index, name)));
    const article = h('article', {}, frame, footer);
    const previous = tiles[index];
    if (previous) {
      previous.player.dispose();
      previous.article.replaceWith(article);
    } else board.append(article);
    const tile = { state: manual ? 'manual' : 'loading', article, listen };
    tiles[index] = tile;
    tile.player = player(frame, source, state => {
      if (state === tile.state) return;
      tile.state = status.dataset.state = state;
      status.textContent = states[state];
      listen.disabled = state === 'error';
      if (state === 'playing') sequence.playing(tile);
      if (state === 'error' || state === 'blocked') sequence.cancel(tile);
      if (state === 'ready') applyAudio(tile, index);
      report();
    });
  }
  sources.forEach(renderTile);
  play.onclick = () => {
    audioChanged();
    sequence.play(tiles);
  };
  pause.onclick = () => {
    sequence.pause();
    tiles.forEach(tile => tile.player.send?.('pause'));
  };
  mute.onclick = () => { muted = !muted; audioChanged(); };
  mix.onchange = () => { muted = false; audioChanged(); };
  volume.oninput = () => { muted = false; audioChanged(); };
  $('expand').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.onfullscreenchange = () => {
    $('expand').title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
    $('expand').setAttribute('aria-label', $('expand').title);
  };

  // Keep the players at least 200 px tall. Scroll on smaller displays.
  const resize = arrangement ? positionPlayers(board, sources, arrangement) : () => {
    const portrait = sources.every(s => s.provider !== 'YouTube');
    const max = Math.max(1, Math.floor((board.clientWidth - 16) / 260));
    const preferred = portrait ? Math.ceil(count / (count > 6 ? 2 : 1)) : count === 2 ? 2 : Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / Math.min(max, preferred));
    board.style.setProperty('--columns', Math.ceil(count / rows));
  };
  if (!arrangement) window.addEventListener('resize', resize);
  const reportPlayback = cinemaMode(arrangement?.cinema ?? (copies === 5), resize);
  $('controls').hidden = false;
  resize();
  configure(audio === 'mix' ? 'mix' : '0');
}

function receivePlan() {
  const expired = () => { $('status').textContent = 'Open a new Video Grid from Chat.'; };
  const key = location.hash.slice(1);
  if (!key) return expired();
  const channel = new BroadcastChannel('videos-' + key);
  const timeout = setTimeout(() => { channel.close(); expired(); }, 10000);
  channel.onmessage = async ({ data }) => {
    clearTimeout(timeout);
    channel.onmessage = null;
    try {
      const plan = planViews({ layout: 'video_grid', urls: data.addresses, audio: data.audio,
        copies: data.copies, delay_seconds: data.delay_seconds, arrangement: data.arrangement, labels: data.sources.map(s => s.label) });
      await identifyGrid(plan.sources);
      mount(plan);
      channel.postMessage('opened');
    } catch {
      $('status').textContent = 'Could not open these videos. Return to Chat to try again.';
      channel.postMessage('failed');
    } finally {
      channel.close();
    }
  };
  channel.postMessage('ready');
}
receivePlan();
