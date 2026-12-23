// Keep the request editable until review. Show only the validated rule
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

// Say what happens next, since a hook does nothing at the moment it is saved.
export function sayHookSaved(kind) {
  field('saved').textContent = 'Saved. ' + {
    suggest: 'The button appears above the message box in Chat.',
    run: 'It runs the next time you open a page there, with this panel open. The answer appears in Chat.',
    after: 'It happens the next time that skill finishes.',
    style: 'It applies now and on every visit.',
  }[kind];
}

function edit(text, rule = null) {
  previous = rule;
  draft = null;
  field('preview').replaceChildren();
  field('text').value = text;
  field('fields').hidden = false;
  field('preview').hidden = field('back').hidden = true;
  field('cancel').hidden = !rule;
  field('problem').textContent = '';
  field('submit').textContent = 'Review hook';
  field('cost').textContent = 'Your model reads this once to set it up. You check it before it is saved.';
}

const inWords = plan => {
  const { when, action } = describePlan(plan);
  return (plan.instructions ?? action) + (plan.instructions ? '\nWhen ' : ' when ') + when[0].toLowerCase() + when.slice(1);
};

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
    edit(inWords(plan), rule);
  }
  draft = { ...proposal, binding };
  const row = (label, text) => h('div', {}, h('strong', { text: label }), h('p', { text }));
  const details = plan.action === 'style' || plan.instructions ? h('pre', { text: plan.css ?? plan.instructions }) :
    h('details', {}, h('summary', { text: 'Skill instructions' }),
      plan.skills.map(name => h('pre', { text: skills.find(s => s.name === name).body })));
  field('preview').replaceChildren(row('When', when), row('Do', action), details);
  field('fields').hidden = true;
  field('preview').hidden = field('back').hidden = field('cancel').hidden = false;
  field('problem').textContent = '';
  field('cost').textContent = plan.action === 'run'
    ? 'Each run can send page text to ' + hostOf(model.baseUrl) + ' (' + model.modelId + ') and use credits. Keep the panel open. Only page reads and local CSS are available.'
    : plan.action === 'style' ? 'Applies immediately and on future visits, even with the panel closed. No model calls.'
    : 'Showing a button is free. The skill runs when you send it in Chat.';
  field('submit').textContent = plan.action === 'style' ? 'Save and apply' : 'Save hook';
  field('rule').scrollIntoView({ block: 'start' });
  field('back').focus({ preventScroll: true });
}

export async function reviewSaved(rule) {
  if (controller) return;
  edit(inWords(rule), rule);
  try {
    const { origin, path, event, action, skills, source } = rule;
    await reviewPlan({ plan: { origin, path, event, action, skills, source } }, rule, true); // several skills, so never instructions
  } catch (error) {
    field('problem').textContent = error.message;
    field('text').focus();
  }
}

export function wireHookForm(setBusy) {
  edit('');
  field('back').onclick = () => {
    edit(field('text').value, previous);
    field('text').focus();
  };
  field('cancel').onclick = () => {
    if (controller) return controller.abort();
    edit('');
  };
  $('hooks-view').addEventListener('viewleave', () => controller?.abort());
  field('rule').onsubmit = async event => {
    event.preventDefault();
    if (state.busy || controller) return;
    field('problem').textContent = field('saved').textContent = '';
    if (!draft) {
      const text = field('text').value.trim();
      if (!text) return;
      setBusy(true, { preparingHook: true });
      controller = state.runController;
      field('fields').inert = true;
      field('submit').textContent = 'Preparing…';
      field('cancel').hidden = false;
      try {
        const proposal = await compileHook(text, controller.signal);
        if (inView('hooks')) await reviewPlan(proposal, previous, true);
      } catch (error) {
        if (!controller.signal.aborted) field('problem').textContent = error.message;
      } finally {
        if (!draft) {
          field('submit').textContent = 'Review hook';
          field('cancel').hidden = !previous;
        }
        field('fields').inert = false;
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
      edit('');
      sayHookSaved(plan.source ? 'after' : plan.action);
      if (plan.action === 'suggest' && plan.event !== 'skill:complete' && expected && matchesStyle(plan, expected.url) && plan.event !== 'page:navigate') showView('chat');
    } catch (error) {
      field('problem').textContent = error.message;
    } finally {
      field('rule').inert = false;
    }
  };
}
