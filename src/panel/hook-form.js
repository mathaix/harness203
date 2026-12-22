// Keep the two prompts editable until review. Show only the validated rule
// at save time, so the user sees precisely what the browser will match.
import { matchesStyle } from '../style-hooks.js';
import { skillsOn } from './agentskills-ui.js';
import { $, h } from './dom.js';
import { changeSkillHook, changeStyle, planBinding } from './grants.js';
import { compileHook } from './hook-chat.js';
import { describePlan } from './hook-plan.js';
import { current, state } from './state.js';
import { currentTab, page } from './tab.js';
import { hostOf } from './urls.js';
import { inView, showView } from './views.js';

let previous, draft, controller;
const field = name => $('hook-' + name);

function edit(when, action, rule = null) {
  previous = rule;
  draft = null;
  field('preview').replaceChildren();
  field('when').value = when;
  field('do').value = action;
  field('fields').hidden = false;
  field('examples').hidden = !!rule;
  field('preview').hidden = field('back').hidden = true;
  field('cancel').hidden = !rule;
  field('problem').textContent = '';
  field('submit').textContent = 'Review hook';
  field('cost').textContent = 'Your model prepares the rule once. Chrome checks it locally.';
}

export async function reviewPlan(proposal, rule = null, fromForm = false) {
  const { plan } = proposal;
  const skills = skillsOn();
  const { when, action } = describePlan(plan);
  const model = current();
  const binding = plan.action === 'style' ? null : await planBinding(plan, skills);
  if (plan.action !== 'style' && !binding) throw new Error('Check the skill and connect a model before enabling automatic runs.');
  if (rule && plan.action === 'style') throw new Error('Create a separate style hook for this change.');
  if (!fromForm) {
    showView('hooks');
    edit(when, action, rule);
  }
  draft = { ...proposal, binding };
  const row = (label, text) => h('div', {}, h('strong', { text: label }), h('p', { text }));
  const details = plan.action === 'style' ? h('pre', { text: plan.css }) :
    h('details', {}, h('summary', { text: 'Skill instructions' }),
      plan.skills.map(name => h('pre', { text: skills.find(s => s.name === name).body })));
  field('preview').replaceChildren(row('When', when), row('Do', action), details);
  field('fields').hidden = field('examples').hidden = true;
  field('preview').hidden = field('back').hidden = field('cancel').hidden = false;
  field('problem').textContent = '';
  field('cost').textContent = plan.action === 'run'
    ? 'Each run can send page text to ' + hostOf(model.baseUrl) + ' (' + model.modelId + ') and use credits. Keep the panel open. Only page reads and local CSS are available.'
    : plan.action === 'style' ? 'Applies immediately and on future visits, even with the panel closed. No model calls.'
    : 'Showing shortcuts uses no model credits. Send a skill in Chat to run it.';
  field('submit').textContent = plan.action === 'run' ? 'Enable automatic run' : plan.action === 'style' ? 'Save and apply' : 'Save hook';
  field('rule').scrollIntoView({ block: 'start' });
  field('back').focus({ preventScroll: true });
}

export async function reviewSaved(rule) {
  if (controller) return;
  const { when, action } = describePlan(rule);
  edit(when, action, rule);
  try {
    const { origin, path, event, action, skills, source } = rule;
    await reviewPlan({ plan: { origin, path, event, action, skills, source } }, rule, true);
  } catch (error) {
    field('problem').textContent = error.message;
    field('when').focus();
  }
}

export function wireHookForm(setBusy) {
  edit('', '');
  field('example').onclick = () => edit('A New York Times page loads', 'Suggest Summarize page and Translate');
  field('after').onclick = () => edit('Summarize page finishes on this site', 'Suggest Translate');
  field('back').onclick = () => {
    edit(field('when').value, field('do').value, previous);
    field('when').focus();
  };
  field('cancel').onclick = () => {
    if (controller) return controller.abort();
    edit('', '');
  };
  $('hooks-view').addEventListener('viewleave', () => controller?.abort());
  field('rule').onsubmit = async event => {
    event.preventDefault();
    if (state.busy || controller) return;
    field('problem').textContent = '';
    if (!draft) {
      const when = field('when').value.trim();
      const action = field('do').value.trim();
      if (!when || !action) return;
      setBusy(true);
      controller = state.runController;
      field('fields').inert = field('examples').inert = field('submit').disabled = true;
      field('submit').textContent = 'Preparing…';
      field('cancel').hidden = false;
      try {
        const proposal = await compileHook('When: ' + when + '\nDo: ' + action, controller.signal);
        if (inView('hooks')) await reviewPlan(proposal, previous, true);
      } catch (error) {
        if (!controller.signal.aborted) field('problem').textContent = error.message;
      } finally {
        if (!draft) {
          field('submit').textContent = 'Review hook';
          field('cancel').hidden = !previous;
        }
        field('fields').inert = field('examples').inert = field('submit').disabled = false;
        controller = null;
        setBusy(false);
      }
      return;
    }
    const { plan, binding, expected, tabId } = draft;
    const original = previous;
    field('rule').inert = true;
    try {
      if (expected) {
        if ((await currentTab()).id !== tabId) throw new Error('Return to the tab where you started the draft.');
        await page({ type: 'ping', expected }, { tabId });
      }
      if (plan.action === 'style') {
        await changeStyle(null, { origin: plan.origin, path: plan.path, name: 'Style for ' + hostOf(plan.origin), css: plan.css });
      } else {
        await changeSkillHook(original, { ...plan, version: 2, binding });
      }
      edit('', '');
      if (plan.action === 'suggest' && plan.event !== 'skill:complete' && expected && matchesStyle(plan, expected.url) && plan.event !== 'page:navigate') showView('chat');
    } catch (error) {
      field('problem').textContent = error.message;
    } finally {
      field('rule').inert = false;
    }
  };
}
