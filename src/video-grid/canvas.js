import { patchLayout } from './patch.js';
import { describePlan } from '../../tools/browser-layout/describe.js';

// Only report geometry and mixer settings. Never return URLs,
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
  return 'Canvas ' + board.clientWidth + '×' + board.clientHeight + ' · ' + mode +
    (document.body.classList.contains('cinema') ? ' · Cinema' : '') + '. ' + boxes.join('; ');
}

// Proposals stay in this document. Only the most recent ticket can commit,
// once, while the controls and the set of videos still match the preview.
export function liveCanvas({ board, sources, sound, arrangement, arrange }) {
  if (arrangement) {
    arrangement = { ...arrangement };
    delete arrangement.cinema;
  }
  const opened = crypto.randomUUID();
  const channel = new BroadcastChannel('canvas-' + opened);
  const history = [];
  const receipt = () => measure(board, sources, sound, arrangement);
  const cinema = () => document.body.classList.contains('cinema');
  const controls = () => JSON.stringify([cinema(), sound.overrides()]);
  let pending;
  function prepare(action, args) {
    pending = null;
    const undo = action === 'undo';
    if (undo && !history.length) throw new Error('No canvas edits left to undo.');
    const next = undo ? history.at(-1) : {
      layout: patchLayout(arrangement, args, sources.length, !!sound.followCenter),
      cinema: args.cinema === cinema() ? undefined : args.cinema, volumes: args.volumes,
    };
    if (next.volumes && sources.some(s => s.provider !== 'YouTube')) throw new Error('Faders require all YouTube videos.');
    const preview = [];
    if (next.layout !== arrangement) {
      const plan = describePlan({ layout: 'video_grid', sources: sources.map(({ provider }) => ({ provider })),
        addresses: sources.map(s => s.url), arrangement: next.layout, audio: 'focus' });
      preview.push(plan.geometry || 'Default grid', ...plan.preview);
    }
    if (next.cinema !== undefined) preview.push(next.cinema ? 'Cinema on' : 'Cinema off');
    if (next.volumes) preview.push('Faders · ' + next.volumes.map(n => n === null ? 'automatic' : n + '%').join(', '));
    if (!preview.length) throw new Error('No canvas changes requested.');
    const ticket = crypto.randomUUID();
    pending = { ticket, undo, next, before: controls() };
    return { preview, ticket };
  }
  function commit(ticket) {
    const proposal = pending;
    pending = null;
    if (!proposal || proposal.ticket !== ticket || proposal.before !== controls() || board.querySelector('.editor')) {
      throw new Error('Canvas changed. Inspect it again before editing.');
    }
    const { next, undo } = proposal;
    const previous = { layout: arrangement, cinema: next.cinema === undefined ? undefined : cinema(),
      volumes: next.volumes && sound.overrides() };
    if (next.cinema !== undefined && next.cinema !== cinema()) document.getElementById('cinema').click();
    if (next.layout !== arrangement) {
      arrange(next.layout);
      arrangement = next.layout;
    }
    if (next.volumes) sound.overrides(next.volumes);
    if (undo) history.pop();
    else {
      history.push(previous);
      if (history.length > 20) history.shift();
    }
    return { receipt: receipt() };
  }
  channel.onmessage = ({ data: { action, id, args, ticket } }) => {
    try {
      if (action === 'inspect') channel.postMessage({ reply: id, receipt: receipt() });
      else if (action === 'commit') channel.postMessage({ reply: id, ...commit(ticket) });
      else if (action === 'patch' || action === 'undo') channel.postMessage({ reply: id, ...prepare(action, args) });
    } catch (error) {
      channel.postMessage({ reply: id, error: error.message });
    }
  };
  window.addEventListener('pagehide', () => {
    channel.postMessage('closed');
    channel.close();
  }, { once: true });
  return { opened, receipt: receipt(), replaced() { pending = null; history.length = 0; } };
}
