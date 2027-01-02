import { patchFields, patchLayout } from './patch.js';
import { describePlan, describeSignal } from '../../tools/browser-layout/describe.js';
import { checkSignalSources } from '../../tools/browser-layout/scene.js';
import { check } from '../../tools/browser-layout/check.js';
import { manualPlayback } from '../../tools/browser-layout/videos.js';
import { describeMedia, mediaEdit, reindex, reverseMedia } from './media.js';

// Only report geometry, declared reactions and mixer settings. Never return URLs,
// titles, card text, embedded content or the channel name to the model.
export function measure(board, sources, sound, layout) {
  const bounds = board.getBoundingClientRect();
  const levels = sound.faders();
  const boxes = [...board.querySelectorAll(':scope > article, :scope > .data-card')].map((el, i) => {
    const r = el.getBoundingClientRect();
    const info = sources[i]?.provider ?? 'card';
    const gain = levels[i] == null ? '' : ' fader ' + levels[i] + '%';
    return (i + 1) + ' ' + info + gain + ' ' + Math.round(r.width) + '×' + Math.round(r.height) +
      ' at ' + Math.round(r.left - bounds.left) + ',' + Math.round(r.top - bounds.top);
  });
  const mode = layout?.tracks?.map(t => t.frames[0].shape ?? 'grid').join('/') ||
    (layout?.orbit_seconds || layout?.connectors ? 'ring' : layout?.anchor || 'grid');
  const rule = layout?.spotlight;
  const spot = rule ? ' · spotlight ' + (rule.seconds ? 'every ' + rule.seconds + ' s' : 'on play') : '';
  return 'Canvas ' + board.clientWidth + '×' + board.clientHeight + ' · ' + mode + spot +
    (document.body.classList.contains('cinema') ? ' · Cinema' : '') + '. ' +
    (layout?.signals ?? []).map(r => describeSignal(r) + ' ').join('') + boxes.join('; ');
}

// Proposals stay in this document. Only the most recent ticket can commit,
// once, while the controls and the set of videos still match the preview.
export function liveCanvas({ board, sources, sound, arrangement, arrange, advance, delay_seconds, changeMedia, report, onChange }) {
  if (arrangement) {
    arrangement = { ...arrangement };
    delete arrangement.cinema;
  }
  const opened = crypto.randomUUID();
  const channel = new BroadcastChannel('canvas-' + opened);
  const history = [];
  // Measure where the tiles come to rest, not a moment of the glide between layouts.
  const receipt = () => {
    for (const glide of board.getAnimations({ subtree: true })) if (glide.id === 'glide') glide.finish();
    return measure(board, sources, sound, arrangement) + (advance ? '. Playlist in link order.' : '');
  };
  const cinema = () => document.body.classList.contains('cinema');
  const controls = () => JSON.stringify([cinema(), sound.overrides(), sound.selection()]);
  let pending, committing = false;
  function prepare(action, args) {
    pending = null;
    const undo = action === 'undo';
    if (undo && !history.length) throw new Error('No canvas edits left to undo.');
    if (!undo && args.media !== undefined) check(args.media, patchFields.media, 'media');
    const edited = !undo && args.media ? mediaEdit(sources, args.media) : undefined;
    const media = edited && (edited.sources.length !== sources.length || edited.sources.some((source, i) => source !== sources[i])) ? edited : undefined;
    const base = media ? reindex(arrangement, sources.length, media, args) : arrangement;
    const next = undo ? history.at(-1) : {
      media, layout: patchLayout(base, args, media?.sources.length ?? sources.length, !!sound.followCenter),
      cinema: args.cinema === cinema() ? undefined : args.cinema, volumes: args.volumes,
    };
    const target = next.media?.sources ?? sources;
    if (!undo && next.volumes && target.some(s => s.provider !== 'YouTube')) throw new Error('Faders require all YouTube videos.');
    if (next.media && target.some(manualPlayback)) {
      if (advance) throw new Error('Playlists need YouTube or TikTok videos.');
      if (delay_seconds) throw new Error('Staggered starts need YouTube or TikTok videos.');
      if (sound.followCenter) throw new Error('Follow sound needs YouTube or TikTok videos.');
    }
    const { addresses, preview } = next.media ? describeMedia(sources, next.media) : { preview: [] };
    if (next.media && advance) preview.push('Press Play playlist to restart the updated lineup.');
    if (!undo && !media && next.volumes) {
      const overrides = sound.overrides();
      if (next.volumes.every((level, i) => level === overrides[i])) next.volumes = undefined;
    }
    if (next.media || next.layout !== arrangement) checkSignalSources(next.layout, target, !!sound.followCenter);
    if (next.layout !== arrangement) {
      if (arrangement?.signals && !next.layout?.signals) preview.push('Remove playback signals.');
      if (arrangement?.spotlight && !next.layout?.spotlight) preview.push('Turn off the playback spotlight.');
      const plan = describePlan({ layout: 'video_grid', sources: target.map(({ provider }) => ({ provider })),
        addresses: target.map(s => s.url), arrangement: next.layout, audio: 'focus' });
      preview.push(plan.geometry || 'Default grid', ...plan.preview);
    }
    if (next.cinema !== undefined) preview.push(next.cinema ? 'Cinema on' : 'Cinema off');
    if (next.volumes) preview.push('Faders · ' + next.volumes.map(n => n === null ? 'automatic' : n + '%').join(', '));
    if (!preview.length) throw new Error('No canvas changes requested.');
    const ticket = crypto.randomUUID();
    pending = { ticket, undo, next, before: controls() };
    return { preview, addresses, ticket };
  }
  async function commit(ticket) {
    const proposal = pending;
    pending = null;
    if (!proposal || proposal.ticket !== ticket || proposal.before !== controls() || board.querySelector('.editor')) {
      throw new Error('Canvas changed. Inspect it again before editing.');
    }
    await apply(proposal.next, proposal.undo, false, proposal.before);
    return { receipt: receipt() };
  }
  async function apply(next, undo, glide, before) {
    const previous = { layout: arrangement, cinema: next.cinema === undefined ? undefined : cinema(),
      media: next.media && { ...reverseMedia(sources, next.media), channels: sound.channels() },
      volumes: next.volumes && sound.overrides() };
    if (next.media) await changeMedia(next.media, () => before === controls());
    if (next.media || next.layout !== arrangement) {
      arrange(next.layout, glide && !next.media);
      arrangement = next.layout;
    }
    if (next.cinema !== undefined && next.cinema !== cinema()) document.getElementById('cinema').click();
    if (next.media) report();
    if (next.volumes) sound.overrides(next.volumes);
    if (undo) history.pop();
    else {
      history.push(previous);
      if (history.length > 20) history.shift();
    }
    onChange?.();
  }
  // The Arrange panel is the person's own hand in this tab, so it needs no
  // ticket. It shares the checks and the undo history with edits from Chat,
  // and cancels a proposal that described the layout as it was.
  const refuses = changes => {
    try {
      patchLayout(arrangement, changes, sources.length, !!sound.followCenter);
      return '';
    } catch (error) {
      return error.message;
    }
  };
  function edit(changes) {
    if (committing) return;
    pending = null;
    const layout = patchLayout(arrangement, changes, sources.length, !!sound.followCenter);
    if (layout === arrangement) return;
    apply({ layout }, false, true)
      .catch(error => { document.getElementById('status').textContent = error.message; });
  }
  async function undoLast() {
    if (committing || !history.length || board.querySelector('.editor')) return;
    pending = null;
    committing = true;
    try { await apply(history.at(-1), true, true, controls()); }
    finally { committing = false; }
  }
  channel.onmessage = async ({ data: { action, id, args, ticket } }) => {
    try {
      if (committing) throw new Error('A canvas edit is still in progress.');
      if (action === 'inspect') channel.postMessage({ reply: id, receipt: receipt() });
      else if (action === 'commit') {
        committing = true;
        try { channel.postMessage({ reply: id, ...await commit(ticket) }); }
        finally { committing = false; }
      } else if (action === 'patch' || action === 'undo') channel.postMessage({ reply: id, ...prepare(action, args) });
    } catch (error) {
      channel.postMessage({ reply: id, error: error.message });
    }
  };
  window.addEventListener('pagehide', () => {
    channel.postMessage('closed');
    channel.close();
  }, { once: true });
  return { opened, receipt: receipt(), busy: () => committing, edit, refuses, undo: undoLast, layout: () => arrangement, undoable: () => history.length > 0,
    replaced() { pending = null; history.length = 0; onChange?.(); } };
}
