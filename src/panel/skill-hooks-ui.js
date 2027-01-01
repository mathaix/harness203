// Lists saved hooks and what each did last. Hooks that need a click show as buttons in Chat.
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h } from './dom.js';
import { changeSkillHook, hookDestination, isAttachableUrl, matchesHookTrigger, validSkillHook } from './grants.js';
import { hookRuns, lastText, markRead } from './hook-activity.js';
import { deleteHook, drawActivity, openHook, wireHookEditor } from './hook-editor.js';
import { describeRule, namesOf, suggests } from './hook-plan.js';
import { hookRow, placeRows } from './hook-row.js';
import { openRun, isScheduled } from './schedule.js';
import { hookAnswer, hookRunning } from './skill-hooks.js';
import { checksRunning, stopCheck } from './scheduled-tabs.js';
import { fixedTab } from './tab.js';
import { state } from './state.js';
import { read } from './store.js';
import { hostOf } from './urls.js';
import { inView, onView, showView } from './views.js';

let draw = 0;
const fresh = new Set(); // results first seen since Hooks was opened

async function attempt(job) {
  $('skill-hooks-error').textContent = $('hook-saved').textContent = '';
  try {
    await job();
  } catch (error) {
    $('skill-hooks-error').textContent = error.message;
    renderSkillHooks();
  }
}

// Resuming a hook needs a new look only when its skill or model changed since.
async function turnOn(rule, ready) {
  if (!ready) {
    renderSkillHooks(); // it stays paused until the review is saved
    return openHook({ rule, turnOn: true });
  }
  return changeSkillHook(rule, { ...rule, enabled: true }, skillsOn().find((s) => s.name === rule.skill));
}

// A panel can stay alive behind another tab, window or editor. A row must
// actually come into view before its current batch of news counts as seen.
const unread = new Map();
const visible = new Set();
let observer;
async function acknowledge() {
  const turn = draw;
  if (!visible.size || document.hidden || !inView('hooks') || $('hook-home').hidden) return;
  // A side panel belongs to its pinned tab. A panel opened as a standalone
  // extension page has a tab of its own.
  const tab = await chrome.tabs.getCurrent() ?? (fixedTab && await chrome.tabs.get(fixedTab).catch(() => null));
  if (!tab?.active) return;
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  if (!win?.focused || win.state === 'minimized' || turn !== draw || document.hidden || !inView('hooks') || $('hook-home').hidden) return;
  const seen = new Set([...visible].flatMap(row => unread.get(row) ?? []));
  if (seen.size) await markRead(seen);
}

export async function renderSkillHooks() {
  const turn = ++draw;
  const [list, runs, checks] = await Promise.all([read('skillHooks', []), hookRuns(), checksRunning()]);
  const skills = skillsOn();
  const rules = (Array.isArray(list) ? list : []).filter((r) => r?.id);
  const ready = await Promise.all(rules.map((rule) => validSkillHook(rule, skills)));
  if (turn !== draw) return;
  const open = isAttachableUrl(state.tab?.url);
  $('hooks-site').textContent = open ? hostOf(state.tab.url) : 'This site';
  $('hooks-here').querySelector('.none').textContent = open ? 'Nothing set up here yet.' : 'Open a web page to set up hooks for it.';
  $('new-hook').disabled = !open;
  observer?.disconnect();
  visible.clear();
  unread.clear();
  placeRows('skill', rules, rules.map((rule, i) => {
    const list = Array.isArray(runs[rule.id]) ? runs[rule.id] : [];
    const [last] = list;
    // A later check with nothing to tell must not hide the news before it.
    const news = list.find((entry) => entry.unread) ?? list.find((entry) => fresh.has(entry.run)) ?? list.find((entry) => entry.said);
    if (news?.unread) fresh.add(news.run);
    const on = ready[i] && rule.enabled;
    const answer = hookAnswer(rule.id, last);
    const here = hookRunning(rule.id);
    const running = here || checks.has(rule.id);
    const description = describeRule(rule);
    if (rule.destination && ready[i]) {
      description.title = description.title.replace(/^Run /, '');
      description.detail += ' · Can send to ' + (hookDestination(rule.destination)?.name ?? 'destination');
    }
    const row = hookRow(rule, { ...description, on: rule.enabled, good: on && last?.outcome === 'ok',
      status: !rule.enabled ? 'Paused' : !on ? 'Needs a look: ' + (rule.destination ? 'review skill, model and destination' : suggests(rule) || rule.localStyle ? 'the skill changed' : 'the skill or model changed') :
        running ? 'Running now' : suggests(rule) || rule.localStyle ? 'On' : lastText(last),
      news, results: list.filter((entry) => entry.said), isNew: fresh.has(news?.run),
      link: running ? h('button', { type: 'button', class: 'link', text: 'Stop', 'aria-label': 'Stop ' + description.title,
        onclick: () => attempt(() => here ? state.runController?.abort() : stopCheck(checks.get(rule.id))) }) : on && isScheduled(rule) ? h('button', { type: 'button', class: 'link', text: 'Check now', onclick: () => openRun(rule) }) : answer && h('button', { type: 'button', class: 'link', text: 'View result', onclick: () => {
        showView('chat');
        answer.scrollIntoView({ block: 'start' });
      } }),
      toggle: () => attempt(() => rule.enabled ? changeSkillHook(rule, { enabled: false }) : turnOn(rule, ready[i])),
      open: () => attempt(() => openHook({ rule })), remove: () => attempt(() => deleteHook(rule)) });
    if (news?.unread) unread.set(row.querySelector('.hook-news') ?? row, list.filter(entry => entry.unread).map(entry => entry.run));
    return row;
  }), $('skill-hook-list'));
  drawActivity();
  for (const row of unread.keys()) observer.observe(row);
}

// Matching is local, even when a skill needs a connected service. Selecting
// a suggestion goes through the same composer as a manually typed command.
let refresh = 0;
export async function showSkillShortcuts(fill, events) {
  const turn = ++refresh;
  const bar = $('hook-shortcuts');
  const url = state.tab?.url;
  bar.hidden = true;
  const rules = await read('skillHooks', []);
  if (!Array.isArray(rules)) return;
  const skills = skillsOn();
  const shown = new Set();
  const buttons = [];
  let followUp = false;
  for (const rule of rules) {
    if (!rule?.enabled || !suggests(rule)) continue;
    const visit = rule.source ? events.completed.get(rule.source) : events.page;
    if (!visit || !await matchesHookTrigger(rule, skills, visit, url)) continue;
    if (rule.source) followUp = true;
    for (const name of namesOf(rule)) {
      if (shown.has(name)) continue;
      shown.add(name);
      buttons.push(h('button', { type: 'button', class: 'pill', text: skillTitle(name),
        title: 'Add /' + name + ' to your message', onclick: () => fill(name) }));
    }
  }
  if (turn !== refresh) return;
  bar.replaceChildren(h('span', { text: followUp ? 'Next steps' : 'For this page' }), ...buttons);
  bar.hidden = !buttons.length;
}

export function wireSkillHooks(setBusy) {
  observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && unread.has(target) && target.checkVisibility()) visible.add(target);
      else visible.delete(target);
    }
    acknowledge();
  });
  document.addEventListener('visibilitychange', acknowledge);
  chrome.tabs.onActivated.addListener(acknowledge);
  chrome.windows.onFocusChanged.addListener(acknowledge);
  onView('hooks', renderSkillHooks);
  $('new-hook').onclick = () => attempt(() => openHook());
  $('doc-skill-hooks-open').onclick = () => showView('hooks');
  $('hooks-view').addEventListener('viewleave', () => { $('hook-saved').textContent = ''; fresh.clear(); });
  wireHookEditor(setBusy);
}
