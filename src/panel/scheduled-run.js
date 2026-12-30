// The page an alarm opens: panel.html?hook=<id>. It runs one saved hook with no panel open,
// then closes. It checks the approval itself, so opening it by hand gives nothing extra.
import { onAgentEvent } from './agent.js';
import { skillsOn } from './agentskills-ui.js';
import { addNote } from './chat.js';
import { $ } from './dom.js';
import { destinationChanged, scheduledHookAllowed } from './grants.js';
import { previousResults, recordRun, takeTurn } from './hook-activity.js';
import { namesOf, onPage, titleOf } from './hook-plan.js';
import { hookSkill, runHook } from './hook-run.js';
import { stopCheck, withScheduledTabs } from './scheduled-tabs.js';
import { loadStore, modelInfo, state } from './state.js';
import { changedLists, read } from './store.js';
import { page, posing, workOnTab } from './tab.js';
import { beginTrace, endTrace, traceStep } from './traces.js';

const params = new URLSearchParams(globalThis.location?.search ?? '');
export const scheduledId = params.get('hook');
const LONGEST = 4 * 60_000;
const wait = (ms, signal) => new Promise((done) => {
  if (signal.aborted) return done();
  setTimeout(done, ms);
  signal.addEventListener('abort', done, { once: true });
});

export async function runScheduled() {
  document.title = 'Harness203 is checking a page';
  document.querySelector('header').hidden = $('composer').hidden = true; // nothing here to press or type in
  addNote('Harness203 is checking a page for one of your hooks. This tab closes by itself.');
  try {
    // “Check now” pressed twice, or as the alarm goes off, is one check.
    await navigator.locks.request('harness203:hook:' + scheduledId, { ifAvailable: true }, (mine) =>
      // One at a time, so several hooks set for nine o'clock do not open several pages at once.
      mine && withScheduledTabs(scheduledId, params.get('revision'), (run, openPage, keepPage) =>
        navigator.locks.request('harness203:scheduled', () => check(scheduledId, run, openPage, keepPage))));
  } finally {
    const { id } = await chrome.tabs.getCurrent();
    await stopCheck(id);
  }
}

function skillChanged(rule, changes) {
  const names = namesOf(rule);
  const differs = (change, matches) => {
    const selected = list => JSON.stringify((Array.isArray(list) ? list : []).filter(matches));
    return change && selected(change.oldValue) !== selected(change.newValue);
  };
  return differs(changes.agentSkills, s => names.includes(s.name)) ||
    differs(changes.agentSkillsOff, name => names.includes(name));
}

async function check(id, run, openPage, keepPage) {
  const stop = new AbortController();
  const { signal } = stop;
  let why = 'slow';
  let rule;
  const revision = params.get('revision');
  // Listen before reading the grant, including while this tab is loading its settings.
  chrome.storage.onChanged.addListener(async (items, area) => {
    if (area !== 'local' || signal.aborted) return;
    // Compare the approved rules, never the randomized ciphertext. Stop if
    // a changed rule cannot be read.
    try {
      for (const name of ['skillHooks', 'agentSkills']) {
        if (!items[name]) continue;
        const [oldValue, newValue] = await changedLists(name, items[name]);
        items = { ...items, [name]: { oldValue, newValue } };
      }
    } catch {
      why = 'changed';
      stop.abort();
      return;
    }
    const removed = items.skillHooks && !items.skillHooks.newValue?.some(r => r?.id === id && r.sha256 === revision);
    const revoked = items.settings && !items.settings.newValue?.termsAccepted;
    if (!removed && !revoked && !items.providers && !items.activeModel && !(rule && skillChanged(rule, items))) {
      if (!items.destinations || !rule?.destination) return;
      if (!await destinationChanged(rule.destination, items.destinations).catch(() => true)) return;
    }
    if (signal.aborted) return;
    why = 'changed';
    stop.abort();
  });
  const rules = await read('skillHooks', []);
  rule = (Array.isArray(rules) ? rules : []).find(r => r?.id === id);
  if (!rule?.enabled || rule.sha256 !== revision) return;
  await loadStore();
  const skills = skillsOn();
  const note = result => recordRun(id, { ...result, run, watched: true, binding: rule.binding });
  const skip = (reason) => note({ outcome: 'skipped', reason });
  if (!await scheduledHookAllowed(rule, skills)) return skip('paused');
  const timer = setTimeout(() => stop.abort(), LONGEST);

  let tabId;
  // Closing the page is how a person says no to this check.
  chrome.tabs.onRemoved.addListener((closed) => {
    if (closed !== tabId || signal.aborted) return;
    why = 'you';
    stop.abort();
  });
  // Someone who goes to the page may stay and use it. It is theirs from then on: it is not closed afterwards,
  // and the check ends if they go somewhere else in it.
  let taken = false;
  chrome.tabs.onActivated.addListener(({ tabId: shown }) => {
    if (shown !== tabId || shown === posing || taken) return;
    taken = true;
    keepPage().catch(() => {});
  });
  // The address can change inside one document too. A change the hook's own step made is the hook's.
  const where = { until: Infinity };
  chrome.tabs.onUpdated.addListener((id, { url }) => {
    if (id !== tabId || !url || signal.aborted || url === where.here?.url) return;
    if (Date.now() <= where.until) where.here = null; // read again before the next step
    else if (taken) {
      why = 'left';
      stop.abort();
    }
  });
  try {
    let place;
    while ((place = await takeTurn(() => !signal.aborted)) === 'limit') await wait(15_000, signal);
    if (place !== 'ok' || signal.aborted) return await skip(why);
    workOnTab(tabId = await openPage());
    const { status, ...expected } = await opened(tabId, signal) ?? {};
    if (!expected.url) return await note(signal.aborted ? { outcome: 'stopped', reason: why } : { outcome: 'failed', reason: 'unopened' });
    // A sign-in page on another site is not the page that was agreed to.
    if (new URL(expected.url).origin !== rule.origin) return await note({ outcome: 'failed', reason: 'moved' });
    // An error page has nothing to check, so no model is paid to read it. Some apps answer 404 for pages that work.
    if (status >= 400 && status !== 404) return await note({ outcome: 'failed', reason: 'refused' });
    if (taken && !onPage(rule.page, expected.url)) return await note({ outcome: 'stopped', reason: 'left' });
    if (rule.destination && !onPage(rule.page, expected.url)) return await note({ outcome: 'failed', reason: 'address' });

    const skill = hookSkill(rule, skills);
    const trace = state.trace = beginTrace({ kind: 'hook', prompt: titleOf(rule) + ' · On a schedule', event: rule.event, skill: skill.name,
      page: { url: expected.url, title: '' }, model: modelInfo() });
    const earlier = await previousResults(id, rule.binding);
    const title = rule.destination ? (await chrome.tabs.get(tabId)).title : '';
    where.until = 0;
    const result = await runHook({ rule, skill, expected, tabId, title, signal, earlier, run, place: where, taken: () => taken, onEvent: onAgentEvent });
    if (result.reason === 'left') result.outcome = 'stopped';
    if (signal.aborted) traceStep(trace, { stop: 'aborted' });
    state.trace = null;
    await endTrace(trace, result.failure, !!state.settings.traces);
    await note({ ...result, ...(signal.aborted && { reason: why }) });
  } catch {
    await note(signal.aborted ? { outcome: 'stopped', reason: why } : { outcome: 'failed', reason: 'work' });
  } finally {
    clearTimeout(timer);
  }
}

// Wait for the page, and a moment more for one that draws itself with a script.
async function opened(tabId, signal) {
  for (let i = 0; i < 60 && !signal.aborted; i++) {
    await wait(500, signal);
    const tab = await chrome.tabs.get(tabId).catch(() => null); // null once it is closed
    if (!tab || tab.status === 'complete') break;
  }
  // ponytail: a fixed pause. A slower page gives "could not read"; wait for its own text if that turns out common.
  await wait(2000, signal);
  if (signal.aborted) return null;
  const { documentId, url, status } = await page({ type: 'ping' }, { tabId }).catch(() => ({}));
  return documentId ? { documentId, url, status } : null;
}
