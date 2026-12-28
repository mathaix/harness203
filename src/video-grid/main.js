import { liveCanvas } from './canvas.js';
import { gridAudio } from './audio.js';
import { $, h, icon } from '../panel/dom.js';
import scene from '../../tools/video-scene/tool.json' with { type: 'json' };
import { planViews } from '../../tools/browser-layout/plan.js';
import { identifyGrid } from './identity.js';
import { replacementEditor } from './replace.js';
import { stagger } from './stagger.js';
import { cinemaMode } from './cinema.js';
import { arrangePanel } from './stage.js';
import { positionPlayers } from './layout.js';
import { player } from './players.js';

const board = document.querySelector('main');
const states = {
  loading: 'Loading…', ready: 'Ready', playing: 'Playing', buffering: 'Buffering', paused: 'Paused',
  ended: 'Ended', error: 'Unavailable', blocked: 'Press play',
};

function mount({ sources: approved, audio, mix, copies, delay_seconds, arrangement }) {
  // Expand only after the receiving tab has validated the single approved link.
  const repeated = copies && approved[0].url;
  const sources = copies ? Array(copies).fill(approved[0]) : approved;
  const sequence = stagger(delay_seconds * 1000);
  window.addEventListener('pagehide', sequence.pause);
  const tiles = [];
  const count = sources.length;
  const nameOf = (source, i) => {
    if (source.url !== repeated) return source.label || source.provider + ' ' + (i + 1);
    if (!i) return source.label || 'Original';
    if (delay_seconds) return '+' + i * delay_seconds + ' s' + (source.label ? ' · ' + source.label : '');
    return (source.label || 'Copy') + ' ' + (i + 1);
  };
  const sound = gridAudio(audio, tiles, sources, nameOf, mix);
  if (sound.fades) window.addEventListener('pagehide', sound.fades.stop, { once: true });
  const play = $('play');
  const pause = $('pause');
  // Touching the footer reveals its actions without intercepting taps inside the player.
  document.addEventListener('pointerdown', event => {
    board.querySelector('.touched')?.classList.remove('touched');
    if (event.pointerType === 'touch') event.target.closest('article')?.classList.add('touched');
  });
  const replaceButton = replacementEditor(sources, async (index, source) => {
    const next = sources.with(index, source);
    await identifyGrid(next);
    canvas.replaced();
    sequence.cancel(tiles[index]);
    sources[index] = source;
    renderTile(source, index);
    stage.refresh();
    sound.configure(index);
    report();
    resize();
    tiles[index].article.querySelector('.replace').focus({ preventScroll: true });
  }, repeated);

  function report() {
    const total = state => tiles.filter(t => t.state === state).length;
    const loading = total('loading');
    const failed = total('error');
    const manual = total('manual');
    const managed = count - manual;
    play.hidden = pause.hidden = !managed;
    const playing = total('playing') > 0;
    sound.fades?.playing(playing);
    reportPlayback(playing);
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
      listen.onclick = () => sound.listen(index);
    }
    const status = h('span', { class: 'state', text: manual ? 'Manual' : states.loading });
    const link = h('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer',
      'aria-label': 'Open ' + name + ' on ' + source.provider, text: source.provider + ' ↗' });
    const footer = h('footer', { tabindex: -1 }, listen, status);
    const feature = h('button', { class: 'feature', title: 'Feature this video', 'aria-label': 'Feature ' + name,
      'aria-pressed': 'false', onclick: () => { if (stage.feature(index)) sound.spotlight(index); } }, icon('feature'));
    footer.append(h('div', { class: 'actions' }, link, feature, replaceButton(footer, index, name)));
    const article = h('article', {}, frame, footer);
    const previous = tiles[index];
    if (previous) {
      previous.player.dispose();
      previous.article.replaceWith(article);
    } else board.append(article);
    const tile = { state: manual ? 'manual' : 'loading', article, listen, feature };
    tiles[index] = tile;
    tile.player = player(frame, source, state => {
      if (state === tile.state) return;
      tile.state = status.dataset.state = state;
      status.textContent = states[state];
      listen.disabled = state === 'error';
      if (state === 'playing') sequence.playing(tile);
      if (state === 'error' || state === 'blocked') sequence.cancel(tile);
      if (state === 'ready') sound.applyAudio(tile, index);
      report();
    });
  }
  sources.forEach(renderTile);
  play.onclick = () => {
    if (sequence.replay(tiles)) sound.fades?.reset();
    sound.refresh();
    sequence.play(tiles);
  };
  pause.onclick = () => {
    sequence.pause();
    sound.fades?.playing(false);
    tiles.forEach(tile => tile.player.send?.('pause'));
  };
  $('expand').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.onfullscreenchange = () => {
    $('expand').title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
    $('expand').setAttribute('aria-label', $('expand').title);
  };

  // Keep the players at least 200 px tall. Scroll on smaller displays.
  function basicGrid() {
    const portrait = sources.every(s => s.provider !== 'YouTube');
    const max = Math.max(1, Math.floor((board.clientWidth - 16) / 260));
    const preferred = portrait ? Math.ceil(count / (count > 6 ? 2 : 1)) : count === 2 ? 2 : Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / Math.min(max, preferred));
    board.style.setProperty('--columns', Math.ceil(count / rows));
  }
  let controller, resize;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function arrange(hints, glide) {
    const from = glide && !still.matches && tiles.map(tile => tile.article.getBoundingClientRect());
    controller?.abort();
    controller = new AbortController();
    board.classList.remove('adaptive', 'centered', 'orbit');
    board.style.removeProperty('--layout-height');
    board.querySelectorAll(':scope > svg, :scope > .data-card').forEach(node => node.remove());
    for (const tile of tiles) tile.article.removeAttribute('style');
    resize = hints ? positionPlayers(board, sources, hints, sound.followCenter, controller.signal) : basicGrid;
    if (!hints) window.addEventListener('resize', resize, { signal: controller.signal });
    resize();
    // Carry each player from where it was to its new place. The frame
    // stays mounted. Undo the tile's own scale and turn to aim the move.
    if (from) tiles.forEach(({ article }, i) => {
      const to = article.getBoundingClientRect(), was = from[i];
      if (!to.width || !to.height || !was.width) return;
      const dx = was.x + was.width / 2 - to.x - to.width / 2, dy = was.y + was.height / 2 - to.y - to.height / 2;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(was.width - to.width) + Math.abs(was.height - to.height) < 1) return;
      const size = parseFloat(article.style.scale) || 1, turn = -(parseFloat(article.style.rotate) || 0) * Math.PI / 180;
      const x = (dx * Math.cos(turn) - dy * Math.sin(turn)) / size, y = (dx * Math.sin(turn) + dy * Math.cos(turn)) / size;
      article.animate([{ transform: `translate(${x}px, ${y}px) scale(${was.width / to.width}, ${was.height / to.height})` },
        { transform: 'none' }], { id: 'glide', duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    });
  }
  window.addEventListener('pagehide', () => controller.abort(), { once: true });
  const reportPlayback = cinemaMode(arrangement?.cinema ?? (copies === 5), () => resize());
  $('controls').hidden = false;
  arrange(arrangement);
  sound.configure();
  report();
  const canvas = liveCanvas({ board, sources, sound, arrangement, arrange, onChange: () => stage.refresh() });
  const stage = arrangePanel(canvas, tiles);
  return { opened: canvas.opened, receipt: canvas.receipt };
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
      if (data.layout === 'explainer') {
        const { present } = await import('../explainer/player.js');
        await present(data);
        channel.postMessage('opened');
        return;
      }
      const plan = planViews({ layout: 'video_grid', urls: data.addresses, audio: data.audio, playback: data.mix,
        copies: data.copies, delay_seconds: data.delay_seconds, arrangement: data.arrangement, labels: data.sources.map(s => s.label) },
        data.arrangement?.tracks ? scene.parameters : undefined);
      await identifyGrid(plan.sources);
      channel.postMessage(mount(plan));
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
