// The model proposes data. Only these triggers and actions have local handlers.
import { checkStyleCss, matchesStyle, stylePath } from '../style-hooks.js';
import { skillTitle } from './agentskills.js';

const triggers = {
  'page:load': 'A page opens',
  'page:navigate': 'The page changes without reloading',
  both: 'A page opens or changes',
  'skill:complete': 'A skill finishes',
};

// A hook can carry its own instructions in place of a skill's. They run the same way, with the same tools.
export const hookName = (text) => String(text ?? '').replace(/[\[\]\s]+/g, ' ').trim().slice(0, 60).trim();
export const ownSkill = ({ name, instructions }) => ({ name, body: instructions, servers: [] });

export function compilePlan({ origin, path, event, source, action, skills, css, name, instructions }, pageUrl, catalog) {
  if (!origin && !pageUrl) throw new Error('Name the site or open a web page first.');
  if (typeof path !== 'string') throw new Error('Choose a site or a section such as /news.');
  const site = origin || new URL(pageUrl).origin;
  // Keep the current article path local. The model can request it by reference.
  if (path === '.') {
    if (!pageUrl || site !== new URL(pageUrl).origin) throw new Error('Choose a path on the requested site.');
    path = new URL(pageUrl).pathname;
  }
  const scope = { origin: site, path: stylePath(site, path) };
  if (!origin && !matchesStyle(scope, pageUrl)) throw new Error('Choose a section that includes this page, or specify the site.');
  if (typeof event !== 'string' || !Object.hasOwn(triggers, event)) throw new Error('Use a page load, path change or completed skill.');
  const available = name => catalog.find(s => s.name === name);
  if (event === 'skill:complete' ? !available(source) : !!source) throw new Error('Choose an enabled skill as the trigger.');
  if (action === 'style') {
    if (event !== 'both' || skills?.length) throw new Error('Styles apply on both loads and path changes.');
    checkStyleCss(css);
    return { ...scope, event, action, css };
  }
  if (instructions) {
    if (action !== 'run' || css || skills?.length) throw new Error('Use either instructions or a skill.');
    if (typeof instructions !== 'string' || !instructions.trim() || instructions.length > 4000) throw new Error('Use up to 4,000 characters of instructions.');
    if (!name || hookName(name) !== name) throw new Error('Give the instructions a short name.');
    return { ...scope, event, source: source || '', action, skills: [], name, instructions };
  }
  if (!['suggest', 'run'].includes(action) || css || !Array.isArray(skills) || !skills.length ||
      skills.some(name => !available(name)) || new Set(skills).size !== skills.length) {
    throw new Error('Choose one or more different enabled skills.');
  }
  if (action === 'run' && (skills.length !== 1 || !available(skills[0]).automatic || skills[0] === source)) {
    throw new Error('Choose one different page-reading or styling skill to run automatically.');
  }
  return { ...scope, event, source: source || '', action, skills: [...skills] };
}

export const suggests = rule => rule.version === 1 ? rule.event === 'suggest' : rule.action === 'suggest';
export const namesOf = rule => rule.version === 1 ? [rule.skill] : rule.skills;
export const titleOf = rule => rule.instructions ? rule.name : namesOf(rule).map(skillTitle).join(' and ');

export function describePlan(plan) {
  const where = plan.origin + (plan.path === '/' ? '' : plan.path + ' and subpages');
  const trigger = plan.source ? skillTitle(plan.source) + ' finishes' : triggers[plan.event];
  const action = plan.action === 'style' ? 'Change how the page looks' : plan.instructions ? plan.name :
    (plan.action === 'run' ? 'Run ' : 'Show a button for ') + plan.skills.map(skillTitle).join(' and ');
  return { when: trigger + ' on ' + where, action };
}

// The same rule in the list, where the site is already shown.
export function describeRule(rule) {
  const run = !suggests(rule);
  const when = rule.source ? 'After ' + skillTitle(rule.source) + ' finishes' : !run ? 'Ready in Chat' :
    { 'page:load': 'When a page opens', 'page:navigate': 'When the page changes without reloading' }[rule.event] ?? 'When a page opens or changes';
  return { title: (rule.instructions ? '' : run ? 'Run ' : 'Show a button for ') + titleOf(rule),
    detail: when + (run ? ' · Uses your model' : '') };
}

// A skill finishes at the end of its turn. A mention, blocked load, failed
// tool, truncated answer or cancellation is never a successful completion.
export function completedTurn(trace) {
  return trace?.outcome === 'ok' && trace.steps.at(-1)?.stop === 'stop' &&
    !trace.steps.some(step => step.ok === false || step.error);
}
