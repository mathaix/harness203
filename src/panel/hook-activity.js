// What each hook did lately, and how many hooks ran in the last minute, for all panels together.
// This must never become a browsing history: no address, page title or page text is kept,
// except the short result a scheduled hook was made to keep.
import { plural } from './dom.js';
import { read, store } from './store.js';

const RUNS = 'hookRuns';
const STARTS = 'hookStarts';
const KEEP = 10;
const PER_MINUTE = 5;

const REASONS = {
  model: 'The model did not answer. Check the connection in Settings.',
  long: 'It stopped after eight requests to the model. Ask for less in one run.',
  work: 'It could not finish on this page. Test the hook to see more.',
  you: 'You stopped it.',
  left: 'The page changed before it finished.',
  changed: 'The hook or the model was changed while it ran.',
  slow: 'It took longer than four minutes.',
  paused: 'The skill or model changed. Open this hook, check it and save it.',
  moved: 'The page sent Harness203 to another site, such as a sign-in page.',
  unopened: 'The page did not open. Check its address and your connection.',
  limit: 'Five hooks had already run in the last minute.',
  busy: 'Harness203 was busy with something else in this tab.',
};
export const whyText = (entry) => REASONS[entry.reason] ?? '';

const all = async () => {
  const runs = await read(RUNS, {});
  return runs && typeof runs === 'object' && !Array.isArray(runs) ? runs : {};
};
export async function hookRuns(id) {
  const runs = await all();
  return id === undefined ? runs : Array.isArray(runs[id]) ? runs[id] : [];
}

const change = (job) => navigator.locks.request('harness203:' + RUNS, async () => {
  const rules = await read('skillHooks', []);
  const live = new Set((Array.isArray(rules) ? rules : []).map((r) => r?.id));
  // Activity goes with its hook, whichever way the hook was deleted.
  const runs = Object.fromEntries(Object.entries(await all()).filter(([id]) => live.has(id)));
  job(runs, live);
  await store.set({ [RUNS]: runs });
});

export const recordRun = (id, { run, outcome, reason, requests = 0, tokens = 0, seconds = 0, report, watched }) => change((runs, live) => {
  if (!live.has(id)) return;
  // The run's random ID only ties this line to its answer in Chat.
  const entry = { at: Date.now(), ...(run ? { run } : {}), outcome, ...(reason ? { reason } : {}), requests, tokens, seconds,
    // Only a scheduled hook keeps what it found, because nobody was there to read it.
    ...(report ? { said: report.message, ...(report.value ? { value: report.value } : {}), ...(report.alert ? { unread: true } : {}) } : {}) };
  const before = Array.isArray(runs[id]) ? runs[id] : [];
  // A check that stopped working is news once, or nobody would notice the silence.
  if (watched && outcome !== 'ok' && !['changed', 'you'].includes(reason) && (!before.length || before[0].outcome === 'ok' || before[0].unread)) entry.unread = true;
  // Skipping again for the same reason must not push the real runs out of the list.
  if (outcome === 'skipped' && before[0]?.outcome === outcome && before[0].reason === reason) before.shift();
  runs[id] = [entry, ...before].slice(0, KEEP);
});
export const markRead = () => change((runs) => { for (const list of Object.values(runs)) for (const entry of Array.isArray(list) ? list : []) delete entry.unread; });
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

export const resultText = (entry) => entry.said ? found(entry) : whyText(entry);
const found = ({ value, said }) => (value && !said.includes(value) ? value + ' · ' : '') + said;
const SAID = { ok: 'Ran', failed: 'Could not finish', stopped: 'Stopped', skipped: 'Skipped' };
export const outcomeText = (entry) => SAID[entry.outcome] ?? 'Ran';
export const lastText = (entry) => entry ? outcomeText(entry) + ' ' + ago(entry.at) : 'Has not run yet';

// Requests are counted apart from runs: one run can make several.
export const spentText = ({ seconds, requests, tokens }) => [
  plural(seconds, 'second'),
  requests ? plural(requests, 'request') + ' to the model' : 'No requests to the model',
  tokens && plural(tokens, 'token').replace(/^\d+/, (n) => Number(n).toLocaleString()),
].filter(Boolean).join(' · ');
