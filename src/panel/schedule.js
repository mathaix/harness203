// When a scheduled hook runs next, and the alarms that start it. Used by the worker and the panel,
// so nothing here needs a page, a model or an open panel.
import { recordRun } from './hook-activity.js';
import { read, store } from './store.js';

const MINUTE = 60_000;
export const EVERY = [1, 5, 15, 30, 60, 180, 360, 720]; // minutes
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS = [1, 2, 3, 4, 5];

// What the editor offers: a repeat, or a clock time on some days.
export const OFTEN = new Map([...EVERY.map((every) => [String(every), { every }]), ['daily', { days: [0, 1, 2, 3, 4, 5, 6] }], ['weekdays', { days: WEEKDAYS }],
  ...[1, 2, 3, 4, 5, 6, 0].map((d) => [DAYS[d], { days: [d] }])]);
export const oftenText = ({ every, days }) => every ? scheduleText({ every }) : whichDays(days);
export const oftenKey = ({ every, days }) => [...OFTEN].find(([, o]) => every ? o.every === every : Array.isArray(days) && o.days?.join() === days.join())?.[0];

export const isScheduled = (rule) => rule?.event === 'schedule';

// Either { every: minutes } or { at: '09:00', days: [1, 2, 3, 4, 5] }, with Sunday as 0.
export function checkSchedule({ every, at, days }) {
  if (every !== undefined && at === undefined && days === undefined && EVERY.includes(every)) return { every };
  // Only what the editor can show again.
  if (every === undefined && oftenKey({ days }) && /^([01]\d|2[0-3]):[0-5]\d$/.test(at)) return { at, days };
  throw new Error('Choose how often, or a time and the days.');
}

const whichDays = (days) => days.length === 7 ? 'Every day' : days.join() === WEEKDAYS.join() ? 'Weekdays' : 'Every ' + DAYS[days[0]];
export function scheduleText({ every, at, days }) {
  if (every) return every === 1 ? 'Every minute' : every < 60 ? 'Every ' + every + ' minutes' : every === 60 ? 'Every hour' : 'Every ' + every / 60 + ' hours';
  return whichDays(days) + ' at ' + at;
}

export const runsPerDay = ({ every }) => 24 * 60 / every;

export function nextRun(rule, now) {
  if (rule.every) return now + rule.every * MINUTE;
  const [hour, minute] = rule.at.split(':').map(Number);
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
  while (next <= now || !rule.days.includes(next.getDay())) {
    next.setDate(next.getDate() + 1); // the clock time stays the same when summer time starts or ends
    next.setHours(hour, minute, 0, 0);
  }
  return next.getTime();
}

// The approval's fingerprint is part of the name, so an edited hook gets a new alarm and the old one goes.
const alarmName = (rule) => 'hook:' + rule.id + ':' + rule.sha256;
const listed = (rules) => new Map((Array.isArray(rules) ? rules : []).filter((r) => r?.enabled && isScheduled(r)).map((r) => [alarmName(r), r]));
const scheduled = async () => listed(await read('skillHooks', []));

// One change at a time. As Chrome starts, an alarm that was missed goes off while the alarms are being set again.
const inTurn = (job) => navigator.locks.request('harness203:alarms', job);

// `before` is the hooks as they were, when one was just saved. One that was not on the list in this form is new to the
// person who saved it, however lately an earlier form ran. Without it, Chrome is starting and only lost alarms are missing.
export const syncAlarms = (now = Date.now(), before) => inTurn(async () => {
  const known = before && listed(before);
  const [missing, runs, alarms] = await Promise.all([scheduled(), read('hookRuns', {}), chrome.alarms.getAll()]);
  await startWaiting(missing);
  for (const { name } of alarms) {
    if (name.startsWith('hook:') && !missing.delete(name)) await chrome.alarms.clear(name);
  }
  for (const [name, rule] of missing) {
    // A repeating hook starts soon after it is saved, so there is something to compare the next one with.
    const last = known && !known.has(name) ? 0 : runs[rule.id]?.[0]?.at ?? 0;
    const when = rule.every ? Math.max(now + 30_000, last + rule.every * MINUTE) : nextRun(rule, now);
    await chrome.alarms.create(name, { when });
  }
});

// Chrome can keep running without a window. Keep just the revision of each missed
// check under the alarm lock. Repeated alarms coalesce and edits invalidate the wait.
async function startWaiting(rules, due) {
  const saved = await read('hookWaiting', []);
  const waiting = new Set((Array.isArray(saved) ? saved : []).filter(name => rules.has(name)));
  if (due) waiting.add(due);
  if (!waiting.size) {
    if (saved.length) await store.remove(['hookWaiting']);
    return;
  }

  const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const target = windows.find(w => w.focused && !w.incognito) ?? windows.find(w => !w.incognito);
  for (const name of waiting) {
    const rule = rules.get(name);
    if (target) {
      try {
        await openRun(rule, target.id);
        waiting.delete(name);
        continue;
      } catch {
        // The window may have closed between listing it and adding the runner.
        if (await chrome.windows.get(target.id).catch(() => null)) {
          waiting.delete(name);
          await recordRun(rule.id, { run: crypto.randomUUID(), watched: true, outcome: 'failed', reason: 'runner' });
          continue;
        }
      }
    }
    if (name === due) await recordRun(rule.id, { run: crypto.randomUUID(), outcome: 'skipped', reason: 'window' });
  }
  if (waiting.size) await store.set({ hookWaiting: [...waiting] });
  else if (saved.length) await store.remove(['hookWaiting']);
}

export const windowOpened = (win) => {
  if (win.type === 'normal' && !win.incognito) return inTurn(async () => startWaiting(await scheduled()));
};

export const onHookAlarm = ({ name }) => inTurn(async () => {
  const rules = await scheduled();
  const rule = rules.get(name);
  if (!rule) return;
  await chrome.alarms.create(name, { when: nextRun(rule, Date.now()) });
  await startWaiting(rules, name);
});

// The model loop needs a real page: Chrome stops a worker that waits long for a reply. This one closes itself.
export function openRun(rule, windowId) {
  const params = new URLSearchParams({ hook: rule.id, revision: rule.sha256 });
  return chrome.tabs.create({ url: chrome.runtime.getURL('panel.html?' + params), active: false, windowId });
}

// How many results the person has not seen, on the toolbar button.
export async function showBadge() {
  const [runs, rules] = await Promise.all([read('hookRuns', {}), read('skillHooks', [])]);
  const live = (Array.isArray(rules) ? rules : []).flatMap((r) => runs[r?.id] ?? []);
  const count = live.filter((entry) => entry?.unread).length;
  await chrome.action.setBadgeText({ text: count ? String(count) : '' });
}
