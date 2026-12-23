// Saving this form enables a future model call. Keep the approved skill and
// model fixed while the editor is open, even if another tab changes either.
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h } from './dom.js';
import { changeSkillHook, hookBinding, hookEvents, hookSkillAvailable, isAttachableUrl, matchesHookTrigger, planBinding, validSkillHook } from './grants.js';
import { describeRule, namesOf, suggests } from './hook-plan.js';
import { reviewSaved, sayHookSaved } from './hook-form.js';
import { hookRow, placeRows } from './hook-row.js';
import { hookScope } from './hook-scope.js';
import { current, state } from './state.js';
import { read } from './store.js';
import { hostOf } from './urls.js';
import { currentTab, page } from './tab.js';
import { inView, onView, showView } from './views.js';
import { matchesStyle } from '../style-hooks.js';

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
  for (const id of ['new-skill-hook', 'new-run-hook', 'new-style']) $(id).disabled = !open;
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

// A follow-up is stored as one trigger with a source skill. The menu keeps the two kinds apart.
const AFTER = 'after:';
const eventOf = (rule) => rule.source ? AFTER + (suggests(rule) ? 'suggest' : 'run') : suggests(rule) ? 'suggest' : rule.event;

async function editSkillHook(rule, start = 'suggest') {
  const errors = $('skill-hooks-error');
  errors.textContent = $('hook-saved').textContent = '';
  try {
    const tab = await currentTab();
    if (!rule && !isAttachableUrl(tab.url)) throw new Error('Open a web page to add a hook for it.');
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
    const source = field('source');
    const offers = () => trigger.value === 'suggest' || trigger.value === AFTER + 'suggest';
    field('title').textContent = rule ? 'Edit hook' : 'New hook';
    field('origin').textContent = origin;
    trigger.value = rule ? eventOf(rule) : start;
    source.replaceChildren(...all.map((s) => h('option', { value: s.name, text: skillTitle(s.name) })));
    if (rule?.source) source.value = rule.source;
    const selectedPath = hookScope('skill-hook', origin, rule?.path ?? new URL(expected.url).pathname, !!rule);
    let skills;
    picker.onchange = () => {
      field('body').textContent = skills[picker.selectedIndex]?.body ?? '';
      field('error').textContent = picker.value ? '' : !model && !offers() ?
        'Connect a model in Settings to run a skill automatically.' : 'Choose an available skill.';
      field('save').disabled = !picker.value;
    };
    trigger.onchange = () => {
      const suggest = offers();
      field('source-row').hidden = !trigger.value.startsWith(AFTER);
      const chosen = picker.value;
      skills = suggest ? all : model ? all.filter(hookSkillAvailable) : [];
      picker.replaceChildren(...skills.map((s) => h('option', { value: s.name, text: skillTitle(s.name) })));
      if (chosen) picker.value = chosen;
      else picker.value = (skills.find(hookSkillAvailable) ?? skills[0])?.name; // one that works without connecting anything
      field('info').textContent = suggest ? 'The skill appears as a button above the message box. It only runs when you send it.' :
        model ? 'Each run can send page text to ' + hostOf(model.baseUrl) + ' (' + model.modelId +
        ') and use credits. Keep this panel open to see results in Chat. Only page reading and local CSS are available.' : '';
      picker.onchange();
    };
    picker.replaceChildren();
    trigger.onchange();
    if (rule) picker.value = namesOf(rule)[0];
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
        const kind = offers() ? 'suggest' : 'run';
        const binding = bindings.get(name)[kind];
        const after = trigger.value.startsWith(AFTER);
        let fields = { origin, path, event: trigger.value, binding };
        if (expected) {
          if (!matchesStyle(fields, expected.url)) throw new Error('Choose a section that includes this page.');
          await page({ type: 'ping', expected: { documentId: expected.documentId, url: expected.url } }, { tabId: tab.id });
        }
        const skill = skillsOn().find((s) => s.name === name);
        if (after) {
          // Both skills must still be the ones shown when this editor opened.
          const now = skillsOn();
          const same = async (which, use, event) => bindings.get(which)?.[use] === await hookBinding(now.find((s) => s.name === which), event);
          if (!await same(name, kind, offers() ? 'suggest' : 'page:load') || !await same(source.value, 'suggest', 'suggest')) {
            throw new Error('The skill or model changed. Open the hook again.');
          }
          fields = { version: 2, origin, path, event: 'skill:complete', source: source.value, action: kind, skills: [name] };
          fields.binding = await planBinding(fields, now);
        }
        await changeSkillHook(rule, fields, skill);
        dialog.close();
        sayHookSaved(fields.source ? 'after' : kind);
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
  $('new-skill-hook').onclick = () => editSkillHook();
  $('new-run-hook').onclick = () => editSkillHook(null, 'both');
  $('doc-skill-hooks-open').onclick = () => showView('hooks');
  const { suggest, ...runs } = hookEvents;
  const group = (label, events) => h('optgroup', { label }, Object.entries(events).map(([value, text]) => h('option', { value, text })));
  field('event').replaceChildren(
    group('Show a button in Chat', { suggest, [AFTER + 'suggest']: 'After another skill finishes' }),
    group('Run the skill for me', { ...runs, [AFTER + 'run']: 'After another skill finishes' }));
  $('hooks-view').addEventListener('viewleave', () => { $('hook-saved').textContent = ''; });
  field('cancel').onclick = () => field('editor').close();
  field('editor').onclose = () => { field('form').onsubmit = null; };
}
