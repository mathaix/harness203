// Saving this form enables a future model call. Keep the approved skill and
// model fixed while the editor is open, even if another tab changes either.
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h } from './dom.js';
import { changeSkillHook, hookBinding, hookEvents, hookSkillAvailable, isAttachableUrl, matchesHookTrigger, validSkillHook } from './grants.js';
import { describePlan, namesOf, suggests } from './hook-plan.js';
import { reviewSaved } from './hook-form.js';
import { hookScope } from './hook-scope.js';
import { current, state } from './state.js';
import { read } from './store.js';
import { hostOf } from './urls.js';
import { currentTab, page } from './tab.js';
import { inView, onView, showView } from './views.js';
import { matchesStyle } from '../style-hooks.js';

const field = (name) => $('skill-hook-' + name);
let draw = 0;

async function update(rule, fields) {
  $('skill-hooks-error').textContent = '';
  try {
    await changeSkillHook(rule, fields);
  } catch (error) {
    $('skill-hooks-error').textContent = error.message;
    renderSkillHooks();
  }
}

export async function renderSkillHooks() {
  const turn = ++draw;
  const list = await read('skillHooks', []);
  const skills = skillsOn();
  const rows = await Promise.all((Array.isArray(list) ? list : []).filter((r) => r?.id).map(async (rule) => {
    const ready = await validSkillHook(rule, skills);
    const plan = rule.version === 2 && Array.isArray(rule.skills) ? describePlan(rule) : null;
    const on = ready && rule.enabled;
    return h('div', { class: 'saved-style' },
      h('strong', { text: plan?.action ?? skillTitle(rule.skill) }),
      !plan && h('span', { text: rule.origin + rule.path }),
      h('span', { text: plan?.when ?? hookEvents[rule.event] }),
      h('div', { class: 'actions' },
        h('span', { class: on ? 'applied' : '', text: !rule.enabled ? 'Off' : on ? 'On' : suggests(rule) ? 'Paused · Check skill' : 'Paused · Check skill and model' }),
        rule.enabled && h('button', { class: 'ghost', text: 'Turn off', onclick: () => update(rule, { enabled: false }) }),
        h('button', { class: 'ghost', text: on ? 'Edit' : 'Review and enable', onclick: () => plan ? reviewSaved(rule) : editSkillHook(rule) }),
        h('button', { class: 'ghost danger', text: 'Delete', onclick: () => update(rule, null) })));
  }));
  if (turn === draw) field('list').replaceChildren(...rows);
}

async function editSkillHook(rule) {
  const errors = $('skill-hooks-error');
  errors.textContent = '';
  try {
    const tab = await currentTab();
    if (!rule && !isAttachableUrl(tab.url)) throw new Error('Open a web page to create a skill hook.');
    const expected = rule ? null : await page({ type: 'ping' }, { tabId: tab.id });
    const origin = rule?.origin ?? expected.origin;
    const all = skillsOn();
    const model = current();
    if (!all.length) throw new Error('Turn on a skill in Skills first.');
    const bindings = new Map(await Promise.all(all.map(async (skill) => [skill.name, {
      suggest: await hookBinding(skill, 'suggest'), run: await hookBinding(skill, 'page:load'),
    }])));
    if (!inView('hooks')) return;
    const dialog = field('editor');
    const form = field('form');
    const picker = field('name');
    const trigger = field('event');
    field('title').textContent = rule ? 'Review skill hook' : 'New skill hook';
    field('origin').textContent = origin;
    trigger.value = rule?.event ?? 'suggest';
    const selectedPath = hookScope('skill-hook', origin, rule?.path ?? new URL(expected.url).pathname, !!rule);
    let skills;
    picker.onchange = () => {
      field('body').textContent = skills[picker.selectedIndex]?.body ?? '';
      field('error').textContent = picker.value ? '' : !model && trigger.value !== 'suggest' ?
        'Connect a model in Settings to run a skill automatically.' : 'Choose an available skill.';
      field('save').disabled = !picker.value;
    };
    trigger.onchange = () => {
      const suggest = trigger.value === 'suggest';
      const chosen = picker.value;
      skills = suggest ? all : model ? all.filter(hookSkillAvailable) : [];
      picker.replaceChildren(...skills.map((s) => h('option', { value: s.name, text: skillTitle(s.name) })));
      if (chosen) picker.value = chosen;
      field('save').textContent = suggest ? 'Save shortcut' : 'Enable hook';
      field('info').textContent = suggest ? 'This skill appears above the message box on matching pages. It only runs when you send it.' :
        model ? 'Each run can send page text to ' + hostOf(model.baseUrl) + ' (' + model.modelId +
        ') and use credits. Keep this panel open to see results in Chat. Only page reading and local CSS are available.' : '';
      picker.onchange();
    };
    picker.replaceChildren();
    trigger.onchange();
    if (rule) picker.value = rule.skill;
    picker.onchange();
    form.querySelector('details').open = false;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const save = field('save');
      if (save.disabled) return;
      save.disabled = true;
      try {
        const path = selectedPath();
        const name = picker.value;
        const binding = bindings.get(name)[trigger.value === 'suggest' ? 'suggest' : 'run'];
        const fields = { origin, path, event: trigger.value, binding };
        if (expected) {
          if (!matchesStyle(fields, expected.url)) throw new Error('Choose a section that includes this page.');
          await page({ type: 'ping', expected: { documentId: expected.documentId, url: expected.url } }, { tabId: tab.id });
        }
        const skill = skillsOn().find((s) => s.name === name);
        await changeSkillHook(rule, fields, skill);
        dialog.close();
      } catch (error) {
        field('error').textContent = error.message;
      } finally {
        save.disabled = false;
      }
    };
    dialog.showModal();
  } catch (error) {
    errors.textContent = error.message;
  }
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

export function wireSkillHooks() {
  onView('hooks', renderSkillHooks);
  // Reuse the normal review flow. Importing a skill never enables a hook.
  $('hook-import').onclick = () => {
    showView('skills');
    $('agentskill-add').click();
  };
  $('new-skill-hook').onclick = () => editSkillHook();
  $('doc-skill-hooks-open').onclick = () => showView('hooks');
  field('event').replaceChildren(...Object.entries(hookEvents).map(([value, text]) => h('option', { value, text })));
  field('cancel').onclick = () => field('editor').close();
  field('editor').onclose = () => { field('form').onsubmit = null; };
}
