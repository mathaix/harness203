// The page an alarm opens: panel.html?hook=<id>. It runs one saved hook with no panel open,
// then closes. It checks the approval itself, so opening it by hand gives nothing extra.
import { onAgentEvent } from './agent.js';
import { skillsOn } from './agentskills-ui.js';
import { addNote } from './chat.js';
import { scheduledHookAllowed } from './grants.js';
import { hookRuns, recordRun, takeTurn } from './hook-activity.js';
import { titleOf } from './hook-plan.js';
import { hookSkill, runHook } from './hook-run.js';
import { modelInfo, state } from './state.js';
import { read } from './store.js';
import { page } from './tab.js';
import { beginTrace, endTrace, traceStep } from './traces.js';

export const scheduledId = new URLSearchParams(globalThis.location?.search ?? '').get('hook');
const LONGEST = 4 * 60_000;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function runScheduled() {
  document.title = 'Harness203 is checking a page';
  addNote('Harness203 is checking a page for one of your hooks. This tab closes by itself.');
  try {
    // One at a time, so several hooks set for nine o'clock do not open several pages at once.
    await navigator.locks.request('harness203:scheduled', () => check(scheduledId));
  } finally {
    const { id } = await chrome.tabs.getCurrent();
    await chrome.tabs.remove(id);
  }
}

async function check(id) {
  const rules = await read('skillHooks', []);
  const rule = (Array.isArray(rules) ? rules : []).find((r) => r?.id === id);
  if (!rule?.enabled) return;
  const skills = skillsOn();
  // The random ID ties news to what is on screen in Hooks.
  const note = (result) => recordRun(id, { run: crypto.randomUUID(), watched: true, ...result });
  const skip = (reason) => note({ outcome: 'skipped', reason });
  if (!await scheduledHookAllowed(rule, skills)) return skip('paused');

  const stop = new AbortController();
  const { signal } = stop;
  let why = 'slow';
  const timer = setTimeout(() => stop.abort(), LONGEST);
  chrome.storage.onChanged.addListener((items, area) => {
    if (area !== 'local') return;
    const same = !items.skillHooks || items.skillHooks.newValue?.some((r) => r?.id === id && r.sha256 === rule.sha256);
    if (same && !['providers', 'activeModel', 'agentSkills', 'agentSkillsOff'].some((key) => items[key])) return;
    why = 'changed';
    stop.abort();
  });

  let tab;
  try {
    let place;
    while ((place = await takeTurn(() => !signal.aborted)) === 'limit') await wait(15_000);
    if (place !== 'ok') return await skip(why);
    tab = await chrome.tabs.create({ url: rule.page, active: false });
    const expected = await opened(tab.id, signal);
    if (!expected) return await note({ outcome: 'failed', reason: signal.aborted ? why : 'unopened' });
    // A sign-in page on another site is not the page that was agreed to.
    if (new URL(expected.url).origin !== rule.origin) return await note({ outcome: 'failed', reason: 'moved' });

    const skill = hookSkill(rule, skills);
    const trace = state.trace = beginTrace({ kind: 'hook', prompt: titleOf(rule) + ' · On a schedule', event: rule.event, skill: skill.name,
      page: { url: expected.url, title: '' }, model: modelInfo() });
    const earlier = (await hookRuns(id)).filter((entry) => entry.said).slice(0, 5);
    const result = await runHook({ rule, skill, expected, tabId: tab.id, signal, earlier, onEvent: onAgentEvent });
    if (signal.aborted) traceStep(trace, { stop: 'aborted' });
    state.trace = null;
    await endTrace(trace, result.failure, !!state.settings.traces);
    await note({ ...result, ...(signal.aborted && { reason: why }) });
  } catch {
    await note({ outcome: 'failed', reason: 'work' });
  } finally {
    clearTimeout(timer);
    // Leave it open if the person has started looking at it.
    const now = tab && await chrome.tabs.get(tab.id).catch(() => null);
    if (now && !now.active) await chrome.tabs.remove(now.id);
  }
}

// Wait for the page, and a moment more for one that draws itself with a script.
async function opened(tabId, signal) {
  for (let i = 0; i < 60 && !signal.aborted; i++) {
    await wait(500);
    if ((await chrome.tabs.get(tabId)).status === 'complete') break;
  }
  // ponytail: a fixed pause. A slower page gives "could not read"; wait for its own text if that turns out common.
  await wait(2000);
  if (signal.aborted) return null;
  const { documentId, url } = await page({ type: 'ping' }, { tabId }).catch(() => ({}));
  return documentId ? { documentId, url } : null;
}
