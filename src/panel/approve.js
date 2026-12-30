// Asking the user before the model acts. Every request has a kind:
//   act      a click, typing or a key press on the page      { tool, params }
//   open     opening a web address                           { url }
//   server   a call to a tool server                         { tool, params, serverId, serverName }
//   skill    loading an agent skill                          { name, title, to }
//   routine  running a saved routine                         { name, blanks, defaults, startUrl }
//   note     saving a note that applies on every site        { note }
//   load     a page change that fetches from other websites  { sites }
//   tool     a question a tool in ./tools asks in its own words  { ask }
import { append } from './chat.js';
import { composing, clip, h, icon } from './dom.js';
import { allowAlways, allowServer, allowSkill, free, lasting, navigationRisk, newSites, sitesOf, strays, trustSite, outsideHook, workOn } from './grants.js';
import { state } from './state.js';
import { assertTarget, currentTab, frameInfo, page, resolveFrameTarget, StaleTargetError, watchTarget } from './tab.js';
import { tameTabTitle } from './tame.js';
import { currentTracePhase, tracePhase, traceStep } from './traces.js';
import { hostOf, shortAddress, siteOf } from './urls.js';

// Why a click or typing is asked about even where asking is switched off.
const RISK_SAYS = {
  pay: 'This looks like it spends money.',
  delete: 'This looks like it deletes something.',
  send: 'This looks like it sends or submits something.',
  private: 'This is a private field.',
  account: 'This may change an account setting or sign you out.',
};
export class DeclinedError extends Error {
  constructor() {
    super('The user declined this action.');
    this.name = 'DeclinedError';
  }
}

const QUESTION = {
  open: (r) => `Go to ${hostOf(r.url) || 'this address'}${r.tabTitle ? ` in your ${tameTabTitle(r.tabTitle, 40)} tab (${hostOf(r.tabSite)})` : ''}?`,
  skill: (r) => `Use the skill “${r.title}”?${r.to?.length ? ` It will send what it reads from this page to ${r.to.join(' and ')}.` : ''}${r.creatorPhotos ? ' Cards automatically load public images from Instagram, TikTok and YouTube.' : ''}`,
  routine: (r) => `Run “${r.name}”?`,
  note: (r) => `Remember this on every site? “${r.note}”`,
  server: (r) => `${r.risky ? 'This action may send, change or delete data. ' : ''}Send this to ${r.tool}?`,
  tool: (r) => r.ask,
  load: (r) => `This change makes the page load from ${r.sites.map((s) => hostOf(s)).join(' and ')}. What is on this page could be sent there with it. Allow it?`,
  act: ({ tool, params, crossOriginFrame, frameSite, tabTitle, tabSite, newSite }, seen) => {
    const what = seen?.text || 'something on this page';
    const why = RISK_SAYS[seen?.risk] ? RISK_SAYS[seen.risk] + ' ' : '';
    const where = crossOriginFrame && frameSite ? ` (inside embedded frame on ${hostOf(frameSite)})` : '';
    const tabWhere = tabTitle ? ` in your ${tameTabTitle(tabTitle, 40)} tab (${hostOf(tabSite)})` : newSite ? ` on ${hostOf(newSite)}` : '';
    if (tool === 'click') return `${why}Allow a click on ${what}${where}${tabWhere}?`;
    if (tool === 'type') return `${why}Allow typing “${clip(String(params?.text ?? ''), 60)}” into ${what}${params?.press_enter ? ', then pressing Enter' : ''}${where}${tabWhere}?`;
    if (tool === 'press_key') return `${why}Allow pressing ${params?.key ?? 'a key'}${params?.target || seen?.risk ? ` in ${what}` : ''}${where}${tabWhere}?`;
    return `Allow this on the page: ${tool}${where}${tabWhere}?`;
  },
};

// A click or typing is looked at first: what it is on, and whether it looks risky.
async function look({ tool, params }, { frameId, tabId, expected, expectOrigin }) {
  const keys = tool === 'press_key';
  try {
    return await page(
      { type: 'describe', expected, target: params?.target, typing: tool === 'type' || keys, press_enter: keys ? params?.key === 'Enter' : !!params?.press_enter, activates: keys && ['Enter', 'Space'].includes(params?.key), ...(expectOrigin ? { expectOrigin } : {}) },
      { frameId, tabId },
    );
  } catch (error) {
    if (error instanceof StaleTargetError) throw error;
    return null;
  }
}

// Resolves when the user allows the request (for a routine, with the values they gave);
// rejects when they decline.
let cloudApprovalScope;

export function cancelCloudApprovals(reason) {
  cloudApprovalScope?.abort(reason);
  cloudApprovalScope = new AbortController();
}

export async function approve(request, { target: destination, signal = state.runController?.signal, hook } = {}) {
  if (import.meta.cloudEnabled) {
    cloudApprovalScope ??= new AbortController();
    const scope = cloudApprovalScope.signal;
    signal = signal ? AbortSignal.any([signal, scope]) : scope;
  }
  signal?.throwIfAborted();
  const { kind } = request;
  const acting = kind === 'act';
  const routed = acting ? resolveFrameTarget(request.params) : { frameId: 0, params: request.params };
  const frameId = routed.frameId;
  // state.site can lag behind a page that just moved, so a server or skill looks at the chat's tab as it is now.
  const tab = destination?.tab ?? (kind === 'server' || kind === 'skill' ? await currentTab().catch(() => null) : null);
  // A hook, or a chat with Full access, may not leave its sites by a link, so a tool that clicks a point is looked at too.
  const seen = acting ? await look({ tool: request.tool, params: routed.params }, destination) :
    (hook || state.fullAccess) && request.pointTarget && !request.pointFrame ? await look({ tool: 'click', params: { target: request.pointTarget } }, destination) : null;
  const topSite = siteOf(tab?.url);
  const frameSite = acting && frameId ? siteOf(seen?.url || (tab?.id ? frameInfo(tab.id, frameId)?.url : '')) : '';
  const crossOriginFrame = !!(acting && frameId && (!frameSite || frameSite !== topSite));
  const site = frameId ? frameSite : topSite;
  const req = acting ? { ...request, params: routed.params, crossOriginFrame, frameSite, ...(destination.attached ? { tabTitle: destination.entry.title, tabSite: destination.entry.origin } : {}) } : request;
  const allowed = await free(kind, req, seen, site, hook);
  signal?.throwIfAborted();
  // A skipped card still used the observed risk to get a decision. Keep
  // that observation bound to the element until dispatch.
  if (allowed) return acting && seen?.binding ? { binding: seen.binding } : undefined;
  if (hook) throw new Error(seen?.missing ?? outsideHook(hook, kind)); // nobody is there to ask
  const address = kind === 'open' ? request.url : kind === 'routine' ? request.startUrl : '';
  const addresses = kind === 'tool' ? request.addresses : null;
  const previewLabel = request.tool?.startsWith('canvas_') ? 'Canvas changes' : addresses ? 'Grid content' : 'Presentation';
  const risks = addresses?.map(navigationRisk) ?? [];
  const linkRisk = (address && navigationRisk(address)) || (risks.includes('pay') ? 'pay' : risks.find(Boolean));
  const why = linkRisk ? RISK_SAYS[linkRisk] : '';
  const away = strays(seen, site);
  // With Full access on, a yes to a new website can cover it for the rest of the chat, so the card names it.
  const sites = sitesOf(kind, req, site, away);
  const widens = newSites(sites);
  if (acting && widens && !away.length && !frameId && !destination.attached) req.newSite = site;
  const ask = (kind === 'open' && why ? why + ' ' : '') + QUESTION[kind](req, seen) + (away.length ? ` It leads to ${away.map(hostOf).join(' and ')}.` : '');
  // What a click, typing, or tool would act on is outlined on the page for as long as the question is open.
  const toolPoint = !acting && request.pointTarget ? resolveFrameTarget({ target: request.pointTarget, frame: request.pointFrame }) : null;
  const pointTarget = acting ? routed.params?.target : toolPoint?.params?.target;
  const pointFrameId = destination?.frameId ?? toolPoint?.frameId ?? 0;
  const pointed = !!pointTarget;
  // A tool's outline never scrolls: click_at clicks fixed coordinates, so scrolling would move its target away.
  const point = (target) => page({ type: 'point', target, scroll: acting, expected: destination?.expected },
    { frameId: pointFrameId, tabId: destination?.tabId }).catch(() => {});
  if (pointed && !destination?.attached) point(pointTarget);

  let asked;
  let working = 'Working on it';

  return new Promise((resolve, reject) => {
    // A routine's card also collects what the run needs: a value for each blank, and whether to open the page it starts on.
    const routine = kind === 'routine';
    const blanks = routine
      ? (request.blanks ?? []).map((b) => h('label', {}, b.charAt(0).toUpperCase() + b.slice(1), h('input', { 'data-blank': b, value: request.defaults?.[b] ?? '', spellcheck: 'false', autocomplete: 'off' })))
      : [];
    const goFirst = routine && request.startUrl ? h('input', { type: 'checkbox', class: 'gofirst', checked: !linkRisk }) : null;
    const onEsc = (e) => {
      if (e.key !== 'Escape') return;
      if (document.getElementById('slash-menu') && !document.getElementById('slash-menu').hidden) return;
      e.preventDefault();
      settle(false);
    };
    let settled = false;
    let unwatch;
    const abort = () => settle(false, null, signal.reason);
    const settle = (ok, choice = 'once', error = null) => {
      if (settled) return;
      settled = true;
      unwatch?.();
      signal?.removeEventListener('abort', abort);
      document.removeEventListener('keydown', onEsc);
      card.remove(); // the step's own line says what happened next
      if (pointed && !destination?.attached) point();
      if (error) return reject(error);
      if (state.trace) {
        traceStep(state.trace, { approval: ask, asked, allowed: ok, ...(ok ? { choice } : {}) });
        tracePhase(state.trace, { kind: 'tool', label: working });
      }
      if (!ok) return reject(new DeclinedError());
      if (acting && (pointed || request.tool === 'press_key') && !seen?.binding) return reject(new StaleTargetError());
      resolve(routine ? { values: Object.fromEntries(blanks.map((l) => [l.lastChild.dataset.blank, l.lastChild.value.trim()])), goFirst: !!goFirst?.checked } : acting && seen?.binding ? { binding: seen.binding } : undefined);
    };
    // A detached card can still have a queued click. Validate before writing
    // a lasting choice as well as before dispatching the action.
    const allow = async (choice, remember) => {
      if (settled) return;
      try {
        if (destination) await assertTarget(destination, signal);
        if (settled) return;
        if (remember) await remember();
        if (choice === 'chat' && widens) workOn(sites);
        settle(true, choice);
      } catch (error) {
        settle(false, null, error);
      }
    };
    // A skill or a tool server can be allowed for this chat, or for good, so it stops asking.
    const skill = kind === 'skill';
    // A tool that says it can change or delete things is asked about every time.
    const keeps = (skill || kind === 'server') && !request.risky;
    const items = lasting(kind, req, seen, site);
    const forChat = () => (skill ? allowSkill(request.name, 'chat', request.grantPrint) : allowServer(request.serverId, 'chat'));
    const denyBtn = h('button', { type: 'button', class: 'deny', text: 'Decline', onclick: () => settle(false) });
    const buttons = h(
      'div',
      { class: 'buttons' },
      h('button', { type: 'button', class: 'allow', text: routine ? 'Run' : widens ? 'Allow with Full access' : keeps || items.length ? 'Allow once' : 'Allow',
        ...(widens ? { title: `For this chat, allow actions on ${sites.join(' and ')}, even to buy, send or delete.` } : {}), onclick: () => allow(widens ? 'chat' : 'once') }),
      widens && h('button', { type: 'button', class: 'ghost', text: 'Allow once', onclick: () => allow('once') }),
      keeps &&
        h('button', {
          type: 'button',
          class: 'chat',
          text: skill ? 'Allow for this chat' : `Allow ${request.serverName} for this chat`,
          title: 'No more questions about this in this conversation. New chat asks again.',
          onclick: () => allow('chat', forChat),
        }),
      // "Always" reuses the switches in Settings: trusted skills, and a server's "ask first".
      keeps &&
        h('button', {
          type: 'button',
          class: 'always',
          text: skill ? 'Always allow this skill' : `Always allow ${request.serverName}`,
          title: 'Never ask about this again. Undo it in Settings.',
          onclick: () => allow('always', async () => {
            await forChat();
            if (skill) await allowSkill(request.name, 'always', request.grantPrint);
            else await allowServer(request.serverId, 'always');
          }),
        }),
      items.length > 0 &&
        h('button', {
          type: 'button',
          class: 'always',
          text: 'Always allow ' + (items.length > 1 ? `opening these ${items.length} sites` : items[0].label), // only opening can name several
          title: (acting ? 'Covers any button with these words on this site, in any chat.' : 'Never ask about this again, in any chat.') + ' Undo it in Settings.',
          onclick: () => allow('always', () => allowAlways(items)),
        }),
      // For everyday clicks and typing, the user can stop being asked on this one site.
      acting &&
        !state.fullAccess &&
        !seen?.risk &&
        !!site &&
        h('button', {
          type: 'button',
          class: 'always',
          text: `Don’t ask again on ${hostOf(site)}`,
          title: 'Clicks and typing on this site will go ahead without a question. Buying, sending and deleting still ask. Undo this in Settings.',
          onclick: () => allow('site', () => trustSite(site)),
        }),
      denyBtn,
    );
    const risk = linkRisk || seen?.risk || request.risk || (kind === 'load' ? 'load' : '') || (request.risky ? 'risky' : '');
    const card = append(
      h(
        'div',
        { class: 'approval glow', role: 'region', 'aria-label': risk ? 'High-risk approval required' : 'Approval required', tabindex: '-1', ...(risk ? { 'data-risk': risk } : {}) },
        h('div', { class: 'ask' }, risk ? icon('shield', 'small risk-icon') : null, ask),
        kind === 'tool' && request.detail && !addresses && h('div', { class: 'search-detail', text: request.detail }),
        (addresses || (kind === 'tool' && Array.isArray(request.preview))) && h('div', { class: 'view-plan' },
          addresses && h('ol', {}, addresses.map((url, index) => h('li', {},
            risks[index] && h('strong', { text: RISK_SAYS[risks[index]] }),
            h('bdi', { text: url })))),
          request.detail && h('span', { text: request.detail }),
          request.preview?.length > 0 && h('div', { class: 'view-preview', tabindex: 0, role: 'region', 'aria-label': previewLabel },
            h('b', { text: previewLabel }), request.preview.map(text => h('div', { text, dir: 'auto' })))),
        routine && h('div', { class: 'more', text: 'It clicks and types without asking each time, but still asks before buying, sending or deleting.' }),
        // What leaves the browser is always shown. For a click or typing the sentence above says it all.
        kind === 'server' && h('pre', { text: JSON.stringify(request.params ?? {}, null, 2) }),
        kind === 'open' && h('pre', { text: address }),
        blanks.length ? h('div', { class: 'blanks' }, blanks) : null,
        goFirst && h('label', { class: 'switch' }, goFirst, h('span', {}, h('b', { text: `Open ${shortAddress(request.startUrl)} first` }), h('small', { text: why ? why + ' Leave unchecked to run on the current page.' : 'That is the page this routine starts on.' }))),
        goFirst && linkRisk && h('pre', { text: address }),
        buttons,
      ),
      true,
    );
    // This timestamp is taken after the card is in the document, so it measures only time the person could actually spend answering it.
    asked = state.trace ? Date.now() - Date.parse(state.trace.startedAt) : undefined;
    // The live caption names the thing once the answer is in: "Clicking “Load slowly”".
    const quoted = ask.match(/“[^”]{1,40}”/)?.[0];
    const was = currentTracePhase(state.trace)?.label;
    working = was ? `${was}${quoted ? ` ${quoted}` : ''}` : 'Working on it';
    if (state.trace) tracePhase(state.trace, { kind: 'wait', label: 'Waiting for you', at: asked });
    document.addEventListener('keydown', onEsc);
    signal?.addEventListener('abort', abort, { once: true });
    if (destination) {
      const cancel = (error) => settle(false, null, error);
      unwatch = watchTarget(destination, cancel);
      // Catch a detach or navigation during inspection, before the listeners existed.
      assertTarget(destination, signal).catch(cancel);
    }
    for (const l of blanks) l.lastChild.addEventListener('keydown', (e) => e.key === 'Enter' && !composing(e) && (e.preventDefault(), allow('once')));
    if (blanks[0]) {
      blanks[0].lastChild.focus();
      blanks[0].lastChild.select();
    } else if (risk) {
      denyBtn.focus();
    } else {
      card.focus();
    }
  });
}
