// What each hook did lately, and how many hooks ran in the last minute, for all panels together.
// This must never become a browsing history: no address, page title or page text is kept,
// except the short result a scheduled hook was made to keep.
import { clip } from '../lib.js';
import { plural } from './dom.js';
import { read, store } from './store.js';

const RUNS = 'hookRuns';
const STARTS = 'hookStarts';
const KEEP = 10;
const PER_MINUTE = 5;

const REASONS = {
  model: 'The model did not answer. Check the connection in Settings.',
  long: 'It ran out of model replies before it had an answer. Test the hook to build it a script, or ask for less.',
  style: 'The style failed to apply. Check the CSS for resource links or imports.',
  work: 'It could not finish on this page. Test the hook to see more.',
  repaired: 'A step no longer worked, so your model did the job this time. Test the hook to repair its script.',
  you: 'You stopped it.',
  left: 'The page changed before it finished.',
  changed: 'The hook or the model was changed while it ran.',
  slow: 'It took longer than four minutes.',
  paused: 'The skill or model changed. Open this hook, check it and save it.',
  address: 'The page opened at another address. Check the saved page before sending.',
  moved: 'The page sent Harness203 to another site, such as a sign-in page.',
  window: 'No regular Chrome window was open. Missed checks run once when a window opens.',
  runner: 'Chrome could not open the check. Try Check now.',
  refused: 'The site answered with an error. Your model was not used.',
  unopened: 'The page did not open. Check its address and your connection.',
  limit: 'Five hooks had already run in the last minute.',
  busy: 'Harness203 was busy with something else in this tab.',
};
export const whyText = (entry) => REASONS[entry.reason] ?? '';

// Rows for the person to look through later: enough to be useful, without filling the storage.
export function keptRows(table, answer = false) {
  if (!table?.rows?.length) return undefined;
  const rows = [];
  let size = 0;
  for (const row of table.rows.slice(0, 200)) {
    const cells = table.columns.map((_, i) => clip(String(row[i] ?? ''), 500));
    size += JSON.stringify(cells).length;
    if (size > 20_000) break;
    rows.push(cells);
  }
  return { columns: [...table.columns], rows, total: table.rows.length, ...(answer && { answer }) };
}

const all = async () => {
  const runs = await read(RUNS, {});
  return runs && typeof runs === 'object' && !Array.isArray(runs) ? runs : {};
};
export async function hookRuns(id) {
  const runs = await all();
  return id === undefined ? runs : Array.isArray(runs[id]) ? runs[id] : [];
}

// Quiet checks must not displace the last confirmed send. Reserve one slot
// within both limits and discard that exception when the approved setup changes.
function keepResults(entries, limit, binding) {
  const kept = entries.slice(0, limit);
  if (binding && entries.length > limit) {
    const sent = entries.find(entry => entry.binding === binding && entry.delivery === 'sent' && entry.said);
    if (sent && !kept.includes(sent)) kept[limit - 1] = sent;
  }
  return kept;
}

// Compare only readings from this page, skill, provider and destination. A test never writes one.
export async function previousResults(id, binding) {
  if (!id || !binding) return [];
  return keepResults((await hookRuns(id)).filter(entry => entry.said && entry.binding === binding), 5, binding);
}

const change = (job) => navigator.locks.request('harness203:' + RUNS, async () => {
  const rules = await read('skillHooks', []);
  const live = new Map((Array.isArray(rules) ? rules : []).map(r => [r?.id, r]));
  // Activity goes with its hook, whichever way the hook was deleted.
  const runs = Object.fromEntries(Object.entries(await all()).filter(([id]) => live.has(id)));
  job(runs, live);
  await store.set({ [RUNS]: runs });
});

export const recordRun = (id, { run, outcome, reason, requests = 0, tokens = 0, seconds = 0, report, table, watched, binding, delivery }) => change((runs, live) => {
  if (!live.has(id)) return;
  // The worker can see a closing tab just as the runner finishes recording it.
  let before = Array.isArray(runs[id]) ? runs[id] : [];
  const early = run && before.find(entry => entry.run === run);
  if (early && !early.sending) return;
  // The worker noted the send first, and it is the one that knows how that ended.
  if (early) {
    before = before.filter(entry => entry !== early);
    delivery = early.delivery;
  }
  const entry = { at: Date.now(), ...(run ? { run } : {}), outcome, ...(reason ? { reason } : {}), requests, tokens, seconds,
    // Only a scheduled hook keeps what it found, because nobody was there to read it.
    ...(delivery && { delivery }),
    ...(report ? { binding, said: report.message, ...(report.print ? { print: report.print } : {}), ...(table ? { table } : {}), ...(report.value ? { value: report.value } : {}), ...(report.alert ? { unread: true } : {}) } : {}) };
  // Stopping a check is quiet. It does not acknowledge a later pause.
  const last = before[0];
  if (watched && outcome !== 'ok' && !['changed', 'you', 'left'].includes(reason) &&
      (!last || last.outcome === 'ok' || last.unread || ['changed', 'you', 'left', 'window'].includes(last.reason))) {
    entry.unread = true;
    // The same trouble is one piece of news, and it moves along to the newest check that has it.
    for (const old of before) {
      if (old.outcome === 'ok') break;
      delete old.unread;
    }
  }
  // Skipping again for the same reason must not push the real runs out of the list.
  if (outcome === 'skipped' && before[0]?.outcome === outcome && before[0].reason === reason) before.shift();
  runs[id] = keepResults([entry, ...before], KEEP, live.get(id)?.binding);
});
// How a send ended, from the worker. The panel that started it may be gone, or may have given up waiting.
export const recordDelivery = (id, run, delivery, known = false) => change((runs, live) => {
  if (!live.has(id)) return;
  const before = Array.isArray(runs[id]) ? runs[id] : [];
  const entry = before.find(e => e.run === run);
  if (entry) entry.delivery = delivery;
  else if (!known) runs[id] = keepResults([{ at: Date.now(), run, outcome: delivery === 'sent' ? 'ok' : 'failed', delivery, sending: true,
    ...(delivery !== 'sent' && live.get(id).event === 'schedule' && { unread: true }) }, ...before], KEEP, live.get(id).binding);
});
// A result that arrived after the list was drawn must keep its badge.
export const markRead = (seen) => change((runs) => {
  for (const list of Object.values(runs)) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) if (seen.has(entry.run)) delete entry.unread;
  }
});
export const clearRuns = (id) => change((runs) => { delete runs[id]; });

// A redirect loop or many open tabs must not create an unlimited stream of model calls.
// `wanted` says whether the hook may still run, so one turned off while it waited here uses no place.
export const takeTurn = (wanted) => navigator.locks.request('harness203:' + STARTS, async () => {
  const now = Date.now();
  const saved = await read(STARTS, []);
  const recent = (Array.isArray(saved) ? saved : []).filter((at) => at > now - 60_000 && at <= now);
  if (!wanted()) return 'gone';
  if (recent.length >= PER_MINUTE) return 'limit';
  await store.set({ [STARTS]: [...recent, now] });
  if (wanted()) return 'ok';
  await store.set({ [STARTS]: recent });
  return 'gone';
});

export function ago(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return plural(minutes, 'minute') + ' ago';
  if (minutes < 24 * 60) return plural(Math.floor(minutes / 60), 'hour') + ' ago';
  return 'on ' + new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
}

export const resultText = (entry) => entry.said || whyText(entry);
const SAID = { ok: 'Ran', failed: 'Could not finish', stopped: 'Stopped', skipped: 'Skipped' };
export const outcomeText = (entry) => entry.delivery === 'sent' ? 'Sent' :
  entry.delivery === 'unknown' ? 'Delivery unconfirmed' : entry.delivery && entry.delivery !== 'skipped' ? 'Not sent' : SAID[entry.outcome] ?? 'Ran';
export const lastText = (entry) => entry ? outcomeText(entry) + ' ' + ago(entry.at) : 'Has not run yet';

// Requests are counted apart from runs: one run can make several.
export const spentText = ({ seconds, requests, tokens }) => [
  plural(seconds, 'second'),
  requests ? plural(requests, 'request') + ' to the model' : 'No requests to the model',
  tokens && plural(tokens, 'token').replace(/^\d+/, (n) => Number(n).toLocaleString()),
].filter(Boolean).join(' · ');
