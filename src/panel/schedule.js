// When a scheduled hook runs next, and the alarms that start it. Used by the worker and the panel,
// so nothing here needs a page, a model or an open panel.
import { read } from './store.js';

const MINUTE = 60_000;
export const EVERY = [30, 60, 180, 360, 720]; // minutes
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
  if (every) return every < 60 ? 'Every ' + every + ' minutes' : every === 60 ? 'Every hour' : 'Every ' + every / 60 + ' hours';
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
const scheduled = async () => {
  const rules = await read('skillHooks', []);
  return new Map((Array.isArray(rules) ? rules : []).filter((r) => r?.enabled && isScheduled(r)).map((r) => [alarmName(r), r]));
};

// One change at a time. As Chrome starts, an alarm that was missed goes off while the alarms are being set again.
const inTurn = (job) => navigator.locks.request('harness203:alarms', job);

export const syncAlarms = (now = Date.now()) => inTurn(async () => {
  const [missing, runs, alarms] = await Promise.all([scheduled(), read('hookRuns', {}), chrome.alarms.getAll()]);
  for (const { name } of alarms) {
    if (name.startsWith('hook:') && !missing.delete(name)) await chrome.alarms.clear(name);
  }
  for (const [name, rule] of missing) {
    // A repeating hook starts soon after it is saved, so there is something to compare the next one with.
    const when = rule.every ? Math.max(now + 30_000, (runs[rule.id]?.[0]?.at ?? 0) + rule.every * MINUTE) : nextRun(rule, now);
    await chrome.alarms.create(name, { when });
  }
});

export async function onHookAlarm({ name }) {
  const rule = await inTurn(async () => {
    const found = (await scheduled()).get(name);
    if (found) await chrome.alarms.create(name, { when: nextRun(found, Date.now()) });
    return found;
  });
  if (rule) await openRun(rule.id);
}

// The model loop needs a real page: Chrome stops a worker that waits long for a reply. This one closes itself.
export const openRun = (id) => chrome.tabs.create({ url: chrome.runtime.getURL('panel.html?hook=' + encodeURIComponent(id)), active: false });

// How many results the person has not seen, on the toolbar button.
export async function showBadge() {
  const [runs, rules] = await Promise.all([read('hookRuns', {}), read('skillHooks', [])]);
  const live = (Array.isArray(rules) ? rules : []).flatMap((r) => runs[r?.id] ?? []);
  const count = live.filter((entry) => entry?.unread).length;
  await chrome.action.setBadgeText({ text: count ? String(count) : '' });
}
