// Saving this form enables a future model call. Keep the approved skill and
// model fixed while the editor is open, even if another tab changes either.
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h } from './dom.js';
import { changeSkillHook, hookBinding, hookEvents, hookSkillAvailable, isAttachableUrl, matchesHookTrigger, planBinding, validSkillHook } from './grants.js';
import { describeRule, namesOf, ownSkill, suggests } from './hook-plan.js';
import { reviewSaved, sayHookSaved } from './hook-form.js';
import { hookRow, placeRows } from './hook-row.js';
import { addStyle } from './styles-ui.js';
import { current, state } from './state.js';
import { read } from './store.js';
import { hostOf } from './urls.js';
import { currentTab, page } from './tab.js';
import { inView, onView, showView } from './views.js';

const field = (name) => $('skill-hook-' + name);
let draw = 0;

async function update(rule, fields, skill) {
  $('skill-hooks-error').textContent = $('hook-saved').textContent = '';
  try {
    await changeSkillHook(rule, fields, skill);
  } catch (error) {
    $('skill-hooks-error').textContent = error.message;
    renderSkillHooks();
  }
}

// Turning a hook back on needs a new look only when its skill or model changed since.
async function turnOn(rule, ready, edit) {
  if (!ready) {
    renderSkillHooks(); // the switch stays as it was until the review is saved
    return edit();
  }
  const { enabled, ...fields } = rule;
  return update(rule, fields, skillsOn().find((s) => s.name === rule.skill));
}

export async function renderSkillHooks() {
  const turn = ++draw;
  const list = await read('skillHooks', []);
  const skills = skillsOn();
  const rules = (Array.isArray(list) ? list : []).filter((r) => r?.id);
  const ready = await Promise.all(rules.map((rule) => validSkillHook(rule, skills)));
  if (turn !== draw) return;
  const open = isAttachableUrl(state.tab?.url);
  $('hooks-site').textContent = open ? 'On ' + hostOf(state.tab.url) : 'On this site';
  $('hooks-here').querySelector('.none').textContent = open ? 'Nothing set up here yet.' : 'Open a web page to set up hooks for it.';
  for (const id of ['new-page-hook', 'new-change-hook', 'new-after-hook']) $(id).disabled = !open;
  placeRows(rules, rules.map((rule, i) => {
    const on = ready[i] && rule.enabled;
    // The editor holds one skill. A rule that offers several is reviewed as written.
    const edit = () => namesOf(rule)?.length > 1 ? reviewSaved(rule) : editSkillHook(rule);
    return hookRow(rule, { ...describeRule(rule), on: rule.enabled, good: on,
      status: !rule.enabled ? 'Off' : on ? 'On' : suggests(rule) ? 'Paused · Check skill' : 'Paused · Check skill and model',
      toggle: () => rule.enabled ? update(rule, { enabled: false }) : turnOn(rule, ready[i], edit),
      edit, remove: () => update(rule, null) });
  }), field('list'), field('others'));
}

const STYLE = 'tool:style'; // no skill name has a colon

async function editSkillHook(rule, start = 'both') {
  const errors = $('skill-hooks-error');
  errors.textContent = $('hook-saved').textContent = '';
  try {
    const tab = await currentTab();
    if (!rule && !isAttachableUrl(tab.url)) throw new Error('Open a web page to add a hook for it.');
    const expected = rule ? null : await page({ type: 'ping' }, { tabId: tab.id });
    const origin = rule?.origin ?? expected.origin;
    const all = skillsOn();
    const model = current();
    // Stands for "this model", for instructions that are not written yet.
    const own = ownSkill({ name: 'Instructions', instructions: 'Instructions' });
    const bindings = new Map(await Promise.all([own, ...all].map(async (skill) => [skill === own ? own : skill.name, {
      suggest: await hookBinding(skill, 'suggest'), run: await hookBinding(skill, 'page:load'),
    }])));
    if (!inView('hooks')) return;
    const dialog = field('editor');
    const form = field('form');
    const picker = field('do');
    const trigger = field('event');
    const source = field('source');
    const words = field('own');
    field('title').textContent = rule ? 'Edit hook' : 'New hook';
    // A section can only come from a description, and stays as it was approved.
    const path = rule?.path ?? '/';
    const kind = rule?.instructions ? 'own' : rule && suggests(rule) ? 'suggest' : 'run';
    field('origin').textContent = origin + (path === '/' ? '' : path + ' and its subpages');
    // Older shortcuts have no event of their own. They show on every page.
    trigger.value = rule ? (rule.event === 'suggest' ? 'both' : rule.event) : start;
    words.value = rule?.instructions ?? '';
    source.replaceChildren(...all.map((s) => h('option', { value: s.name, text: skillTitle(s.name) })));
    source.value = rule?.source || (all.find(hookSkillAvailable) ?? all[0])?.name;
    field('own-row').hidden = kind !== 'own';
    field('pick').hidden = kind === 'own';
    let skills;
    const check = () => {
      const style = picker.value === STYLE;
      const skill = skills.find((s) => s.name === picker.value);
      field('body').textContent = skill?.body ?? '';
      form.querySelector('details').hidden = !skill;
      const problem = kind !== 'suggest' && !style && !model ? 'Connect a model in Settings to do this automatically.' :
        kind !== 'own' && !picker.value ? 'Choose an available skill.' : '';
      field('error').textContent = problem;
      field('save').disabled = !!problem || (kind === 'own' && !words.value.trim());
      field('save').textContent = style ? 'Continue' : 'Save hook';
      field('info').textContent = kind === 'suggest' ? 'The skill appears as a button above the message box. It only runs when you send it.' :
        style ? 'Next, choose the look. It uses no model and works with this panel closed.' :
        model ? 'Each run can send page text to ' + hostOf(model.baseUrl) + ' (' + model.modelId +
        ') and use credits. Keep this panel open to see results in Chat. Only page reading and local CSS are available.' : '';
    };
    const redraw = () => {
      const chosen = picker.value;
      field('source-row').hidden = trigger.value !== 'skill:complete';
      skills = kind === 'suggest' ? all : model ? all.filter(hookSkillAvailable) : [];
      if (trigger.value === 'skill:complete') skills = skills.filter((s) => s.name !== source.value);
      const group = (label, items) => h('optgroup', { label }, items);
      picker.replaceChildren(group('Skills', skills.map((s) => h('option', { value: s.name, text: skillTitle(s.name) }))));
      // A look is kept by Chrome itself, for every way of reaching a page.
      if (!rule && trigger.value === 'both') picker.append(group('Tools', [h('option', { value: STYLE, text: 'Change how the page looks' })]));
      if (chosen) picker.value = chosen;
      else picker.value = (skills.find(hookSkillAvailable) ?? skills[0])?.name ?? STYLE; // one that works without connecting anything
      check();
    };
    trigger.onchange = source.onchange = redraw;
    picker.onchange = words.oninput = check;
    picker.replaceChildren();
    redraw();
    if (kind !== 'own' && rule) picker.value = namesOf(rule)[0];
    check();
    form.querySelector('details').open = false;
    form.onsubmit = async (event) => {
      event.preventDefault();
      const save = field('save');
      if (save.disabled) return;
      save.disabled = true;
      try {
        const fields = { version: 2, origin, path, event: trigger.value, source: trigger.value === 'skill:complete' ? source.value : '' };
        if (expected) await page({ type: 'ping', expected: { documentId: expected.documentId, url: expected.url } }, { tabId: tab.id });
        if (picker.value === STYLE && kind !== 'own') {
          dialog.close();
          return addStyle();
        }
        const use = kind === 'suggest' ? 'suggest' : 'run';
        Object.assign(fields, { action: use, skills: kind === 'own' ? [] : [picker.value] });
        if (kind === 'own') {
          fields.instructions = words.value.trim();
          fields.name = rule.name;
        }
        // Everything taking part must still be what was shown when this editor opened.
        const now = skillsOn();
        const same = async (key, as) => bindings.get(key)?.[as] === await hookBinding(key === own ? own : now.find((s) => s.name === key), as === 'run' ? 'page:load' : as);
        if (!await same(kind === 'own' ? own : picker.value, use) || (fields.source && !await same(fields.source, 'suggest'))) {
          throw new Error('The skill or model changed. Open the hook again.');
        }
        fields.binding = await planBinding(fields, now);
        await changeSkillHook(rule, fields);
        dialog.close();
        sayHookSaved(fields.source ? 'after' : use);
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
    field('editor').close();
    showView('skills');
    $('agentskill-add').click();
  };
  $('new-page-hook').onclick = () => editSkillHook();
  $('new-change-hook').onclick = () => editSkillHook(null, 'page:navigate');
  $('new-after-hook').onclick = () => editSkillHook(null, 'skill:complete');
  $('doc-skill-hooks-open').onclick = () => showView('hooks');
  const { suggest, ...pages } = hookEvents;
  field('event').replaceChildren(...Object.entries({ ...pages, 'skill:complete': 'A skill finishes' }).map(([value, text]) => h('option', { value, text })));
  $('hooks-view').addEventListener('viewleave', () => { $('hook-saved').textContent = ''; });
  field('cancel').onclick = () => field('editor').close();
  field('editor').onclose = () => { field('form').onsubmit = null; };
}
