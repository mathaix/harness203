// The top document reports a visit. The panel chooses the skill from storage,
// checks the live document and runs a fresh conversation for that visit only.
import { onAgentEvent } from './agent.js';
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { addNote, append, clearThinking, showThinking } from './chat.js';
import { h } from './dom.js';
import { recordRun, takeTurn } from './hook-activity.js';
import { completedTurn, isOwn, suggests, titleOf } from './hook-plan.js';
import { hookSkill, runHook } from './hook-run.js';
import { destinationChanged, skillHookAllowed, skillPrint } from './grants.js';
import { modelInfo, state } from './state.js';
import { changedLists, read } from './store.js';
import { currentTab, fixedTab, page } from './tab.js';
import { pageUrl } from './urls.js';
import { attachTraceSummary, showTraceProgress } from './trace-chat.js';
import { beginTrace, endTrace, traceStep } from './traces.js';
import { showView } from './views.js';

// Where each hook last wrote in this panel's Chat, to go back to from Hooks.
const answers = new Map();
let runningId;
// Only the answer of the run in question: another tab may have run the same hook since.
export const hookAnswer = (id, last) => {
  const { run, marker } = answers.get(id) ?? {};
  return marker?.isConnected && (runningId === id || (run && run === last?.run)) ? marker : null;
};
export const hookRunning = (id) => runningId === id;

async function runSkill({ rule, skill, expected, title, event, place }, { setBusy, refreshTab, refreshHooks }) {
  setBusy(true);
  const { signal } = state.runController;
  const label = titleOf(rule) + (event === 'skill:complete' ? ' · After ' + skillTitle(rule.source) :
    event === 'page:load' ? ' · Page opened' : ' · Address changed');
  const note = h('span', { text: 'Running ' + label });
  const marker = append(h('div', { class: 'note hook-run', role: 'status' }, note,
    h('button', { type: 'button', class: 'link', text: 'Manage hooks', onclick: () => showView('hooks') })), true);
  answers.set(rule.id, { marker });
  runningId = rule.id;
  refreshHooks();
  showThinking();
  const trace = state.trace = beginTrace({ kind: 'hook', prompt: label, event, skill: skill.name,
    page: { url: expected.url, title }, model: modelInfo() });
  showTraceProgress(trace);
  let result = { outcome: 'failed', reason: 'work' };
  try {
    result = await runHook({ rule, skill, expected, tabId: fixedTab, title, event, signal, place, onEvent: onAgentEvent });
  } finally {
    const { run, outcome, failure } = result;
    answers.set(rule.id, { run, marker });
    if (signal.aborted && !trace.steps.some((s) => s.stop === 'aborted')) traceStep(trace, { stop: 'aborted' });
    state.trace = null;
    runningId = null;
    const saved = endTrace(trace, failure, !!state.settings.traces);
    note.textContent = outcome === 'failed' ? titleOf(rule) + ' couldn’t finish' :
      (outcome === 'ok' ? 'Ran ' : 'Stopped ') + label;
    if (rule.tool && outcome === 'ok') note.textContent += ' · ' + result.text;
    if (result.delivery === 'sent') note.textContent += ' · Sent to destination';
    if (failure) addNote(failure, 'error');
    attachTraceSummary(trace, !!state.settings.traces, saved);
    clearThinking(true);
    setBusy(false);
    refreshTab();
  }
  return result;
}

export function wireSkillEvents(controls) {
  let timer, pending, generation = 0, paused = false;
  // The run in progress. It owns its Stop signal and the reason it ended, so an earlier run
  // that is still being recorded can never clear or stop a later one.
  let active;
  // Changes during a visit must neither start newly saved hooks on an old
  // event nor cancel other tabs' unrelated work.
  const changed = new Set();
  const events = { page: { event: 'page:load' }, completed: new Map() };
  function clear() {
    events.completed.clear();
    controls.refreshShortcuts();
  }
  // Say why a run ended, for the hook's own activity.
  function stop(reason) {
    if (!active || active.controller.signal.aborted) return;
    active.why = reason;
    active.controller.abort();
  }
  function cancel(reason = 'you') {
    clearTimeout(timer);
    pending = null;
    generation++;
    changed.clear();
    stop(reason);
  }

  async function dispatch(queue, turn) {
    const rules = await read('skillHooks', []);
    if (!Array.isArray(rules) || !rules.length) return;
    // Each hook runs once for a visit, however many completions follow.
    const ran = new Set();
    // New successful completions append to the queue during iteration.
    for (const visit of queue) {
      if (generation !== turn || state.busy || state.rec) return;
      if (visit.source) {
        const current = await page({ type: 'ping', expected: visit.expected }, { tabId: fixedTab }).catch(() => null);
        if (!current || generation !== turn || state.busy || state.rec) return;
        events.completed.set(visit.source, visit);
        controls.refreshShortcuts();
      }
      for (const rule of rules) {
        if (!rule?.enabled || suggests(rule) || generation !== turn || changed.has(rule.id)) continue;
        const skills = skillsOn();
        const tab = await currentTab();
        if (tab.id !== fixedTab || new URL(tab.url).pathname !== visit.path) return;
        if (!await skillHookAllowed(rule, skills, visit, tab.url)) continue;
        const own = isOwn(rule) || !!rule.tool;
        const skill = hookSkill(rule, skills);
        // A chain may visit each skill only once, including the skill that started it.
        const chain = visit.source ? [...visit.chain ?? [], visit.source] : [];
        if (!skill || ran.has(rule.id) || (!own && chain.includes(skill.name))) continue;
        const expected = visit.expected ?? { documentId: visit.documentId, url: pageUrl(tab.url) };
        const info = await page({ type: 'ping', expected }, { tabId: fixedTab }).catch(() => null);
        if (!info) return;
        if (generation !== turn || state.busy || state.rec) return;
        // It may have been turned off a moment ago.
        const wanted = () => generation === turn && !state.busy && !state.rec && !changed.has(rule.id);
        const slot = await takeTurn(wanted);
        if (slot === 'limit') {
          if (!paused) addNote('Hooks paused after five runs in a minute.');
          paused = true;
          await recordRun(rule.id, { outcome: 'skipped', reason: 'limit' });
          continue;
        }
        paused = false;
        if (generation !== turn || state.busy || state.rec) return;
        // Asked again last, with nothing awaited before the run.
        if (slot === 'gone' || !wanted()) continue;
        ran.add(rule.id);
        const event = rule.event === 'page:load' ? 'page:load' : visit.event;
        const place = { until: 0 };
        const mine = active = { rule, why: 'you', place, done: runSkill({ rule, skill, expected, title: info.title, event, place }, controls) };
        mine.controller = state.runController; // made as the run began
        let result;
        try {
          result = await mine.done;
        } finally {
          if (active === mine) active = null;
        }
        const { outcome } = result;
        await recordRun(rule.id, { ...result, reason: outcome === 'stopped' ? mine.why : result.reason });
        // Stop ends the visit. A failed or changed hook loses only its own follow-ups.
        if (turn !== generation) return;
        if (mine.revoked) continue;
        if (outcome === 'stopped') return;
        if (outcome === 'failed') continue;
        // Only a real skill can be what another hook waits for.
        if (!own) queue.push({ event: 'skill:complete', source: skill.name, print: await skillPrint(skill), path: visit.path, expected, chain });
      }
    }
  }

  // Say so on the hook when its moment passed while the panel was doing something else.
  async function missed(visit) {
    const tab = await currentTab().catch(() => null);
    const rules = await read('skillHooks', []);
    for (const rule of tab && Array.isArray(rules) ? rules : []) {
      if (await skillHookAllowed(rule, skillsOn(), visit, tab.url)) await recordRun(rule.id, { outcome: 'skipped', reason: 'busy' });
    }
  }

  async function start(queue, turn) {
    // A provider or a tool can still be unwinding after Stop. Wait for the
    // actual run, then recheck ownership before touching the new document.
    if (active) await active.done.catch(() => {});
    if (turn !== generation) return;
    // Its moment has passed even if the panel is busy. Left pending, a later
    // path change in this document would count as the load.
    if (pending === queue[0]) pending = null;
    if (state.busy || state.rec) return missed(queue[0]);
    try {
      await dispatch(queue, turn);
    } catch (error) {
      if (turn === generation && !state.busy) addNote(error.message, 'error');
    }
  }

  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!fixedTab || sender.id !== chrome.runtime.id || sender.tab?.id !== fixedTab ||
        sender.frameId !== 0 || msg?.type !== 'hook:visit' || !msg.documentId) return;
    if (!['page:load', 'page:navigate'].includes(msg.event)) return;
    // The running hook opened this page itself. That neither ends its run nor starts others, so hooks cannot chase each other.
    if (active && Date.now() < active.place.until) {
      active.place.here = null;
      events.page = { event: msg.event, path: msg.path, documentId: msg.documentId };
      return clear();
    }
    // Preserve a pending load only across redirects in the same document.
    // Require a match on both the loaded path and the settled path.
    const loadPath = msg.event === 'page:load' ? msg.path :
      msg.loadPath ?? (pending?.documentId === msg.documentId ? pending.loadPath : undefined);
    cancel('left');
    const visit = { event: msg.event, path: msg.path, documentId: msg.documentId, loadPath };
    events.page = visit;
    clear();
    if (state.rec || (state.busy && !active)) return void missed(visit);
    pending = visit;
    const turn = generation;
    // Wait out bursts of client-side redirects. A stale document simply drops out.
    timer = setTimeout(() => start([visit], turn), 750);
  });
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local') return;
    if (changes.providers || changes.activeModel || changes.agentSkills || changes.agentSkillsOff) return cancel('changed');
    if (changes.destinations && active?.rule.destination) {
      const mine = active;
      destinationChanged(mine.rule.destination, changes.destinations).catch(() => true).then(changed => {
        if (!changed || active !== mine || mine.controller.signal.aborted) return;
        mine.revoked = true;
        stop('changed');
      });
    }
    if (!changes.skillHooks) return;
    let oldValue, newValue;
    try { [oldValue, newValue] = await changedLists('skillHooks', changes.skillHooks); }
    catch { return cancel('changed'); }
    const before = new Map((Array.isArray(oldValue) ? oldValue : []).map(r => [r?.id, r]));
    for (const rule of Array.isArray(newValue) ? newValue : []) {
      if (JSON.stringify(before.get(rule?.id)) !== JSON.stringify(rule)) changed.add(rule?.id);
      before.delete(rule?.id);
    }
    for (const id of before.keys()) changed.add(id);
    if (active && changed.has(active.rule.id) && !active.controller.signal.aborted) {
      active.revoked = true;
      stop('changed');
    }
  });
  window.addEventListener('pagehide', () => cancel('left'));
  return {
    events,
    reset() {
      cancel();
      clear();
    },
    finish(expected, loaded, trace) {
      if (!fixedTab || !expected?.documentId || !loaded.size || !completedTurn(trace)) return;
      const path = new URL(expected.url).pathname;
      start([...loaded].map(([source, print]) => ({ event: 'skill:complete', source, print, expected, path })), generation);
    },
  };
}
