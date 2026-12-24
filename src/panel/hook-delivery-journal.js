// Sends what a hook prepared. It runs in the worker, so closing a panel cannot cut a send short, and every send is
// written down before it starts. One that never got an answer stays “unknown”, and the same data is not sent
// again by itself. The data is not kept, only a fingerprint that recognises it.
import { postHook } from './destinations.js';
import { sendPrint, sendTarget } from './grants.js';
import { recordDelivery } from './hook-activity.js';
import { read, store } from './store.js';

const KEY = 'hookDeliveries';
const KEEP = 20; // for each hook

// { hook id: [{ id, run, at, state: 'pending' | 'sent' | 'failed' | 'unknown', status?, digest, again? }] }, newest first.
const change = (job) => navigator.locks.request('harness203:' + KEY, async () => {
  const [rules, all] = await Promise.all([read('skillHooks', []), read(KEY, {})]);
  const live = new Set(rules.map((rule) => rule?.id));
  const journal = Object.fromEntries(Object.entries(all).filter(([id]) => live.has(id)));
  const result = job(journal);
  await store.set({ [KEY]: journal });
  return result;
});

export const forgetDeleted = () => change(() => {}); // every change leaves out hooks that are gone

// Only the worker sends, so whatever is still pending as it starts was cut off by Chrome closing.
async function settle() {
  const cut = await change((journal) => Object.entries(journal).flatMap(([hook, list]) =>
    list.filter((entry) => entry.state === 'pending').map((entry) => {
      entry.state = 'unknown';
      return [hook, entry.run];
    })));
  for (const [hook, run] of cut) await recordDelivery(hook, run, 'unknown');
}

// 'sent', 'unknown', or the status the destination refused it with.
const post = (dest, body, key) => postHook(dest, body, key).then(
  // A gateway that gave up waiting cannot say whether the destination got it.
  (status) => status >= 200 && status < 300 ? 'sent' : status === 504 ? 'unknown' : status,
  () => 'unknown');

async function send({ rule, run, preview, print, body }) {
  const dest = await sendTarget({ rule, preview, print });
  if (!dest) return 'changed';
  if (!navigator.onLine) return 'offline';
  if (preview) return post(dest, body, crypto.randomUUID());
  const digest = await sendPrint(rule.id, dest, body);
  const entry = await change((journal) => {
    const list = journal[rule.id] ?? [];
    const last = list.find((e) => e.state !== 'failed');
    const same = last?.state === 'unknown' && last.digest === digest;
    if (same && !last.again) return null;
    // Sent again under its old ID, so a destination that got it the first time can tell.
    const next = { id: same ? last.id : crypto.randomUUID(), run, at: Date.now(), state: 'pending', digest };
    journal[rule.id] = [next, ...list.filter((e) => !same || e !== last)].slice(0, KEEP);
    return next;
  });
  if (!entry) return 'held';
  const result = await post(dest, body, entry.id);
  await change((journal) => {
    const saved = journal[rule.id]?.find((e) => e.id === entry.id);
    if (saved) Object.assign(saved, typeof result === 'number' ? { state: 'failed', status: result } : { state: result });
  });
  await recordDelivery(rule.id, run, result);
  return result;
}

export function wireDelivery() {
  const settled = settle().catch(() => {});
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    // Only our own panel page asks for a send, never a page's content script.
    if (message?.type !== 'hook:deliver' || sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('panel.html'))) return;
    settled.then(() => send(message)).then(respond, () => respond('unknown'));
    return true;
  });
}

// The send that holds back others with the same data, until the person says otherwise.
export async function unconfirmed(id) {
  const last = ((await read(KEY, {}))[id] ?? []).find((entry) => entry.state !== 'failed');
  return last?.state === 'unknown' ? last : null;
}
export const allowAgain = (id, delivery) => change((journal) => {
  const entry = journal[id]?.find((e) => e.id === delivery);
  if (entry) entry.again = true;
});
