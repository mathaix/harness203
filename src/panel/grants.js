// What the user has allowed, decided in one place: every rule for going ahead without a
// question is in `free` below, and every lasting yes is written here. A grant covers exactly
// the thing it was given for: a skill by a fingerprint of its words, files and servers, a tool server by a
// fingerprint of the tools it offers. Change either, or put something else under the same
// name, and the grant no longer applies, whichever screen made the change.
import sendTool from '../../tools/send-data/tool.json' with { type: 'json' };
import { checkDestination } from './destinations.js';
import { CREATORS, creatorServer, creatorProviders } from './creator-servers.js';
import { current, saveSettings, state } from './state.js';
import { changedLists, read, store } from './store.js';
import { compilePlan, isOwn, ownSkill, sources, suggests, triggers } from './hook-plan.js';
import { localStyle } from './skill-style.js';
import { isScheduled } from './schedule.js';
import { hostOf, siteOf } from './urls.js';
import { tameTabTitle } from './tame.js';
import { checkStyleCss, matchesStyle, stylePath } from '../style-hooks.js';

// Chrome owns this grant. Request it synchronously on the user’s Mac provider setup click.
export function requestCompanionAccess() {
  return chrome.permissions.request({ permissions: ['nativeMessaging'] });
}

export const sha = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const skillPrint = (s) => {
  const fields = [s.name, s.description, s.body, s.servers ?? [], s.optional ?? []];
  // Preserve existing approvals for unchanged, single-file skills.
  if (s.header || s.files) fields.push(s.header, s.files);
  if (s.panel) fields.push(s.panel);
  if (s.controls) fields.push(s.controls);
  if (s.separateServerApproval) fields.push(['separate', s.id]);
  return sha(JSON.stringify(fields));
};

// Only an enabled built-in approved and loaded in this turn can supply
// a scene tool or a live controller. Match its packaged content as well.
async function loadedBuiltin(matches) {
  for (const skill of state.builtinSkills) {
    if (matches(skill) && !state.agentSkillsOff.includes(skill.name) &&
        state.loadedSkills.get(skill.name) === await skillPrint(skill)) return skill;
  }
}

export const activeBuiltin = name => loadedBuiltin(skill => skill.name === name);
export const activeViewControls = async () => (await loadedBuiltin(skill => skill.controls))?.controls;

// A resource is part of a built-in skill already approved for this turn.
// Match an exact packaged name and verify its bytes before returning it.
export async function skillResourceHash(skill, path) {
  const print = await skillPrint(skill);
  if (!skill.builtin || path === 'assets/panel.json' || path === 'assets/controls.json' || typeof path !== 'string' || !/^(references|assets)\//.test(path) ||
      !Object.hasOwn(skill.files ?? {}, path) || state.agentSkillsOff.includes(skill.name) ||
      state.loadedSkills.get(skill.name) !== print) {
    throw new Error('Load the skill first and use a listed reference or asset.');
  }
  return skill.files[path];
}

export async function verifySkillResource(skill, path, text) {
  if (await sha(text) !== await skillResourceHash(skill, path)) throw new Error('The skill file changed. Reload the extension.');
}

// The worker imports only the checks that take their inputs as arguments.
export const stylePrint = ({ id, name, version, type, events, origin, path, css, enabled }) =>
  sha(JSON.stringify([id, name, version, type, events, origin, path, css, enabled]));

export async function validStyle(hook) {
  if (hook?.type !== 'style' || hook.version !== 1 || typeof hook.enabled !== 'boolean' ||
      typeof hook.id !== 'string' || !hook.id || typeof hook.name !== 'string' || !hook.name.trim() ||
      !hook.sha256 || !Array.isArray(hook.events) ||
      hook.events.length !== 2 || hook.events[0] !== 'page:load' || hook.events[1] !== 'page:navigate') return false;
  try {
    if (stylePath(hook.origin, hook.path) !== hook.path) return false;
    checkStyleCss(hook.css);
    return hook.sha256 === await stylePrint(hook);
  } catch {
    return false;
  }
}

export async function styleAllowed(hook, url) {
  return hook?.enabled === true && matchesStyle(hook, url) && validStyle(hook);
}

// Both editors share this lock. Replacing a recurring run with saved CSS
// changes both lists in one write, or leaves both alone after a stale review.
const hookLock = 'harness203:hooks';

export function changeStyle(previous, fields, turnOff = []) {
  return navigator.locks.request(hookLock, async () => {
    const list = await read('styleHooks', []);
    const index = previous ? list.findIndex((r) => r?.id === previous.id && r?.sha256 === previous.sha256) : -1;
    if (previous && index < 0) throw new Error('This style changed in another tab. Open it again.');
    if (fields === null && previous) {
      list.splice(index, 1);
    } else {
      if (previous && !(await validStyle(list[index]))) throw new Error('This style has changed. Remove it and save it again.');
      const origin = previous?.origin ?? fields.origin;
      const { name, path, css, enabled } = { enabled: true, ...previous, ...fields };
      const rule = {
        id: previous?.id ?? crypto.randomUUID(), version: 1, type: 'style', events: ['page:load', 'page:navigate'],
        origin, path: stylePath(origin, path), name: name.trim(), css, enabled,
      };
      if (!rule.name) throw new Error('Give this style a name.');
      checkStyleCss(css);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      if (!sheet.cssRules.length) throw new Error('Enter a valid CSS rule, such as body { color: navy }');
      rule.sha256 = await stylePrint(rule);
      if (previous) list[index] = rule;
      else list.push(rule);
    }
    const patch = { styleHooks: list };
    if (turnOff.length) {
      const rules = await read('skillHooks', []);
      for (const revision of turnOff) {
        const index = rules.findIndex(r => r?.sha256 === revision);
        const rule = rules[index];
        if (!rule?.enabled || suggests(rule) || rule.origin !== fields.origin || await hookPrint(rule) !== revision) {
          throw new Error('An automatic hook changed. Cancel and open Keep on this site again.');
        }
        rules[index] = await disabledHook(rule);
      }
      patch.skillHooks = rules;
    }
    await store.set(patch);
  });
}

// A security review authorizes reading a report and displaying it. Site trust
// and automatic approvals must never turn that into permission to act.
const SECURITY_CHECK = 'security-check';
export function securityToolAllowed(name, params) {
  if (!state.securityReview && !state.pickedSkills.has(SECURITY_CHECK) && !state.loadedSkills.has(SECURITY_CHECK)) return true;
  return name === 'read_security' || name === 'make_table' ||
    (name === 'use_skill' && params?.name === SECURITY_CHECK);
}

export const hookSkillAvailable = (skill) => !!skill?.body && !skill.controls && !skill.servers?.length &&
  // Hooks have neither a Watch approval nor a search connection.
  !(skill.builtin && (skill.name === 'skill-builder' || skill.name === 'visual-explainer' || skill.name === CREATORS || skill.name === SECURITY_CHECK));

export const hookEvents = {
  suggest: 'Always',
  ...Object.fromEntries(sources.Browser.map((event) => [event, triggers[event]])),
};

// Bind the destination without storing a second copy of a provider URL or a key.
export async function hookBinding(skill, event) {
  // A shortcut grants no model access. It follows the skill across model changes.
  if (event === 'suggest') return skill?.body ? skillPrint(skill) : null;
  const profile = current();
  if (!profile || !hookSkillAvailable(skill)) return null;
  return sha(JSON.stringify([await skillPrint(skill), state.active?.providerId, profile.api, profile.baseUrl, profile.modelId]));
}

// A declared tool is a request. Only an explicit destination in a reviewed plan enables sending.
// Older hooks, including ones whose skill already named the tool, never inherit this permission.
export const requestsDelivery = (skill) => String(skill?.header?.['allowed-tools'] ?? '').split(/[,\s]+/).includes(sendTool.name);
export const deliveryLabel = sendTool.hook.needs.destination.label;
export function hookDestination(id, list = state.destinations) {
  const dest = id && list.find(d => d.id === id);
  if (!dest) return null;
  try {
    const url = checkDestination(dest);
    return url.username || url.password ? null : dest;
  } catch {
    return null;
  }
}

export const destinationPrint = d => d && sha(JSON.stringify([sendTool, d.id, d.name, d.url, d.format, d.headers]));

// Only a change to the approved destination interrupts the current run.
// deliveryTarget also checks the live grant immediately before sending.
export async function destinationChanged(id, change) {
  const lists = await changedLists('destinations', change);
  const [before, after] = await Promise.all(lists.map(list => destinationPrint(hookDestination(id, list))));
  return !after || before !== after;
}

// Bind every participating skill, including the trigger, to the reviewed plan.
// Only an automatic task binds the destination model.
export async function planBinding(plan, skills, destinations = state.destinations) {
  const active = skills.filter(s => !state.agentSkillsOff.includes(s.name));
  const catalog = active.map(s => ({ name: s.name, automatic: hookSkillAvailable(s) }));
  const normalized = compilePlan(plan, plan.origin + plan.path, catalog);
  if (isScheduled(normalized) && !isAttachableUrl(normalized.page)) throw new Error('Extensions cannot read the Chrome Web Store. Choose another page.');
  if (normalized.action === 'style' || normalized.path !== plan.path || normalized.origin !== plan.origin || normalized.page !== plan.page) return null;
  if (plan.localStyle !== undefined) {
    const skill = active.find(s => s.name === plan.skills[0]);
    if (!plan.localStyle || plan.capabilities?.length !== 0 || requestsDelivery(skill) ||
        plan.localStyle !== localStyle(plan, skill)) return null;
    // This plan can only render the reviewed sheet. There is no model fallback.
    return sha(JSON.stringify([normalized, plan.localStyle, skill && await skillPrint(skill)]));
  }
  const names = plan.source ? [plan.source, ...plan.skills] : plan.skills;
  const prints = await Promise.all(names.map(name => hookBinding(active.find(s => s.name === name),
    name !== plan.source && plan.action === 'run' ? plan.event : 'suggest')));
  if (plan.destination !== undefined) {
    const dest = hookDestination(plan.destination, destinations);
    if (!dest || plan.action !== 'run' || !requestsDelivery(active.find(s => s.name === plan.skills[0]))) return null;
    prints.push(await destinationPrint(dest));
  }
  if (isOwn(plan)) prints.push(await hookBinding(ownSkill(plan), plan.event));
  // A tool called directly uses no model, so there is no model to bind.
  return prints.every(Boolean) ? sha(JSON.stringify([normalized, prints])) : null;
}

// What a hook may use, by name and version. A hook keeps the lists it was saved with, so an update that adds a tool
// never hands it to a hook nobody agreed to give it. Never change a list: add the next version, which a hook
// gets when the person opens and saves it.
const READ = ['read_page', 'read_text', 'search_page', 'find', 'find_lists', 'page_map', 'query', 'insert_css'];
const PROFILES = {
  'read-v1': READ,
  'automation-v2': [...READ, 'edit', 'insert_html', 'extract', 'scroll', 'wait', 'click', 'hover', 'press_key', 'type', 'click_at',
    'open_page', 'go_back', 'look', 'read_table', 'add_columns', 'make_table', 'show_html', 'save_images', 'save_screenshot',
    'video'],
  'delivery-v1': [sendTool.name],
};
// Hooks saved before version 3 were agreed to when a hook could only read and restyle a page.
const hookCapabilities = (rule) => rule.version >= 3 ? rule.capabilities : ['read-v1', ...(rule.destination ? ['delivery-v1'] : [])];
// A new or edited hook gets the current lists. One that calls a single tool gets that tool and nothing else.
export const newCapabilities = (rule) => suggests(rule) || rule.tool || rule.localStyle ? [] : ['automation-v2', ...(rule.destination ? ['delivery-v1'] : [])];
export const hookMay = (rule, tool) => rule.tool ? rule.tool === tool : hookCapabilities(rule).some((name) => PROFILES[name].includes(tool));
export const readsOnly = (rule) => !!rule && !suggests(rule) && !rule.tool && !rule.localStyle && !hookMay(rule, 'click');
const knownCapabilities = (rule) => rule.version < 3 ? rule.capabilities === undefined :
  Array.isArray(rule.capabilities) && rule.capabilities.every((name) => Object.hasOwn(PROFILES, name)) &&
    rule.capabilities.includes('delivery-v1') === !!rule.destination;

const hookPrint = (r) => sha(JSON.stringify([r.id, r.type, r.version, r.origin, r.path, r.event,
  r.version >= 2 ? [r.source, r.action, r.skills, ...(r.capabilities ? [{ capabilities: r.capabilities }] : []), ...(r.instructions ? [r.name, r.instructions] : []), ...(r.script ? [{ script: r.script }] : []),
    ...(r.localStyle ? [{ localStyle: r.localStyle }] : []), ...(r.destination !== undefined ? [r.destination] : []), ...(r.tool ? [{ tool: r.tool }] : []),
    ...(isScheduled(r) ? [{ page: r.page, every: r.every, at: r.at, days: r.days }] : [])] : r.skill, r.binding, r.enabled]));

async function disabledHook(rule) {
  const off = { ...rule, enabled: false };
  off.sha256 = await hookPrint(off);
  return off;
}

export async function validSkillHook(rule, skills, destinations) {
  try {
    if (rule?.localStyle !== undefined && rule.version !== 3) return false;
    if (rule?.destination !== undefined && rule.version < 2) return false;
    if (rule?.version === 2 || rule?.version === 3) {
      return knownCapabilities(rule) && rule.type === 'skill' && typeof rule.enabled === 'boolean' && typeof rule.id === 'string' && !!rule.id &&
        !!rule.binding && rule.binding === await planBinding(rule, skills, destinations) && rule.sha256 === await hookPrint(rule);
    }
    const skill = skills.find(s => s.name === rule?.skill);
    return rule?.type === 'skill' && rule.version === 1 && typeof rule.enabled === 'boolean' &&
      typeof rule.id === 'string' && !!rule.id && Object.hasOwn(hookEvents, rule.event) &&
      stylePath(rule.origin, rule.path) === rule.path && skill?.name === rule.skill &&
      !!rule.binding && rule.binding === await hookBinding(skill, rule.event) && rule.sha256 === await hookPrint(rule);
  } catch {
    return false;
  }
}

// Re-read the saved revision and credentials at the point of delivery. A draft can only
// post its exact preview by an explicit button click, never by running the model.
export async function deliveryTarget(rule, preview = false) {
  const data = await store.get(['skillHooks', 'destinations', 'settings', 'agentSkills', 'agentSkillsOff']);
  const active = [...state.builtinSkills, ...(data.agentSkills ?? [])].filter(s => !data.agentSkillsOff?.includes(s.name));
  const dest = hookDestination(rule.destination, data.destinations ?? []);
  if (!dest || !data.settings?.termsAccepted || !rule.binding) return null;
  if (preview) return rule.binding === await planBinding(rule, active, [dest]) ? dest : null;
  if (!rule.enabled || !data.skillHooks?.some(r => r.id === rule.id && r.sha256 === rule.sha256)) return null;
  return await validSkillHook(rule, active, [dest]) ? dest : null;
}

// The panel checks the whole approval just before it hands a send to the worker. The worker has no model or skills
// loaded, so it checks what can have changed since: this hook, still on, and this destination, still the same.
export async function sendTarget({ rule, preview, print }) {
  const data = await store.get(['skillHooks', 'destinations', 'settings']);
  const dest = hookDestination(rule.destination, data.destinations ?? []);
  if (!dest || !data.settings?.termsAccepted || print !== await destinationPrint(dest)) return null;
  const saved = data.skillHooks?.find(r => r.id === rule.id && r.sha256 === rule.sha256);
  return preview || (saved?.enabled && saved.destination === rule.destination && hookMay(saved, sendTool.name)) ? dest : null;
}

// Recognises the same data for the same destination, whatever order its fields came in. The time and the page
// around it differ on each run. The destination's headers go in too, so a key there also hides what was sent.
export async function sendPrint(id, dest, body) {
  const sent = JSON.parse(body);
  const sorted = (key, value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, value[k]])) : value;
  return sha(JSON.stringify([id, await destinationPrint(dest), Array.isArray(sent) ? sent[0] : sent.data], sorted));
}

// The offline checker can test routing. Only a live panel can check the grant.
export function matchesHookVisit(rule, event, url) {
  return (event === 'page:load' || event === 'page:navigate') &&
    (rule.event === event || rule.event === 'both') && matchesStyle(rule, url);
}

export async function matchesHookTrigger(rule, skills, visit, url) {
  if (!rule?.enabled || !matchesStyle(rule, url)) return false;
  if (rule.event === 'skill:complete') {
    if (visit.event !== rule.event || !visit.source || visit.source !== rule.source) return false;
    const source = skills.find(s => s.name === rule.source);
    if (!source || visit.print !== await skillPrint(source)) return false;
  } else if (rule.event === 'page:load' && visit.event === 'page:navigate' && visit.loadPath) {
    if (!matchesStyle(rule, rule.origin + visit.loadPath)) return false;
  } else if (rule.event !== 'suggest' && !matchesHookVisit(rule, visit.event, url)) return false;
  return validSkillHook(rule, skills);
}

// Only this local subset of a visit grant can run with the panel closed.
// The worker reads the current custom skills, never the model credentials.
export async function localStyleAllowed(rule, url, data) {
  if (!data.settings?.termsAccepted || !rule?.enabled || !rule.localStyle || !matchesStyle(rule, url)) return false;
  const active = (data.agentSkills ?? []).filter(s => !data.agentSkillsOff?.includes(s.name));
  return validSkillHook(rule, active, []);
}

// The runner checks the site again once the page has opened.
export const scheduledHookAllowed = async (rule, skills) => !!state.settings.termsAccepted && rule?.enabled === true &&
  isScheduled(rule) && validSkillHook(rule, skills);

export async function skillHookAllowed(rule, skills, visit, url) {
  return state.settings.termsAccepted && !rule.localStyle && !suggests(rule) && matchesHookTrigger(rule, skills, visit, url);
}

// Only the panel editor grants a run. Disabling and deleting remain available
// when the skill has been removed or the model has changed.
export function changeSkillHook(previous, fields, skill) {
  return navigator.locks.request(hookLock, async () => {
    const rules = await read('skillHooks', []);
    const list = Array.isArray(rules) ? rules : [];
    const index = previous ? list.findIndex((r) => r?.id === previous.id && r.sha256 === previous.sha256) : -1;
    if (previous && index < 0) throw new Error('This hook changed. Open it again.');
    if (!fields && previous) list.splice(index, 1);
    else if (previous && fields.enabled === false) list[index] = await disabledHook(previous);
    else {
      // An edit never widens where a hook applies, and never turns a button into something
      // that runs by itself. Both would ride on a yes given to something smaller.
      if (previous && isScheduled(previous) !== isScheduled(fields)) throw new Error('To change between a schedule and a visit, make a new hook.');
      if (previous && (fields.origin !== previous.origin || !matchesStyle(previous, fields.origin + fields.path))) {
        throw new Error('To use this on more of the site, make a new hook.');
      }
      if (previous && suggests(previous) !== (fields.version >= 2 ? fields.action === 'suggest' : fields.event === 'suggest')) {
        throw new Error('To change between a button and a hook that runs by itself, make a new hook.');
      }
      // Changing a hook that is off is not a yes to running it.
      const enabled = !previous || previous.enabled || fields.enabled === true;
      let next;
      if (fields.version >= 2) {
        if (!knownCapabilities(fields)) throw new Error('Open the hook again and save it.');
        const { version, capabilities, origin, path, event, source, action, skills, tool, binding, name, instructions, script, page, every, at, days } = fields;
        const active = [...state.builtinSkills.map(s => ({ ...s, builtin: true })), ...state.agentSkills];
        if (!binding || binding !== await planBinding(fields, active)) throw new Error('A skill or model changed. Review the hook again.');
        next = { id: previous?.id ?? crypto.randomUUID(), type: 'skill', version, ...(capabilities && { capabilities }), enabled,
          origin, path, event, source, action, skills, binding, ...(fields.localStyle && { localStyle: fields.localStyle }), ...(tool ? { tool } : {}), ...(fields.destination ? { destination: fields.destination } : {}), ...(instructions ? { name, instructions } : {}), ...(script ? { script } : {}),
          ...(isScheduled(fields) ? { page, ...(every ? { every } : { at, days }) } : {}) };
      } else {
        const { origin, path, event, binding } = fields;
        if (!binding || binding !== await hookBinding(skill, event) || state.agentSkillsOff.includes(skill.name) ||
            !Object.hasOwn(hookEvents, event) || (previous && previous.origin !== origin)) {
          throw new Error('The skill or model changed. Open the hook again.');
        }
        next = { id: previous?.id ?? crypto.randomUUID(), type: 'skill', version: 1, enabled,
          origin, path: stylePath(origin, path), event, skill: skill.name, binding };
      }
      next.sha256 = await hookPrint(next);
      if (previous) list[index] = next;
      else list.push(next);
    }
    await store.set({ skillHooks: list });
  });
}

// Everything a server tells the model about its tools, in a fixed order.
export const toolsPrint = (tools) => sha(JSON.stringify((tools ?? []).map((t) => JSON.stringify([t.name, t.description ?? '', t.inputSchema ?? null, t.annotations ?? null])).sort()));

const skillNow = (name) => [...state.builtinSkills, ...state.agentSkills].find((s) => s.name === name);
const chatPrints = new Map(); // skill name -> the fingerprint it was allowed with, for this chat

// A pick covers the skill's words and the connections it had at that moment. Taken when the
// message is sent, and again when the model loads the skill, which can be much later.
export const pickPrint = async (skill, servers) => {
  const ids = servers.map((s) => s.cfg?.id);
  return sha(JSON.stringify([await skillPrint(skill), ids]));
};

// Picked by the user for this turn, allowed for this chat, or allowed for good: each only for
// the very text the user said yes to.
async function skillAllowed({ name, grantPrint, picked }) {
  if (picked && state.pickedSkills.get(name) === picked) return true;
  const skill = skillNow(name);
  if (!skill) return false;
  const print = grantPrint ?? await skillPrint(skill);
  if (state.chatSkills.has(name) && chatPrints.get(name) === print) return true;
  return (state.settings.trustedSkills ?? []).includes(name) && state.settings.skillPrints?.[name] === print;
}

// scope: 'chat' until the tab leaves the site or a new chat starts; 'always' until undone in Skills.
export async function allowSkill(name, scope, grantPrint) {
  const skill = skillNow(name);
  if (!skill) return;
  const print = grantPrint ?? await skillPrint(skill);
  state.chatSkills.add(name);
  chatPrints.set(name, print);
  if (scope === 'always') await saveSettings({ trustedSkills: [...new Set([...(state.settings.trustedSkills ?? []), name])], skillPrints: { ...(state.settings.skillPrints ?? {}), [name]: print } });
}

// Match complete commands. A word in an article slug or a search term
// is weak evidence of an action, even when it appears at the beginning.
function commandRisk(part) {
  const command = part.replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[_+ ]/g, '-').toLowerCase();
  if (/^(buy|pay|purchase|checkout|check-out|charge|place-order|subscribe|donate|transfer|withdraw|book-now)$/.test(command)) return 'pay';
  if (/^(delete|del|remove|erase|discard|destroy|purge|clear|close-account)$/.test(command)) return 'delete';
  if (/^(send|send-message|submit|publish|reply|invite|confirm|approve|share|authorize|accept)$/.test(command)) return 'send';
  if (/^(logout|log-out|signout|sign-out|reset-password|change-password|disable|enable|revoke|unsubscribe|cancel|deactivate)$/.test(command)) return 'account';
  return '';
}

const ACTION_PARAM = /^(act|action|do|op|operation|cmd|command|method|_method|task|intent|mode)$/i;

function routeRisk(path, params) {
  let previous = '';
  for (const segment of path.split('/')) {
    let part = segment;
    try { part = decodeURIComponent(segment); } catch { /* Use the literal segment. */ }
    if (/^orders?$/i.test(previous) && /^place$/i.test(part)) return 'pay';
    const risk = commandRisk(part);
    if (risk) return risk;
    previous = part;
  }
  for (const [key, value] of params) {
    // An action parameter names the operation. A bare command key must
    // be a switch, not metadata such as a social sharing destination.
    const risk = ACTION_PARAM.test(key) ? commandRisk(value) : /^(1|true|yes|on)?$/i.test(value) && commandRisk(key);
    if (risk) return risk;
  }
  return '';
}

export function navigationRisk(address) {
  const url = new URL(address);
  const risk = routeRisk(url.pathname, url.searchParams);
  if (risk || !url.hash) return risk;
  // Single-page apps also put routes or action parameters after #.
  const hash = url.hash.slice(1);
  const split = hash.indexOf('?');
  if (split < 0) return routeRisk(hash, new URLSearchParams(hash.includes('=') ? hash : ''));
  return routeRisk(hash.slice(0, split), new URLSearchParams(hash.slice(split + 1)));
}

// A server cannot bypass the existing high-risk card by omitting its hint.
// Account actions such as starting a campaign can send mail to a whole list.
export function serverApproval(config, tool) {
  const words = tool.name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
  const risky = tool.annotations?.destructiveHint === true ||
    /(?:^|[^a-z])(send|delete|purchase|buy|charge|publish|email_send|launch_campaign|start_campaign|activate_campaign|resume_campaign|campaign_start|campaign_activate|campaign_launch|campaign_resume)(?:[^a-z]|$)/.test(words);
  return { risky, ask: config.ask !== false || risky };
}

// For this turn (an approved skill names the server) or this chat (the user said so). A tool
// the server itself marks as destructive is never covered: it asks every time.
const serverAllowed = (r) => !r.risky && (state.skillServers.has(r.serverId) || state.chatServers.has(r.serverId));

export function allowSkillServers(skill, servers) {
  if (skill.separateServerApproval) return;
  for (const s of servers) state.skillServers.add(s.cfg.id);
}

// scope: 'chat', or 'always', which is the server's own "ask first" switch in Tools, turned off.
export async function allowServer(id, scope) {
  state.chatServers.add(id);
  if (scope === 'always') await store.set({ servers: state.servers.map((s) => (s.id === id ? { ...s, ask: false } : s)) });
}

// Everyday clicks and typing on this site stop asking. Undone in Settings.
export const trustSite = (site) => saveSettings({ trusted: [...new Set([...(state.settings.trusted ?? []), site])] });

// These are the only tools that may target an attached tab. Edits, file and coordinate
// tools, diagnostics, and folder tools stay locked to the active pinned tab.
export const ATTACHED_TAB_TOOLS = new Set([
  'read_page',
  'read_text',
  'search_page',
  'page_map',
  'find_lists',
  'find',
  'query',
  'extract',
  'click',
  'type',
  'press_key',
  'hover',
  'scroll',
  'wait',
  'open_page',
  'go_back',
]);

export const isAttachedTabTool = (name) => ATTACHED_TAB_TOOLS.has(name);

export const detachTabMessage = (title) =>
  `Detached “${tameTabTitle(title || 'that tab') || 'that tab'}” because that tab moved to another site. What was already read from it stays in this chat.`;

const WEB_STORE = /^https?:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com)(\/|$)/i;

export function isAttachableUrl(url) {
  return /^https?:\/\//i.test(String(url ?? '')) && !WEB_STORE.test(String(url ?? ''));
}

// An approved cross-site open may keep an attached tab only at an attachable exact site.
export function isApprovedTabLanding(approvedUrl, landedUrl) {
  const approvedSite = siteOf(approvedUrl);
  return isAttachableUrl(landedUrl) && !!approvedSite && approvedSite === siteOf(landedUrl);
}

// Embedded frames in attached tabs are not supported. Keep this eligibility decision
// beside the rest of the attached-tab allowlist so callers only enforce its result.
export function mayUseAttachedTabFrame(attached, frameId) {
  if (attached && frameId) {
    return { ok: false, error: 'Embedded frames in attached tabs are not supported. Switch to that tab to use this tool.' };
  }
  return { ok: true };
}

// Whether an attached tab may be used with this tool right now. Attaching is the user's
// yes to read that exact tab, but actions still use their ordinary approval rules. The
// live site is checked on every use so a request that races a navigation is refused.
export function mayUseAttachedTab(tool, tabId, liveUrl, attachedTabs = state.attachedTabs) {
  const entry = attachedTabs?.get(tabId);
  if (!entry) return { ok: false, reason: 'not-attached', error: 'That tab is not attached to this chat.' };
  if (!ATTACHED_TAB_TOOLS.has(tool)) {
    return {
      ok: false,
      reason: 'unsupported',
      entry,
      error: `The ${tool} tool cannot be used on an attached tab. Switch to that tab to use it.`,
    };
  }
  const liveSite = siteOf(liveUrl);
  if (!liveSite || liveSite !== entry.origin) {
    return { ok: false, reason: 'origin-changed', entry, error: detachTabMessage(entry.title) };
  }
  return { ok: true, entry };
}

// Full access is the user's own yes, given in the chat box, to everything this chat does on the websites
// they work on. It covers no other website: a page's words must not take the chat somewhere the user is
// signed in, or put what it read in an address, without a question the first time. Searching Google, Bing or
// YouTube is the one exception, as in Auto (owner decision, 2026-12-24): the words go to that engine only.
export function setFullAccess(on, sites = []) {
  state.fullAccess = on;
  state.workSites = new Set(on ? sites.filter(Boolean) : []);
}
// Asking something on a website, or saying yes to going there, makes it one of those.
export const workOn = (sites) => { if (state.fullAccess) for (const site of sites) if (site) state.workSites.add(site); };

// "Always allow", kept in settings as { id, label }. The id names one exact thing: a kind of save, a search
// engine, a website to open, or a button by its words, its risk and its website.
const always = (id) => (state.settings.always ?? []).some((a) => a.id === id);
const covered = (site) => state.fullAccess && !!site && state.workSites.has(site);
// A yes to opening a website is not a yes to acting on it, so it never makes the website covered.
const mayOpen = (site) => !!site && (always('open:' + site) || covered(site));
// Every address this click or form can lead to is one the chat may open without a question.
const mayFollow = (seen, site) => Array.isArray(seen?.leads) && seen.leads.every((url) => FREE.open({ url }, null, site));
// Keep the exact origins together for the card and the grant. Only the display drops the scheme.
export const strays = (seen, site) => !state.fullAccess ? [] :
  [...new Set((seen?.leads ?? []).filter((url) => !FREE.open({ url }, null, site)).map(siteOf).filter(Boolean))];
const staysHere = (seen, site) => Array.isArray(seen?.leads) && seen.leads.every((url) => siteOf(url) === site);
const buttonId = (seen, site) => 'click:' + JSON.stringify([site, seen.risk, seen.text]);
// Money, passwords and cards are never covered by a lasting yes. Only Full access skips those.
const KEEPABLE = new Set(['send', 'delete', 'account']);
const SAVES = { save_images: 'saving pictures', save_screenshot: 'saving screenshots' };
const toolId = (r) => 'tool:' + r.tool + (r.scope ? ':' + r.scope : '');

// What "Always allow" on this card would cover, or [] when the card should not offer it.
export function lasting(kind, r, seen, site) {
  const open = (urls) => urls.some(navigationRisk) ? [] : [...new Set(urls.map(siteOf))].filter((to) => to && to !== site)
    .map((to) => ({ id: 'open:' + to, label: 'opening ' + hostOf(to) }));
  if (kind === 'open') return open([r.url]);
  if (kind === 'tool' && r.addresses) return open(r.addresses);
  if (kind === 'tool' && r.tool === 'browser_search') return [{ id: toolId(r), label: r.scope + ' searches' }];
  if (kind === 'tool' && SAVES[r.tool]) return [{ id: toolId(r), label: SAVES[r.tool] }];
  if (kind === 'act' && r.tool === 'click' && site && KEEPABLE.has(seen?.risk) && seen.text && staysHere(seen, site))
    return [{ id: buttonId(seen, site), label: `${seen.text} on ${hostOf(site)}` }];
  return [];
}
export const allowAlways = (items) => saveSettings({ always: [...(state.settings.always ?? []).filter((a) => !items.some((i) => i.id === a.id)), ...items] });
// For a link or form, Full access goes to the destinations named on the card.
// A resource load, an unreadable address or a later redirect never adds a site.
export function sitesOf(kind, r, site, away = []) {
  if (kind === 'open') return [siteOf(r.url)];
  if (kind === 'act') return away.length ? away : [site];
  if (kind === 'tool' && r.tool === 'click_at') return away;
  return (r.addresses ?? []).map(siteOf);
}
export const newSites = (sites) => state.fullAccess && sites.some((site) => site && !covered(site));

// Clicks and typing that look like nothing special.
const everyday = (site) => state.settings.autoApprove || (!!site && (state.settings.trusted ?? []).includes(site));

// Whether a request goes ahead without a question. One rule per kind of request (the kinds
// are listed in approve.js), and none reaches into another: allowing a skill or a server
// never frees clicks and typing.
const FREE = {
  // Everyday clicks and typing skip the question when the user switched asking off, trusts
  // this site, or approved a routine run. What looks like buying, sending or deleting asks,
  // unless Full access covers the site or the user always allows that exact button.
  // The destination can be the active tab, an attached tab or a frame.
  // The same recorded origins apply when the model takes over from replay.
  act: ({ crossOriginFrame, tool }, seen, site) => {
    // Nothing below may skip the destination check in Full access. What the user allowed elsewhere still counts.
    if (state.fullAccess && !mayFollow(seen, site)) return false;
    if (covered(site)) return true;
    if (seen?.risk) return tool === 'click' && !!site && always(buttonId(seen, site)) && staysHere(seen, site);
    if (state.settings.autoApprove && !crossOriginFrame) return true;
    return !!site && ((state.runApproved && state.runOrigins.has(site)) || (state.settings.trusted ?? []).includes(site));
  },
  // The source is the bound tab, never a site supplied by the model.
  open: ({ url }, _seen, site) => {
    const to = siteOf(url);
    return !!to && (covered(to) || (!navigationRisk(url) && (to === site || mayOpen(to) || (state.runApproved && state.runOrigins.has(to)))));
  },
  // Neither belongs to a page, so Full access counts only while the chat's own tab is on a covered site.
  server: (r, _seen, site) => covered(site) || serverAllowed(r),
  skill: (r, _seen, site) => covered(site) || skillAllowed(r),
  // A routine that needs a value, or starts on another page, always shows its card.
  routine: (r, _seen, site) => (state.settings.autoApprove || covered(site)) && !r.blanks?.length && !r.startUrl,
  // It lasts beyond this chat, so Full access, which does not, leaves it to the user.
  note: () => false,
  // Content from another website is the way out for anything on the page. Asked whatever is
  // switched off or trusted, except for a website Full access covers.
  load: (r) => state.fullAccess && r.sites.every((s) => covered(siteOf(s))),
  // A tool's own question. `tool` is the folder it lives in, never a name the model gives.
  tool: (r, seen, site) => {
    // Several windows at once are more than a link: Ask first shows them even when they stay on this site.
    if (r.addresses) return r.addresses.every((url) => FREE.open({ url }, null, site) && (state.settings.autoApprove || mayOpen(siteOf(url))));
    if (covered(site) && !r.crossOriginFrame && !r.pointFrame && (!r.pointTarget || mayFollow(seen, site))) return true;
    if (r.tool === 'click_at') return !r.risk && !r.crossOriginFrame && everyday(site) && (!state.fullAccess || !r.pointTarget || mayFollow(seen, site));
    if (r.tool === 'browser_search' || SAVES[r.tool]) return !!state.settings.autoApprove || always(toolId(r));
    return false;
  },
};
// The sites an approved routine may go to without a further question. A routine the user
// recorded has been to each of them with the user. An imported one lists addresses the user
// never saw, so only its starting page, which the approval card shows, counts.
export const routineSites = (routine) =>
  new Set([routine.startUrl, ...(routine.imported ? [] : (routine.recorded ?? []).map((r) => r.url))].map(siteOf).filter(Boolean));

// The sites a hook may be on: its own, and any the person named in its prompt. A page it reads can hold a stranger's
// words, and those must not take it into another site the person is signed in to, or put what it read in an address.
const bare = (host) => host.replace(/^www\./, '');
// “report.zip” and “Wait.Then” are not sites. Some of these are real endings too, so such a site is named with https://.
const FILE = /\.(?:[a-z]+\d|\p{Lu}\p{Ll}+|7z|c|cc|cpp|css|csv|docx?|gif|gz|html?|ini|jpe?g|js|json|jsx|log|md|mov|pdf|php|pl|png|pptx?|ps|py|rar|rs|rtf|sh|sql|svg|tar|toml|ts|tsv|tsx|txt|wav|webp|xlsx?|xml|ya?ml|zip)$/u;
// “Never open facebook.com, x.com or these: …” names sites to stay away from: the first by the words before it in
// the same clause, and each one listed straight after it.
// ponytail: English words. The editor lists the sites, so a wrong guess shows.
const NOT = /\b(?:not|never|don['’]?t|avoid|except|without|skip|ignore|exclude|excluding)\b(?:(?!\b(?:but|instead)\b)[^.,;!?\n])*$/i;
const LISTED = /^(?:[\s,:;&|()[\]"'“”‘’<>/•*–—-]|\d+[.)]\s|\b(?:or|and|nor)\b)*$/i;
export function hookSites(rule) {
  const text = String(rule.instructions ?? '');
  let out = -1; // where the last site to stay away from ends
  const named = [...text.matchAll(/[^\s"'“”‘’<>()\[\],;]+/g)].flatMap(({ 0: word, index }) => {
    try {
      const [, bareHost] = word.match(/^((?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?)(?=[/?#.:!]|$)/u) ?? [];
      const url = /^https?:\/\//i.test(word) ? word : bareHost && !FILE.test(bareHost) && 'https://' + bareHost;
      if (!url) return [];
      const { host } = new URL(url);
      // A dot inside an address does not end the clause, and neither does a colon before a list.
      const before = text.slice(0, index).replace(/\.(?=\S)/g, '·').replace(/:\s*(?:(?:[-•*–]|\d+[.)])\s+)?/g, ': ');
      if (NOT.test(before) || (out >= 0 && LISTED.test(text.slice(out, index)))) {
        out = index + word.replace(/[.:!?]+$/, '').length;
        return [];
      }
      return [host];
    } catch {
      return [];
    }
  });
  return [...new Set([new URL(rule.origin).host, ...named].map(bare))];
}
export function hookSite(rule, url) {
  const site = siteOf(url);
  // A secure site is never swapped for its plain copy.
  return !!site && (site.startsWith('https:') || rule.origin.startsWith('http:')) && hookSites(rule).includes(bare(new URL(site).host));
}

// Creating a hook is the yes to what it does, so its run asks nothing (owner decision, 2026-12-23). What nobody
// asked for is refused instead: leaving its sites, and putting something on a page that loads from elsewhere.
// A target whose links could not be read is refused too.
const staysOn = (rule, seen) => Array.isArray(seen?.leads) && seen.leads.every((url) => hookSite(rule, url));
const HOOK = {
  open: (rule, { url }) => hookSite(rule, url),
  act: (rule, { crossOriginFrame }, seen) => !crossOriginFrame && staysOn(rule, seen),
  tool: (rule, { pointTarget, crossOriginFrame }, seen) => !crossOriginFrame && (!pointTarget || staysOn(rule, seen)),
  load: () => false,
};
export const outsideHook = (rule, kind) => kind === 'load' ? 'A hook cannot add anything to a page that loads from another website. Do it without that.' :
  'This hook works only on ' + hookSites(rule).join(' and ') + '. Do not look for another way there. If the task needs another site, say that the user can name it in the prompt.';

// Only hook-run.js passes `hook`, the rule it runs; nothing a page or a model writes can.
export const free = async (kind, request, seen, site, hook) => !!(await (hook ? HOOK[kind]?.(hook, request, seen) : FREE[kind](request, seen, site)));

// A server whose tools are not the ones the user last saw goes back to asking first.
// Returns the server's saved entry, changed if it needs saving, else null.
export async function checkTools(cfg, tools) {
  const print = await toolsPrint(tools);
  if (cfg.toolsPrint === print) return null;
  if (!cfg.toolsPrint) return { ...cfg, toolsPrint: print };
  state.chatServers.delete(cfg.id);
  return { ...cfg, toolsPrint: print, ask: true, toolsChanged: true };
}

// Capture before approval. A later reconnect, skill edit or turn cannot inherit
// the permission for queued searches, even under the same display name.
export async function bindCreatorGrant(skill, servers) {
  const turn = state.runController;
  const fingerprint = await skillPrint(skill);
  const clients = new Map(servers.map(s => [s.client, s.provider]));
  const recipients = servers.map(s => s.name);
  const saved = await Promise.all(servers.map(async ({ provider, cfg: { id, url, ask }, client }) =>
    ({ provider, id, url, ask, tools: await toolsPrint(client.tools) })));
  // A later connection must not inherit a chat or permanent grant for a different set of recipients.
  const grantPrint = await sha(JSON.stringify([fingerprint, saved]));
  async function check() {
    const current = skillNow(CREATORS);
    const same = current && await skillPrint(current) === fingerprint;
    const unchanged = await Promise.all(saved.map(async ({ provider, id, url, ask, tools }) => {
      const live = creatorServer(provider, state.servers, state.toolServers);
      return live.connected && clients.get(live.client) === provider && live.cfg.id === id &&
        live.cfg.url === url && live.cfg.ask === ask && (!live.cfg.toolsPrint || live.cfg.toolsPrint === tools) &&
        await toolsPrint(live.client.tools) === tools;
    }));
    turn.signal.throwIfAborted();
    if (!same || state.runController !== turn || state.agentSkillsOff.includes(CREATORS) || !unchanged.every(Boolean)) {
      throw new Error('The skill or its connection changed. Start the search again.');
    }
  }
  return { clients, recipients, grantPrint, signal: turn.signal, check };
}

// The approved client and tool name must match as a pair.
export function creatorProvider(run, client, tool) {
  const provider = run.clients.get(client);
  const spec = creatorProviders[provider];
  if (!spec || (tool.name !== spec.search && tool.name !== spec.read)) {
    throw new Error('Use only the connected creator search and page reading tools for this skill.');
  }
  return provider;
}

// Pi may overlap only searches already covered by this turn's skill approval.
export function parallelSearch(client, tool) {
  const provider = state.creatorRun?.clients.get(client);
  return !!provider && tool.name === creatorProviders[provider].search && tool.annotations?.destructiveHint !== true &&
    state.loadedSkills.has(CREATORS) && state.skillServers.has(client.config.id);
}
