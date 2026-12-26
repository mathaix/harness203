import { h } from '../dom.js';
import { loadHistory } from '../history.js';
import { loadTraces } from '../traces.js';
import { citationUrl, cloudText } from './conversations.js';
import { cloudStatus, localRecordId } from './sync.js';

const encoder = new TextEncoder();
const recentCount = 10;
const stops = new Set(['stop', 'length', 'toolUse', 'error', 'aborted']);
const timestamp = value => typeof value === 'string' ? Date.parse(value) : NaN;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
const clean = (value, secrets, limit) => cloudText(value, secrets).trim().slice(0, limit);

function activityUrl(value, secrets) {
  const url = citationUrl(value);
  if (!url || url.length > 2048 ||
      secrets.some(secret => typeof secret === 'string' && secret.trim() && value === secret)) return null;
  try {
    const decoded = decodeURIComponent(url);
    const redacted = cloudText(decoded, secrets);
    if (cloudText(url, secrets) !== url || (redacted !== decoded && redacted !== url)) return null;
    return url;
  } catch { return null; }
}

export async function historyMutation(entry, secrets = []) {
  const createdAt = timestamp(entry?.at);
  if (!nonnegative(createdAt) || typeof entry?.id !== 'string' || !entry.id ||
      !['finished', 'stopped', 'failed'].includes(entry.result)) return null;
  const url = activityUrl(entry.url, secrets);
  const actions = (Array.isArray(entry.did) ? entry.did : []).slice(0, 100)
    .map(action => clean(action, secrets, 400)).filter(Boolean);
  return { kind: 'history.create', id: await localRecordId('history', entry.id, createdAt),
    origin: url ? new URL(url).origin : null, url, title: clean(entry.title, secrets, 300),
    asked: clean(entry.asked, secrets, 4000) || '(selection only)', answered: clean(entry.reported, secrets, 6000),
    actions, result: entry.result, model: clean(entry.model, secrets, 300), createdAt };
}

export async function traceMutation(trace, secrets = []) {
  const startedAt = timestamp(trace?.startedAt);
  if (!nonnegative(startedAt) || typeof trace?.id !== 'string' || !trace.id || !nonnegative(trace.ms) ||
      !nonnegative(startedAt + trace.ms) || !['ok', 'error', 'stopped'].includes(trace.outcome)) return null;
  const steps = [];
  let bytes = 2;
  for (const step of Array.isArray(trace.steps) ? trace.steps : []) {
    if (!nonnegative(step?.at) || step.at > trace.ms || Object.hasOwn(step, 'approval')) continue;
    const safe = { at: step.at };
    const tool = clean(step.tool, secrets, 128);
    if (/^[\w.-]+$/.test(tool)) safe.tool = tool;
    if (nonnegative(step.ms) && step.ms <= trace.ms - step.at) safe.ms = step.ms;
    if (typeof step.ok === 'boolean') safe.ok = step.ok;
    const summary = clean(step.summary, secrets, 400);
    if (summary) safe.summary = summary;
    if (stops.has(step.stop)) safe.stop = step.stop;
    if (Object.keys(safe).length === 1) continue;
    bytes += encoder.encode(JSON.stringify(safe)).length + (steps.length ? 1 : 0);
    if (bytes > 64 * 1024) break;
    steps.push(safe);
    if (steps.length === 200) break;
  }
  return { kind: 'trace.create', id: await localRecordId('trace', trace.id, startedAt),
    title: clean(trace.page?.title, secrets, 300) || 'Run trace', model: clean(trace.model?.model, secrets, 300),
    status: trace.outcome, startedAt, finishedAt: startedAt + trace.ms, steps };
}

export const isActivity = kind => kind === 'history' || kind === 'trace';
export const isActivityMutation = kind => /^(history|trace)\.(create|delete)$/.test(kind);
export async function localActivityMutations(sensitive) {
  const [history, traces] = await Promise.all([loadHistory(), loadTraces()]);
  return (await Promise.all([
    ...history.slice(-recentCount).reverse().map(entry => historyMutation(entry, sensitive)),
    ...traces.slice(-recentCount).reverse().map(entry => traceMutation(entry, sensitive)),
  ])).filter(Boolean);
}

const heading = item => item.kind === 'history' ? 'History entry' : 'Run trace';
const content = item => item.kind === 'history'
  ? [item.asked, item.answered, item.url, ...item.actions]
  : item.steps.map(({ at, tool, ms, ok, summary, stop }) =>
    [`+${at} ms`, tool, ms === undefined ? '' : `${ms} ms elapsed`, ok === undefined ? '' : ok ? 'Succeeded' : 'Failed',
      summary, stop].filter(Boolean).join(' · '));
const subtitle = item => [item.result ?? item.status, item.model, new Date(item.createdAt ?? item.startedAt).toLocaleString()].filter(Boolean).join(' · ');
const textRows = item => [h('p', { text: subtitle(item) }),
  ...content(item).filter(Boolean).map(text => h('p', { class: 'activity-text', text }))];

export function sharedActivity({ button, attempt, confirm }) {
  function entries(current, cache, q, expanded, remove, discard) {
    const items = new Map(Object.values(cache.records).filter(item => isActivity(item.kind)).map(item => [item.id, item]));
    for (const { body } of cache.pending) {
      if (isActivityMutation(body.kind) && body.kind.endsWith('.create') && !items.has(body.id)) {
        items.set(body.id, { ...body, kind: body.kind.split('.')[0] });
      }
    }
    const rows = [];
    for (const item of [...items.values()].sort((a, b) => (b.createdAt ?? b.startedAt) - (a.createdAt ?? a.startedAt))) {
      const { id, kind, revision } = item;
      const title = item.title || item.asked;
      if (q && ![heading(item), title, subtitle(item), ...content(item)].some(text => text?.toLowerCase().includes(q))) continue;
      const pending = cache.pending.find(op => op.chatId === id);
      rows.push(h('div', { class: 'entry cloud-chat cloud-activity', 'data-id': id },
        h('strong', { text: `${heading(item)} · ${title}` }),
        h('div', { class: 'hint', text: cloudStatus(cache, id) }),
        h('details', { open: expanded.has(id) }, h('summary', { text: 'Read' }), ...textRows(item)),
        !pending && button('Delete shared copy', () => confirm('Delete shared activity?', [
          h('p', { text: 'Delete this copy for all connected devices. Local history and traces stay on this device.' }),
        ], 'Delete shared copy', () => remove(current, id, [{ kind: `${kind}.delete`, id, expectedRevision: revision }]))),
        pending?.problem && button('Discard pending change', () => attempt(() => discard(current, pending)))));
    }
    return rows.length ? [h('h3', { class: 'library-heading', text: 'Synced activity' }), ...rows] : [];
  }

  return { entries };
}
