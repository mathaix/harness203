import { liveCanvas } from './canvas.js';
import { gridAudio } from './audio.js';
import { $ } from '../panel/dom.js';
import scene from '../../tools/video-scene/tool.json' with { type: 'json' };
import { planViews } from '../../tools/browser-layout/plan.js';
import { manualPlayback } from '../../tools/browser-layout/videos.js';
import { identifyGrid } from './identity.js';
import { replacementEditor } from './replace.js';
import { stagger } from './stagger.js';
import { playlist } from './playlist.js';
import { cinemaMode } from './cinema.js';
import { arrangePanel } from './stage.js';
import { positionPlayers } from './layout.js';
import { gridTiles } from './tiles.js';

const board = document.querySelector('main');
function mount({ sources: approved, audio, mix, copies, delay_seconds, arrangement, advance }) {
  // Expand only after the receiving tab has validated the single approved link.
  const repeated = copies && approved[0].url;
  const sources = copies ? Array(copies).fill(approved[0]) : approved;
  let sequence = stagger(delay_seconds * 1000);
  window.addEventListener('pagehide', () => sequence.pause());
  const tiles = [];
  const nameOf = (source, i) => {
    if (source.url !== repeated) return source.label || source.provider + ' ' + (i + 1);
    if (!i) return source.label || 'Original';
    if (delay_seconds) return '+' + i * delay_seconds + ' s' + (source.label ? ' · ' + source.label : '');
    return (source.label || 'Copy') + ' ' + (i + 1);
  };
  const sound = gridAudio(audio, tiles, sources, nameOf, mix, advance);
  const queue = advance && playlist(tiles, i => sound.followPlaylist?.(i));
  if (queue) window.addEventListener('pagehide', queue.pause);
  window.addEventListener('pagehide', sound.router.stop, { once: true });
  if (sound.fades) window.addEventListener('pagehide', sound.fades.stop, { once: true });
  const play = $('play');
  if (queue) play.lastChild.textContent = 'Play playlist';
  const pause = $('pause');
  // Touching the footer reveals its actions without intercepting taps inside the player.
  document.addEventListener('pointerdown', event => {
    board.querySelector('.touched')?.classList.remove('touched');
    if (event.pointerType === 'touch') event.target.closest('article')?.classList.add('touched');
  });
  const replaceButton = replacementEditor(sources, async (index, source) => {
    if (changing) throw new Error('Canvas edit in progress.');
    const next = sources.with(index, source);
    await identifyGrid(next);
    canvas.replaced();
    queue?.pause();
    sequence.cancel(tiles[index]);
    sources[index] = source;
    players.insert(source, index);
    stage.refresh();
    sound.configure(index);
    report();
    layout.resize();
    tiles[index].article.querySelector('.replace').focus({ preventScroll: true });
  }, repeated, source => manualPlayback(source) && (advance || delay_seconds || sound.followCenter)
    ? source.provider + ' posts use their own playback and sound controls.' : '');

  // Change the tab's YouTube identity before loading a frame. The manual
  // editor and a pending Chat proposal must never race the same rule.
  let changing = false;
  async function changeMedia(edit, stillApproved) {
    changing = true;
    try {
      await identifyGrid(edit.sources);
      if (board.querySelector('.editor') || !stillApproved()) {
        await identifyGrid(sources);
        throw new Error('Canvas changed. Inspect it again before editing.');
      }
      controller.abort();
      sequence.pause();
      sequence = stagger(delay_seconds * 1000);
      queue?.reset();
      const previous = [...sources];
      sources.splice(0, sources.length, ...edit.sources);
      players.reconcile(previous, edit);
      sound.remap(previous, edit);
    } finally {
      changing = false;
    }
  }

  function report(index) {
    const count = tiles.length;
    const total = state => tiles.filter(t => t.state === state).length;
    const loading = total('loading');
    const failed = total('error');
    const manuals = [...new Set(sources.filter(manualPlayback).map(s => s.provider))].join(' and ');
    const managed = count - total('manual');
    play.hidden = pause.hidden = !managed;
    const playing = total('playing') > 0;
    layout.playback?.(tiles, index);
    sound.fades?.playing(playing);
    sound.router.playing(playing);
    reportPlayback(playing);
    play.disabled = loading > 0 || failed === managed;
    pause.disabled = loading + failed === managed;
    if (!managed) {
      $('status').textContent = 'Use the controls in each ' + manuals + ' post';
      return;
    }
    const summary = loading ? (managed - loading) + ' of ' + managed + ' loaded'
      : total('playing') + ' of ' + managed + ' playing';
    $('status').textContent = summary + (failed ? ' · ' + failed + ' unavailable' : '') +
      (manuals ? ' · Control ' + manuals + ' separately' : '');
  }
  const players = gridTiles(board, tiles, {
    nameOf, replaceButton,
    feature(index) { if (stage.feature(index)) sound.spotlight(index); },
    select(index) {
      const routed = layout.select?.(index);
      if (!routed || $('audio').value !== 'signal') sound.listen(index);
    },
    changed(tile, index) {
      if (tile.state === 'playing') sequence.playing(tile);
      if (tile.state === 'error' || tile.state === 'blocked') sequence.cancel(tile);
      if (tile.state === 'ready' || tile.state === 'blocked') sound.applyAudio(tile, index);
      queue?.changed(index);
      report(index);
    },
  });
  sources.forEach(players.insert);
  play.onclick = () => {
    if (sequence.replay(tiles)) sound.fades?.reset();
    sound.refresh();
    if (queue) queue.play();
    else sequence.play(tiles);
  };
  pause.onclick = () => {
    sequence.pause();
    queue?.pause();
    layout.playback?.([]);
    sound.fades?.playing(false);
    sound.router.playing(false);
    tiles.forEach(tile => tile.player.send?.('pause'));
  };
  $('expand').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.onfullscreenchange = () => {
    $('expand').title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
    $('expand').setAttribute('aria-label', $('expand').title);
  };

  // Keep the players at least 200 px tall. Scroll on smaller displays.
  function basicGrid() {
    const count = sources.length;
    const portrait = sources.every(s => s.provider !== 'YouTube');
    const max = Math.max(1, Math.floor((board.clientWidth - 16) / 260));
    const preferred = portrait ? Math.ceil(count / (count > 6 ? 2 : 1)) : count === 2 ? 2 : Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / Math.min(max, preferred));
    board.style.setProperty('--columns', Math.ceil(count / rows));
  }
  let controller, layout;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function arrange(hints, glide) {
    const from = glide && !still.matches && tiles.map(tile => tile.article.getBoundingClientRect());
    controller?.abort();
    controller = new AbortController();
    board.classList.remove('adaptive', 'centered', 'orbit');
    board.style.removeProperty('--layout-height');
    board.querySelectorAll(':scope > svg, :scope > .data-card').forEach(node => node.remove());
    for (const tile of tiles) {
      tile.article.removeAttribute('style');
      tile.article.classList.remove('highlighted');
    }
    sound.bind(hints?.signals);
    layout = hints ? positionPlayers(board, sources, hints, sound, controller.signal) : { resize: basicGrid };
    if (!hints) window.addEventListener('resize', basicGrid, { signal: controller.signal });
    layout.resize();
    layout.playback?.(tiles);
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
  const reportPlayback = cinemaMode(arrangement?.cinema ?? (copies === 5), () => layout.resize());
  $('controls').hidden = false;
  sound.configure();
  arrange(arrangement);
  report();
  const canvas = liveCanvas({ board, sources, sound, arrangement, arrange, advance, delay_seconds,
    changeMedia, report, onChange: () => stage.refresh() });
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
      const playback = data.advance === undefined ? data.mix : { ...data.mix, advance: data.advance };
      const plan = planViews({ layout: 'video_grid', urls: data.addresses, audio: data.audio, playback,
        copies: data.copies, delay_seconds: data.delay_seconds, arrangement: data.arrangement, labels: data.sources.map(s => s.label) },
        data.advance || data.arrangement?.tracks ? scene.parameters : undefined);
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
