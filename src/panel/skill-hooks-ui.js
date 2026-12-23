// Lists saved hooks and what each did last. Hooks that need a click show as buttons in Chat.
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h } from './dom.js';
import { changeSkillHook, isAttachableUrl, matchesHookTrigger, validSkillHook } from './grants.js';
import { hookRuns, lastText, markRead, resultText } from './hook-activity.js';
import { drawActivity, openHook, wireHookEditor } from './hook-editor.js';
import { describeRule, namesOf, suggests } from './hook-plan.js';
import { hookRow, placeRows } from './hook-row.js';
import { openRun, isScheduled } from './schedule.js';
import { hookAnswer, hookRunning } from './skill-hooks.js';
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

// Turning a hook back on needs a new look only when its skill or model changed since.
async function turnOn(rule, ready) {
  if (!ready) {
    renderSkillHooks(); // the switch stays as it was until the review is saved
    return openHook({ rule, turnOn: true });
  }
  return changeSkillHook(rule, { ...rule, enabled: true }, skillsOn().find((s) => s.name === rule.skill));
}

export async function renderSkillHooks() {
  const turn = ++draw;
  const [list, runs] = await Promise.all([read('skillHooks', []), hookRuns()]);
  const skills = skillsOn();
  const rules = (Array.isArray(list) ? list : []).filter((r) => r?.id);
  const ready = await Promise.all(rules.map((rule) => validSkillHook(rule, skills)));
  if (turn !== draw) return;
  const open = isAttachableUrl(state.tab?.url);
  $('hooks-site').textContent = open ? hostOf(state.tab.url) : 'This site';
  $('hooks-here').querySelector('.none').textContent = open ? 'Nothing set up here yet.' : 'Open a web page to set up hooks for it.';
  $('new-hook').disabled = !open;
  placeRows('skill', rules, rules.map((rule, i) => {
    const list = Array.isArray(runs[rule.id]) ? runs[rule.id] : [];
    const [last] = list;
    // A later check with nothing to tell must not hide the news before it.
    const news = list.find((entry) => entry.unread) ?? list.find((entry) => fresh.has(entry.run)) ?? list.find((entry) => entry.said);
    if (news?.unread) fresh.add(news.run);
    const on = ready[i] && rule.enabled;
    const answer = hookAnswer(rule.id, last);
    const running = hookRunning(rule.id);
    return hookRow(rule, { ...describeRule(rule), on: rule.enabled, good: on && last?.outcome === 'ok',
      status: !rule.enabled ? 'Off' : !on ? 'Paused: ' + (suggests(rule) ? 'the skill changed' : 'the skill or model changed') :
        running ? 'Running now' : suggests(rule) ? 'On' : lastText(last),
      news: news && resultText(news), isNew: fresh.has(news?.run),
      link: on && isScheduled(rule) ? h('button', { type: 'button', class: 'link', text: 'Check now', onclick: () => openRun(rule.id) }) : answer && h('button', { type: 'button', class: 'link', text: 'View result', onclick: () => {
        showView('chat');
        answer.scrollIntoView({ block: 'start' });
      } }),
      toggle: () => attempt(() => rule.enabled ? changeSkillHook(rule, { enabled: false }) : turnOn(rule, ready[i])),
      open: () => attempt(() => openHook({ rule })) });
  }), $('skill-hook-list'));
  drawActivity();
  if (inView('hooks') && Object.values(runs).flat().some((entry) => entry?.unread)) markRead();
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
  onView('hooks', renderSkillHooks);
  $('new-hook').onclick = () => attempt(() => openHook());
  $('doc-skill-hooks-open').onclick = () => showView('hooks');
  $('hooks-view').addEventListener('viewleave', () => { $('hook-saved').textContent = ''; fresh.clear(); });
  wireHookEditor(setBusy);
}
