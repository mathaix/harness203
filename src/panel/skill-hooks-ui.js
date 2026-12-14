// Saving this form enables a future model call. Keep the approved skill and
// model fixed while the editor is open, even if another tab changes either.
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h } from './dom.js';
import { changeSkillHook, hookBinding, hookEvents, hookSkillAvailable, isAttachableUrl, validSkillHook } from './grants.js';
import { hookScope } from './hook-scope.js';
import { current } from './state.js';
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
    const ready = await validSkillHook(rule, skills.find((s) => s.name === rule.skill));
    const on = ready && rule.enabled;
    return h('div', { class: 'saved-style' },
      h('strong', { text: skillTitle(rule.skill) }),
      h('span', { text: rule.origin + rule.path }),
      h('span', { text: hookEvents[rule.event] }),
      h('div', { class: 'actions' },
        h('span', { class: on ? 'applied' : '', text: !rule.enabled ? 'Off' : on ? 'On' : 'Paused · Check skill and model' }),
        on && h('button', { class: 'ghost', text: 'Turn off', onclick: () => update(rule, { enabled: false }) }),
        h('button', { class: 'ghost', text: on ? 'Edit' : 'Review and enable', onclick: () => edit(rule) }),
        h('button', { class: 'ghost danger', text: 'Delete', onclick: () => update(rule, null) })));
  }));
  if (turn === draw) field('list').replaceChildren(...rows);
}

async function edit(rule) {
  const errors = $('skill-hooks-error');
  errors.textContent = '';
  try {
    const tab = await currentTab();
    if (!rule && !isAttachableUrl(tab.url)) throw new Error('Open a web page to create a skill hook.');
    const expected = rule ? null : await page({ type: 'ping' }, { tabId: tab.id });
    const origin = rule?.origin ?? expected.origin;
    const skills = skillsOn().filter(hookSkillAvailable);
    const model = current();
    if (!model) throw new Error('Connect a model in Settings to run skills automatically.');
    if (!skills.length) throw new Error('Turn on a page-reading or styling skill in Skills first.');
    const bindings = await Promise.all(skills.map(hookBinding));
    if (!inView('hooks')) return;
    const dialog = field('editor');
    const form = field('form');
    const picker = field('name');
    field('title').textContent = rule ? 'Review skill hook' : 'New skill hook';
    field('origin').textContent = origin;
    field('event').value = rule?.event ?? 'page:load';
    const selectedPath = hookScope('skill-hook', origin, rule?.path ?? new URL(expected.url).pathname, !!rule);
    picker.replaceChildren(...skills.map((s) => h('option', { value: s.name, text: skillTitle(s.name) })));
    if (rule) picker.value = rule.skill;
    picker.onchange = () => {
      field('body').textContent = skills[picker.selectedIndex]?.body ?? '';
      field('error').textContent = picker.value ? '' : 'The saved skill is unavailable. Choose a replacement.';
    };
    picker.onchange();
    form.querySelector('details').open = false;
    field('info').textContent = 'Each run can send page text to ' + hostOf(model.baseUrl) + ' (' + model.modelId +
      ') and use credits. Keep this panel open to see results in Chat. Only page reading and local CSS are available.';
    form.onsubmit = async (event) => {
      event.preventDefault();
      const save = field('save');
      if (save.disabled) return;
      save.disabled = true;
      try {
        const path = selectedPath();
        const index = picker.selectedIndex;
        const fields = { origin, path, event: field('event').value, binding: bindings[index] };
        if (expected) {
          if (!matchesStyle(fields, expected.url)) throw new Error('Choose a section that includes this page.');
          await page({ type: 'ping', expected: { documentId: expected.documentId, url: expected.url } }, { tabId: tab.id });
        }
        const skill = skillsOn().find((s) => s.name === skills[index].name);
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

export function wireSkillHooks() {
  onView('hooks', renderSkillHooks);
  $('new-skill-hook').onclick = () => edit();
  $('doc-skill-hooks-open').onclick = () => showView('hooks');
  field('event').replaceChildren(...Object.entries(hookEvents).map(([value, text]) => h('option', { value, text })));
  field('cancel').onclick = () => field('editor').close();
  field('editor').onclose = () => { field('form').onsubmit = null; };
}
