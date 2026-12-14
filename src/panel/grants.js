// What the user has allowed, decided in one place: every rule for going ahead without a
// question is in `free` below, and every lasting yes is written here. A grant covers exactly
// the thing it was given for: a skill by a fingerprint of its words, files and servers, a tool server by a
// fingerprint of the tools it offers. Change either, or put something else under the same
// name, and the grant no longer applies, whichever screen made the change.
import { CREATORS, tavilyServer } from './tavily.js';
import { current, saveSettings, state } from './state.js';
import { read, store } from './store.js';
import { siteOf } from './urls.js';
import { tameTabTitle } from './tame.js';
import { checkStyleCss, matchesStyle, stylePath } from '../style-hooks.js';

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

// Only a panel action can create or replace a grant. Check the version the
// person saw under the same lock as the write, across all open panels.
export function changeStyle(previous, fields) {
  return navigator.locks.request('harness203:styleHooks', async () => {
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
    await store.set({ styleHooks: list });
  });
}

// Automatic turns have no access to the normal agent or its approvals.
const HOOK_TOOLS = new Set(['read_page', 'read_text', 'search_page', 'find', 'find_lists', 'page_map', 'query', 'insert_css']);
export const hookToolAllowed = (name) => HOOK_TOOLS.has(name);
export const hookSkillAvailable = (skill) => !!skill?.body && !skill.servers?.length &&
  !(skill.builtin && skill.name === 'skill-builder');

export const hookEvents = {
  'page:load': 'Page loads or reloads',
  'page:navigate': 'Path changes within a page',
  both: 'Page loads or path changes',
};

// Bind the destination without storing a second copy of a provider URL or a key.
export async function hookBinding(skill) {
  const profile = current();
  if (!profile || !hookSkillAvailable(skill)) return null;
  return sha(JSON.stringify([await skillPrint(skill), state.active?.providerId, profile.api, profile.baseUrl, profile.modelId]));
}

const hookPrint = (r) => sha(JSON.stringify([r.id, r.type, r.version, r.origin, r.path, r.event, r.skill, r.binding, r.enabled]));

export async function validSkillHook(rule, skill) {
  try {
    return rule?.type === 'skill' && rule.version === 1 && typeof rule.enabled === 'boolean' &&
      typeof rule.id === 'string' && !!rule.id && Object.hasOwn(hookEvents, rule.event) &&
      stylePath(rule.origin, rule.path) === rule.path && skill?.name === rule.skill &&
      !!rule.binding && rule.binding === await hookBinding(skill) && rule.sha256 === await hookPrint(rule);
  } catch {
    return false;
  }
}

export async function skillHookAllowed(rule, skill, event, url) {
  return rule?.enabled === true && (rule.event === event || rule.event === 'both') &&
    (event === 'page:load' || event === 'page:navigate') && matchesStyle(rule, url) &&
    state.settings.termsAccepted && !state.agentSkillsOff.includes(rule.skill) && validSkillHook(rule, skill);
}

// Only the panel editor grants a run. Disabling and deleting remain available
// when the skill has been removed or the model has changed.
export function changeSkillHook(previous, fields, skill) {
  return navigator.locks.request('harness203:skillHooks', async () => {
    const rules = await read('skillHooks', []);
    const list = Array.isArray(rules) ? rules : [];
    const index = previous ? list.findIndex((r) => r?.id === previous.id && r.sha256 === previous.sha256) : -1;
    if (previous && index < 0) throw new Error('This hook changed. Open it again.');
    if (!fields && previous) list.splice(index, 1);
    else {
      let next;
      if (previous && fields.enabled === false) {
        next = { ...previous, enabled: false };
      } else {
        const { origin, path, event, binding } = fields;
        if (!binding || binding !== await hookBinding(skill) || state.agentSkillsOff.includes(skill.name) ||
            !Object.hasOwn(hookEvents, event) || (previous && previous.origin !== origin)) {
          throw new Error('The skill or model changed. Open the hook again.');
        }
        next = { id: previous?.id ?? crypto.randomUUID(), type: 'skill', version: 1, enabled: true,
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

// Picked from the area's Skills menu, allowed for this chat, or allowed for good: the last
// two only for the very text the user said yes to.
async function skillAllowed(name) {
  if (state.pickedSkills.has(name)) return true;
  const skill = skillNow(name);
  if (!skill) return false;
  const print = await skillPrint(skill);
  if (state.chatSkills.has(name) && chatPrints.get(name) === print) return true;
  return (state.settings.trustedSkills ?? []).includes(name) && state.settings.skillPrints?.[name] === print;
}

// scope: 'chat' until the tab leaves the site or a new chat starts; 'always' until undone in Skills.
export async function allowSkill(name, scope) {
  const skill = skillNow(name);
  if (!skill) return;
  const print = await skillPrint(skill);
  state.chatSkills.add(name);
  chatPrints.set(name, print);
  if (scope === 'always') await saveSettings({ trustedSkills: [...new Set([...(state.settings.trustedSkills ?? []), name])], skillPrints: { ...(state.settings.skillPrints ?? {}), [name]: print } });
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
  // Inside a cross-origin embedded frame, site trust and routine scope apply only to that frame's origin.
  act: (r, seen, site) => {
    if (seen?.risk) return false;
    if (state.settings.autoApprove) return true;
    if (r?.crossOriginFrame || r?.tabSite) {
      if (state.runApproved && !!site && state.runOrigins.has(site)) return true;
      return !!site && (state.settings.trusted ?? []).includes(site);
    }
    return state.runApproved || (!!site && (state.settings.trusted ?? []).includes(site));
  },
  // Going to another website asks, except origins already recorded inside an approved routine.
  open: (r) => state.runApproved && state.runOrigins.has(siteOf(r.url)),
  server: serverAllowed,
  skill: (r) => skillAllowed(r.name),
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
export async function bindCreatorGrant(skill, client) {
  const turn = state.runController;
  const fingerprint = await skillPrint(skill);
  const tools = await toolsPrint(client.tools);
  const { id, url, ask } = client.config;
  async function check() {
    const current = skillNow(CREATORS);
    const same = current && await skillPrint(current) === fingerprint && await toolsPrint(client.tools) === tools;
    const live = tavilyServer(state.servers, state.toolServers);
    turn.signal.throwIfAborted();
    if (!same || state.runController !== turn || state.agentSkillsOff.includes(CREATORS) ||
        !live.connected || live.client !== client || live.cfg.id !== id || live.cfg.url !== url ||
        live.cfg.ask !== ask || (live.cfg.toolsPrint && live.cfg.toolsPrint !== tools)) {
      throw new Error('The skill or its connection changed. Start the search again.');
    }
  }
  return { client, signal: turn.signal, check };
}

// Pi may overlap only searches already covered by this turn's skill approval.
export function parallelSearch(client, tool) {
  return tool.name === 'tavily_search' && tool.annotations?.destructiveHint !== true &&
    state.creatorRun?.client === client && state.loadedSkills.has(CREATORS) &&
    state.skillServers.has(client.config.id);
}
