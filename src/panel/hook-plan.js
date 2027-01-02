// The model proposes data. Only these triggers and actions have local handlers.
import { clip } from '../lib.js';
import { checkStyleCss, matchesStyle, stylePath } from '../style-hooks.js';
import { skillTitle } from './agentskills.js';
import { checkSchedule, isScheduled, scheduleText } from './schedule.js';

export const triggers = {
  both: 'A page opens',
  'page:load': 'A page opens or reloads',
  'page:navigate': 'The path changes without a reload',
  'skill:complete': 'A skill finishes',
  schedule: 'On a schedule',
};
// Where an event comes from. The When menu is drawn from this, so a new source is one more line here.
export const sources = { Browser: ['both', 'page:load', 'page:navigate'], Skills: ['skill:complete'], Schedule: ['schedule'] };

// Tools a hook can call by itself, with no model. One more is one more line here.
export const calls = { save_screenshot: 'Snap' };

// How a prompt is done on one site: our own tools with exact settings, and what is left for the model.
// Kept as text, because saved storage does not keep the order of an object's fields.
export function checkScript({ goal, steps, show, finish }) {
  if (typeof goal !== 'string' || !goal.trim() || goal.length > 600) throw new Error('Say the goal in one to three sentences.');
  if (!Array.isArray(steps) || !steps.length || steps.length > 20) throw new Error('Use 1 to 20 steps.');
  for (const [i, step] of steps.entries()) {
    if (!/^[a-z_]+$/.test(step?.tool ?? '') || (step.args !== undefined && (!step.args || typeof step.args !== 'object' || Array.isArray(step.args)))) throw new Error('Step ' + (i + 1) + ' needs a tool and its args.');
    const gone = [step.args?.target, step.args?.rows].find((at) => /^(f\d+:)?e\d+$/.test(at ?? ''));
    if (gone) throw new Error('Step ' + (i + 1) + ' uses the reference ' + gone + ', which is gone on the next visit. Use a CSS selector.');
  }
  if (show !== undefined && !/^t\d+$/.test(show?.table ?? '')) throw new Error('show needs a table such as t1.');
  if (finish !== undefined && typeof finish !== 'string') throw new Error('Write finish as a sentence.');
  const script = JSON.stringify({ goal: goal.trim(), steps: steps.map(({ tool, args = {} }) => ({ tool, args })), ...(show && { show }), ...(finish?.trim() && { finish: finish.trim() }) });
  if (script.length > 8000) throw new Error('Use a shorter script.');
  return script;
}

// A hook can carry its own instructions in place of a skill's. They run the same way, with the same tools.
export const hookName = (text) => String(text ?? '').replace(/[\[\]\s]+/g, ' ').trim().slice(0, 60).trim();
export const ownSkill = ({ name, instructions }) => ({ name, body: instructions, servers: [] });

function siteScope({ origin, path }, pageUrl) {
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
  return scope;
}

// A schedule has no page of its own, so it names the one to open.
export function pageAddress(address) {
  let url;
  try { url = new URL(address); } catch { /* Report the same guidance for malformed and unsupported addresses. */ }
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('Enter the address of a web page, starting with https://.');
  if (!url.hash) url.hash = ''; // drops a bare #. The rest can be the route of an app, such as #/orders.
  return url;
}
// Whether an address is the saved page. One saved without a # part ignores jumps within the page.
export const onPage = (page, url) => (page.includes('#') ? url : url.split('#')[0]) === page;
function pageScope({ action, page, every, at, days }, pageUrl) {
  if (action !== 'run') throw new Error('A scheduled hook runs by itself.');
  const url = pageAddress(page || pageUrl);
  return { origin: url.origin, path: '/', page: url.href, ...checkSchedule({ every, at, days }) };
}

// A named skill can learn steps on a visit. Keep scheduled reports, deliveries
// and skill chains on their existing paths: they have other completion conditions.
export const visitSkill = rule => rule.action === 'run' && rule.skills?.length === 1 &&
  ['both', 'page:load', 'page:navigate'].includes(rule.event) && !rule.destination && !rule.tool;

export function compilePlan({ origin, path, event, destination, source, action, skills, tool, css, name, instructions, script, page, every, at, days }, pageUrl, catalog) {
  const scope = isScheduled({ event }) ? pageScope({ action, page, every, at, days }, pageUrl) : siteScope({ origin, path }, pageUrl);
  if (typeof event !== 'string' || !Object.hasOwn(triggers, event)) throw new Error('Use a page load, path change, completed skill or schedule.');
  const available = name => catalog.find(s => s.name === name);
  if (event === 'skill:complete' ? !available(source) : !!source) throw new Error('Choose an enabled skill as the trigger.');
  if (action === 'style') {
    if (event !== 'both' || skills?.length || script !== undefined) throw new Error('Styles apply on both loads and path changes.');
    checkStyleCss(css);
    return { ...scope, event, action, css };
  }
  if (script !== undefined) {
    const prompt = instructions && !skills?.length && !tool && action === 'run';
    if ((!prompt && !visitSkill({ action, skills, event, destination, tool })) || checkScript(JSON.parse(script)) !== script)
      throw new Error('Only a tested prompt or page skill can have a script.');
  }
  if (tool) {
    if (!Object.hasOwn(calls, tool) || action !== 'run' || css || instructions || skills?.length) throw new Error('Call one tool by itself, such as Snap.');
    return { ...scope, event, source: source || '', action, skills: [], tool };
  }
  if (instructions !== undefined && instructions !== '') {
    if (action !== 'run' || css || (name && skills?.length)) throw new Error('Use a prompt, or a skill with added instructions.');
    if (typeof instructions !== 'string' || !instructions.trim() || instructions.length > 4000) throw new Error('Use up to 4,000 characters of instructions.');
  }
  if (instructions && !skills?.length) {
    if (!name || hookName(name) !== name) throw new Error('Give the instructions a short name.');
    return { ...scope, event, source: source || '', action, skills: [], name, instructions, ...(script ? { script } : {}) };
  }
  if (!['suggest', 'run'].includes(action) || css || !Array.isArray(skills) || !skills.length ||
      skills.some(name => !available(name)) || new Set(skills).size !== skills.length) {
    throw new Error('Choose one or more different enabled skills.');
  }
  if (action === 'run' && (skills.length !== 1 || !available(skills[0]).automatic || skills[0] === source)) {
    throw new Error('Choose one different page-reading or styling skill to run automatically.');
  }
  return { ...scope, event, source: source || '', action, skills: [...skills], ...(instructions ? { instructions } : {}), ...(script ? { script } : {}) };
}

export const suggests = rule => rule.version === 1 ? rule.event === 'suggest' : rule.action === 'suggest';
export const namesOf = rule => rule.version === 1 ? [rule.skill] : rule.skills;
// Its own prompt, rather than a skill the person may have added a line to.
export const isOwn = rule => !!rule.instructions && !rule.skills?.length;
// A script that leaves nothing to judge runs without a model, until one of its steps breaks.
export const needsModel = rule => !rule.localStyle && !rule.tool && !(rule.script && !rule.destination && !JSON.parse(rule.script).finish);
export const titleOf = rule => rule.tool ? calls[rule.tool] : isOwn(rule) ? rule.name : namesOf(rule).map(skillTitle).join(' and ');

// The same rule in the list, where the site is already shown.
export function describeRule(rule) {
  const run = !suggests(rule);
  const when = isScheduled(rule) ? scheduleText(rule) + ' · ' + clip(new URL(rule.page).pathname + new URL(rule.page).hash, 60) : rule.source ? 'After ' + skillTitle(rule.source) + ' finishes' :
    'When ' + triggers[rule.event === 'suggest' ? 'both' : rule.event].replace(/^./, c => c.toLowerCase());
  return { title: (isOwn(rule) || rule.tool ? '' : run ? 'Run ' : 'Show a button for ') + titleOf(rule),
    detail: when + (rule.localStyle ? ' · Runs locally with the panel closed' : rule.tool ? ' · Saves to Downloads' : !needsModel(rule) ? ' · Runs its script' : run ? ' · Uses your model' : ' · Runs when you press it') };
}

// A skill finishes at the end of its turn. A mention, blocked load, failed
// tool, truncated answer or cancellation is never a successful completion.
export function completedTurn(trace) {
  return trace?.outcome === 'ok' && trace.steps.at(-1)?.stop === 'stop' &&
    !trace.steps.some(step => step.ok === false || step.error);
}
