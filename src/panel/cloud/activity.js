import { listPrice } from '../engine.js';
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

export function activityUrl(value, secrets) {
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

const DETAIL_BYTES = 200 * 1024;
const USAGE = ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'];
const DETAIL_TEXT = [['args', 2000], ['output', 4000], ['error', 2000], ['say', 4000], ['approval', 400]];
const declined = step => step.ok === false && /declined this action/i.test(String(step.output ?? ''));

// The fuller record of one step, for an account that agreed to save it: what a tool was given and returned,
// what the model said, a question that was asked. Every word passes the same redaction as the rest.
// Trace text is shortened when it is recorded, so it can end partway through a saved secret, which the
// whole-secret filter cannot see. The unfinished end is removed.
const SHORTENED = /… \(\d+ more characters\)$/;
function cutSecret(value, secrets) {
  const mark = typeof value === 'string' ? SHORTENED.exec(value) : null;
  if (!mark) return value;
  const head = value.slice(0, mark.index);
  for (const secret of secrets) {
    if (typeof secret !== 'string') continue;
    for (let n = Math.min(secret.length - 1, head.length); n >= 3; n--) {
      if (head.endsWith(secret.slice(0, n))) return head.slice(0, -n) + '[redacted]' + mark[0];
    }
  }
  return value;
}

function detailEvent(step, index, secrets) {
  const event = { at: step.at, ...(index !== undefined && { step: index }) };
  for (const [key, limit] of DETAIL_TEXT) {
    const value = clean(cutSecret(step[key], secrets), secrets, limit);
    if (value) event[key] = value;
  }
  if (declined(step)) event.declined = true;
  if (Object.hasOwn(step, 'approval')) {
    event.allowed = step.allowed === true;
    if (nonnegative(step.asked) && step.asked <= step.at) event.asked = step.asked;
  }
  const usage = Object.fromEntries(USAGE.filter(key => nonnegative(step.usage?.[key])).map(key => [key, step.usage[key]]));
  if (Object.keys(usage).length) event.usage = usage;
  return Object.keys(event).length > (index === undefined ? 1 : 2) ? event : null;
}

// What a run used, as numbers: how many replies reported their use, and the tokens of each kind added up.
// Nothing here is text from a page, a prompt or a key. Absent when no reply reported its use. A reply whose
// counts are all zero came from a service that reported none, and is left out rather than counted as free.
const COUNTS = ['input', 'output', 'cacheRead', 'cacheWrite'];
export function runUsage(trace) {
  const used = (Array.isArray(trace?.steps) ? trace.steps : []).filter(step => COUNTS.some(key => step?.usage?.[key] > 0));
  if (!used.length) return null;
  const usage = { calls: used.length };
  for (const key of COUNTS) {
    const sum = used.reduce((total, step) => total + (nonnegative(step.usage[key]) ? step.usage[key] : 0), 0);
    if (!nonnegative(sum)) return null;
    usage[key] = sum;
  }
  return usage;
}

// `full` is true only for a run recorded while this account had agreed to save full details.
export async function traceMutation(trace, secrets = [], full = false) {
  const startedAt = timestamp(trace?.startedAt);
  if (!nonnegative(startedAt) || typeof trace?.id !== 'string' || !trace.id || !nonnegative(trace.ms) ||
      !nonnegative(startedAt + trace.ms) || !['ok', 'error', 'stopped'].includes(trace.outcome)) return null;
  const steps = [];
  let bytes = 2, detailBytes = 0, cut = false;
  const events = [];
  // Whatever limit stops the record, the rest is left out and the record says so.
  const note = (step, index) => {
    const event = full && detailEvent(step, index, secrets);
    if (!event) return;
    if (cut || events.length === 400) { cut = true; return; }
    detailBytes += encoder.encode(JSON.stringify(event)).length + 1;
    if (detailBytes > DETAIL_BYTES) cut = true;
    else events.push(event);
  };
  const all = Array.isArray(trace.steps) ? trace.steps : [];
  for (const [position, step] of all.entries()) {
    if (!nonnegative(step?.at) || step.at > trace.ms) continue;
    if (Object.hasOwn(step, 'approval')) { note(step); continue; }
    const safe = { at: step.at };
    const tool = clean(step.tool, secrets, 128);
    if (/^[\w.-]+$/.test(tool)) safe.tool = tool;
    if (nonnegative(step.ms) && step.ms <= trace.ms - step.at) safe.ms = step.ms;
    if (typeof step.ok === 'boolean') safe.ok = step.ok;
    const summary = clean(step.summary, secrets, 400);
    if (summary) safe.summary = summary;
    if (stops.has(step.stop)) safe.stop = step.stop;
    if (Object.keys(safe).length === 1) { note(step); continue; }
    bytes += encoder.encode(JSON.stringify(safe)).length + (steps.length ? 1 : 0);
    if (bytes > 64 * 1024) { cut = true; break; }
    note(step, steps.length);
    steps.push(safe);
    if (steps.length === 200) { cut = position < all.length - 1; break; }
  }
  // The same model name can be served, and priced, by different services, so the host goes with it.
  const usage = runUsage(trace), named = String(trace.model?.host ?? ''), host = clean(named, secrets, 255) === named ? named : '';
  // A run's question is saved separately under an id made the same way, so the trace can name it. That is
  // the only thing that ties the two together in the account.
  return { kind: 'trace.create', id: await localRecordId('trace', trace.id, startedAt),
    historyId: await localRecordId('history', trace.id, startedAt),
    title: clean(trace.page?.title, secrets, 300) || 'Run trace', model: clean(trace.model?.model, secrets, 300),
    status: trace.outcome, startedAt, finishedAt: startedAt + trace.ms, steps,
    ...(usage && { usage: { ...usage, ...(/^[\w.:[\]-]+$/.test(host) && { host }),
      ...(listPrice(host, trace.model?.model) && { price: listPrice(host, trace.model.model) }) } }),
    ...(full && { detail: { events, ...(clean(trace.prompt, secrets, 4000) && { prompt: clean(trace.prompt, secrets, 4000) }), ...(cut && { cut: true }) } }) };
}

export const isActivity = kind => kind === 'history' || kind === 'trace';
export const isActivityMutation = kind => /^(history|trace)\.(create|delete)$/.test(kind);
// For a Google account, `scope` names the account, this sign-in and what the account agreed to. A run goes up
// only if it was recorded for that account, in this sign-in, after the agreement began. Nothing older is
// ever picked up, and the owner is the one stamped when the run was recorded, never inferred here.
// `saved` stands in for what this browser holds, so the rule can be checked without a browser.
// `known` says which records the cache already accounts for. Those are skipped before any of their text is
// read or cleaned, so a round with nothing new costs a lookup for each kept run and no more.
export async function localActivityMutations(sensitive, scope, saved, known) {
  const [history, traces] = saved ?? await Promise.all([loadHistory(), loadTraces()]);
  const mine = (entry, when, since) => !scope || (entry?.cloud?.accountId === scope.accountId &&
    entry.cloud.device === scope.device && nonnegative(since) && timestamp(when) >= since);
  const full = trace => !!scope && scope.consent.detail === true && trace.cloud?.detail === true &&
    mine(trace, trace.startedAt, scope.consent.detailSince);
  // An account that agreed gets every run it agreed to, however many finished between two syncs or while
  // offline; the queue skips what it already knows. The local test account keeps its cap, which bounds what
  // it uploads at sign-in.
  const recent = list => scope ? list : list.slice(-recentCount);
  const fresh = async (kind, id, when, build) => known && nonnegative(timestamp(when)) && typeof id === 'string' &&
    known(await localRecordId(kind, id, timestamp(when))) ? null : build();
  return (await Promise.all([
    ...recent(history.filter(entry => mine(entry, entry.at, scope?.consent.activitySince))).reverse()
      .map(entry => fresh('history', entry?.id, entry?.at, () => historyMutation(entry, sensitive))),
    ...recent(traces.filter(entry => mine(entry, entry.startedAt, scope?.consent.activitySince))).reverse()
      .map(entry => fresh('trace', entry?.id, entry?.startedAt, () => traceMutation(entry, sensitive, full(entry)))),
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
