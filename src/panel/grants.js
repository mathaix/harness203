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
import { isScheduled } from './schedule.js';
import { siteOf } from './urls.js';
import { tameTabTitle } from './tame.js';
import { checkStyleCss, matchesStyle, stylePath } from '../style-hooks.js';

// Chrome owns this grant. Request it synchronously during the sign-in click.
export function requestCompanionAccess() {
  return chrome.permissions.request({ permissions: ['nativeMessaging'] });
}

const sha = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const skillPrint = (s) => {
  const fields = [s.name, s.description, s.body, s.servers ?? [], s.optional ?? []];
  // Preserve existing approvals for unchanged, single-file skills.
  if (s.header || s.files) fields.push(s.header, s.files);
  if (s.panel) fields.push(s.panel);
  return sha(JSON.stringify(fields));
};

// A resource is part of a built-in skill already approved for this turn.
// Match an exact packaged name and verify its bytes before returning it.
export async function skillResourceHash(skill, path) {
  const print = await skillPrint(skill);
  if (!skill.builtin || path === 'assets/panel.json' || typeof path !== 'string' || !/^(references|assets)\//.test(path) ||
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

// Automatic turns have no access to the normal agent or its approvals.
const HOOK_TOOLS = new Set(['read_page', 'read_text', 'search_page', 'find', 'find_lists', 'page_map', 'query', 'insert_css']);
export const hookToolAllowed = (name) => HOOK_TOOLS.has(name);
export const hookSkillAvailable = (skill) => !!skill?.body && !skill.servers?.length &&
  // Hooks have neither a Watch approval nor a search connection.
  !(skill.builtin && (skill.name === 'skill-builder' || skill.name === CREATORS || skill.name === SECURITY_CHECK));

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
  const names = plan.source ? [plan.source, ...plan.skills] : plan.skills;
  const prints = await Promise.all(names.map(name => hookBinding(active.find(s => s.name === name),
    name !== plan.source && plan.action === 'run' ? plan.event : 'suggest')));
  if (plan.destination !== undefined) {
    const dest = hookDestination(plan.destination, destinations);
    if (!dest || plan.action !== 'run' || !requestsDelivery(active.find(s => s.name === plan.skills[0]))) return null;
    prints.push(await destinationPrint(dest));
  }
  if (isOwn(plan)) prints.push(await hookBinding(ownSkill(plan), plan.event));
  return prints.every(Boolean) ? sha(JSON.stringify([normalized, prints])) : null;
}

const hookPrint = (r) => sha(JSON.stringify([r.id, r.type, r.version, r.origin, r.path, r.event,
  r.version === 2 ? [r.source, r.action, r.skills, ...(r.instructions ? [r.name, r.instructions] : []),
    ...(r.destination !== undefined ? [r.destination] : []),
    ...(isScheduled(r) ? [{ page: r.page, every: r.every, at: r.at, days: r.days }] : [])] : r.skill, r.binding, r.enabled]));

async function disabledHook(rule) {
  const off = { ...rule, enabled: false };
  off.sha256 = await hookPrint(off);
  return off;
}

export async function validSkillHook(rule, skills, destinations) {
  try {
    if (rule?.destination !== undefined && rule.version !== 2) return false;
    if (rule?.version === 2) {
      return rule.type === 'skill' && typeof rule.enabled === 'boolean' && typeof rule.id === 'string' && !!rule.id &&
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

// The runner checks the site again once the page has opened.
export const scheduledHookAllowed = async (rule, skills) => !!state.settings.termsAccepted && rule?.enabled === true &&
  isScheduled(rule) && validSkillHook(rule, skills);

export async function skillHookAllowed(rule, skills, visit, url) {
  return state.settings.termsAccepted && !suggests(rule) && matchesHookTrigger(rule, skills, visit, url);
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
      if (previous && suggests(previous) !== (fields.version === 2 ? fields.action === 'suggest' : fields.event === 'suggest')) {
        throw new Error('To change between a button and a hook that runs by itself, make a new hook.');
      }
      // Changing a hook that is off is not a yes to running it.
      const enabled = !previous || previous.enabled || fields.enabled === true;
      let next;
      if (fields.version === 2) {
        const { origin, path, event, source, action, skills, binding, name, instructions, page, every, at, days } = fields;
        const active = [...state.builtinSkills.map(s => ({ ...s, builtin: true })), ...state.agentSkills];
        if (!binding || binding !== await planBinding(fields, active)) throw new Error('A skill or model changed. Review the hook again.');
        next = { id: previous?.id ?? crypto.randomUUID(), type: 'skill', version: 2, enabled,
          origin, path, event, source, action, skills, binding, ...(fields.destination ? { destination: fields.destination } : {}), ...(instructions ? { name, instructions } : {}),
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

// Whether a request goes ahead without a question. One rule per kind of request (the kinds
// are listed in approve.js), and none reaches into another: allowing a skill or a server
// never frees clicks and typing.
const FREE = {
  // Everyday clicks and typing skip the question when the user switched asking off, trusts
  // this site, or approved a routine run. What looks like buying, sending or deleting always asks.
  // The destination can be the active tab, an attached tab or a frame.
  // The same recorded origins apply when the model takes over from replay.
  act: (_request, seen, site) => {
    if (seen?.risk) return false;
    if (state.settings.autoApprove) return true;
    return !!site && ((state.runApproved && state.runOrigins.has(site)) || (state.settings.trusted ?? []).includes(site));
  },
  // The source is the bound tab, never a site supplied by the model.
  open: ({ url }, _seen, site) => {
    const to = siteOf(url);
    return !!to && !navigationRisk(url) && (to === site || (state.runApproved && state.runOrigins.has(to)));
  },
  server: serverAllowed,
  skill: (r) => skillAllowed(r),
  // A routine that needs a value, or starts on another page, always shows its card.
  routine: (r) => state.settings.autoApprove && !r.blanks?.length && !r.startUrl,
  note: () => false,
  // Content from another website is the way out for anything on the page. Always asked,
  // whatever is switched off or trusted.
  load: () => false,
  // A tool's own question, such as saving files to disk: always asked.
  tool: () => false,
};
// The sites an approved routine may go to without a further question. A routine the user
// recorded has been to each of them with the user. An imported one lists addresses the user
// never saw, so only its starting page, which the approval card shows, counts.
export const routineSites = (routine) =>
  new Set([routine.startUrl, ...(routine.imported ? [] : (routine.recorded ?? []).map((r) => r.url))].map(siteOf).filter(Boolean));

export const free = async (kind, request, seen, site) => !!(await FREE[kind](request, seen, site));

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
