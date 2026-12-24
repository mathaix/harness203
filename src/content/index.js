// harness203 content script: answers the panel. Bundled by build.mjs into extension/content.js.
import { approvalFingerprint, deepActiveElement, deepClosest, deepElementFromPoint, deepText, describe, hasCrossOriginFrames, hitCheck, human, isFrame, isOwnUi, kindOf, norm, opaqueFrame, queryAllDeep, queryDeep, ref, resolve, riskOf, sayingOf, shown } from './dom.js';
import { watchPageHooks, refreshStyles, undoRun, undoVisit, styleDraft, keptStyle, styleStatus } from './style-hooks.js';
import { journal, peeking, quietly, setPeek } from './edits.js';
import { clearAreaSelect, mark, selectionOnScreen, startAreaSelect } from './area-select.js';
import { isRecording, startRecording, stopRecording } from './recorder.js';
import { runTool, settle } from './tools.js';
import { clip } from '../lib.js';

import { briefAndOffer } from './pageindex.js';

const safely = (fn) => {
  try {
    return fn();
  } catch {
    return '';
  }
};

const isTop = window === window.top;
let unpoint = null;

const APPROVAL_CHANGED = 'The page changed after you were asked, so nothing was done. Read the page again.';
const randomId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const documentId = randomId();
const approvalBindings = new Map();
const approvalElement = (target) => (target ? resolve(target) : deepActiveElement());
const approvalFacts = (el, options) => {
  const root = el === el.ownerDocument?.body || el === el.ownerDocument?.documentElement;
  if (root) return approvalFingerprint({ tag: el.tagName, root: true });
  const link = deepClosest(el, 'a[href]');
  const submitter = deepClosest(el, 'button, input[type="submit"], input[type="image"]');
  const form = el.form || submitter?.form || deepClosest(el, 'form');
  const formAction = submitter?.getAttribute('formaction');
  const label = [el.getAttribute('aria-label'), [...(el.labels || [])].map((l) => l.textContent).join(' '), el.getAttribute('placeholder'), el.getAttribute('alt'), el.getAttribute('title'), deepText(el)]
    .map((s) => norm(s || ''))
    .filter(Boolean)
    .join('\n');
  return approvalFingerprint({
    tag: el.tagName,
    type: el.type || '',
    role: el.getAttribute('role') || '',
    label,
    href: link?.href || '',
    action: formAction ? safely(() => new URL(formAction, el.ownerDocument?.baseURI || document.baseURI).href) || formAction : form?.action || '',
    risk: riskOf(el, options),
    opaque: opaqueFrame(el),
  });
};
// The addresses this click or key could open: a link, or where a form is sent. Pages can move by script too,
// so whoever must stay on a site also checks where it is afterwards. One that cannot be read is given as '', which no
// site matches. A form's own fields can hide its methods (a field named getAttribute), so those come from the prototype.
const attr = (el, name) => el && Element.prototype.getAttribute.call(el, name);
const XLINK = 'http://www.w3.org/1999/xlink';
const leadsOf = (target, { typing, press_enter, activates }) => {
  if (typing && !press_enter && !activates) return [];
  // A click on a label also presses the control it names.
  const to = [target, deepClosest(target, 'label')?.control].filter(Boolean).flatMap((el) => {
    const link = deepClosest(el, 'a, area'); // a link inside a drawing can keep its address in xlink:href
    let button = deepClosest(el, 'button, input[type="submit"], input[type="image"]');
    const form = (button ? !['button', 'reset'].includes(button.type) : press_enter) && (button?.form ?? el.form ?? deepClosest(el, 'form'));
    // Enter in a field presses the form's first submit button, which can send the form somewhere of its own.
    if (form) button ??= [...Node.prototype.getRootNode.call(form).querySelectorAll('button, input')].find((b) => b.form === form && ['submit', 'image'].includes(b.type) && !b.disabled);
    return [attr(link, 'href'), link?.getAttributeNS(XLINK, 'href'),
      form && (attr(button, 'formaction') || attr(form, 'action'))];
  });
  const addresses = to.filter(Boolean).map((address) => safely(() => new URL(address, target.baseURI).href) ?? '').filter((address) => !address || /^https?:/.test(address));
  // A click on an embedded frame acts on whatever site it shows by now.
  return opaqueFrame(target) ? [...addresses, ''] : addresses;
};
const bindApproval = (el, options) => {
  const token = randomId();
  approvalBindings.set(token, { ref: new WeakRef(el), fingerprint: approvalFacts(el, options), options });
  while (approvalBindings.size > 50) {
    const oldest = approvalBindings.keys().next().value;
    approvalBindings.delete(oldest);
  }
  return { documentId, token };
};
const useApprovalBinding = (binding, target) => {
  const held = binding?.documentId === documentId ? approvalBindings.get(binding.token) : null;
  if (held) {
    approvalBindings.delete(binding.token);
  }
  const el = held?.ref.deref();
  let current = null;
  try {
    current = approvalElement(target);
  } catch {}
  // A framework may redraw the same control as a new element. That is the control the card described
  // only if the selector names exactly one element and every fact on the card is unchanged.
  const same = el?.isConnected && current === el;
  const redrawn = !same && current && typeof target === 'string' && !/^e\d+$/.test(target.trim()) && queryAllDeep(document, target).length === 1;
  if (!held || !(same || redrawn) || approvalFacts(current, held.options) !== held.fingerprint) throw new Error(APPROVAL_CHANGED);
};

const HANDLERS = {
  ping: ({ brief: wanted } = {}) => ({
    documentId,
    url: location.href,
    origin: location.origin,
    title: document.title,
    status: performance.getEntriesByType('navigation')[0]?.responseStatus ?? 0,
    isTop,
    ...(wanted
      ? {
          ...(safely(briefAndOffer) || { brief: '', offer: { rows: 0, chars: 0 } }),
          has: { video: queryAllDeep(document, 'video').some((v) => shown(v) && v.clientWidth >= 200) },
          hasCrossOriginFrames: isTop && safely(hasCrossOriginFrames) === true,
        }
      : {}),
  }),
  // The page's own colours and typeface, for a panel set to match the page.
  theme: () => {
    if (!isTop) return {};
    const clear = (c) => !c || c === 'transparent' || /^rgba\(.*, 0\)$/.test(c);
    const css = (el) => el && getComputedStyle(el);
    const first = (sel) => [...document.querySelectorAll(sel)].slice(0, 200).find(shown);
    const fills = (sel) => [...new Set([...document.querySelectorAll(sel)].slice(0, 200).filter(shown).map((el) => css(el).backgroundColor).filter((c) => !clear(c)))].slice(0, 4);
    const bg = [document.body, document.documentElement].map((el) => css(el)?.backgroundColor).find((c) => !clear(c)) ?? 'rgb(255, 255, 255)';
    const body = document.body ?? document.documentElement;
    // What people read on the page says more about its look than the body element does.
    const para = [...document.querySelectorAll('main p, article p, p')].slice(0, 200).find((el) => shown(el) && el.textContent.trim().length > 40);
    const head = first('main h1, article h1, h1, h2');
    // The colour the site declares for itself, as the browser understands it.
    const declared = document.querySelector('meta[name="theme-color"]')?.content;
    let named = '';
    if (declared && CSS.supports('color', declared)) {
      quietly(() => {
        const probe = document.createElement('i');
        probe.style.color = declared;
        document.documentElement.append(probe);
        named = css(probe).color;
        probe.remove();
      });
    }
    const link = first('main p a[href], article p a[href], p a[href]') ?? first('a[href]');
    return {
      bg,
      texts: [para, head, body].map((el) => css(el)?.color),
      font: css(para ?? body).fontFamily,
      accents: [clear(named) ? '' : named, ...fills('button, [role="button"], input[type="submit"], a[class*="btn" i], a[class*="button" i]'), ...fills('header, [role="banner"], nav, [bgcolor]'), css(link)?.color],
    };
  },
  // After a click or typing: give the page a moment to finish reacting.
  settle: async () => ({ waited: await settle() }),
  tool: ({ name, args, allow, hook }) => runTool(name, args, allow, hook),
  // Locate an element and verify nothing covers it before sending a real mouse/keyboard action.
  // Never clears the field here, so a failed attach never erases the user's text.
  locate: ({ target, focus, typing, press_enter, scroll = true, point } = {}) => {
    const el = resolve(target);
    setPeek(false);
    // Instant, whatever the page's CSS scroll-behavior says: a smooth scroll is still moving when we measure the target.
    if (scroll) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    if (focus) el.focus?.();
    const hit = hitCheck(el, point);
    return {
      ...hit,
      tag: el.tagName,
      type: el.type || '',
      isContentEditable: !!el.isContentEditable,
      prevValue: el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? el.value : el.isContentEditable ? el.textContent : null,
      ref: ref(el),
      label: human(el),
      risk: riskOf(el, { typing, press_enter }),
      desc: describe(el, clip(norm(deepText(el)), 60)),
      origin: location.origin,
      host: location.host,
      url: location.href,
    };
  },
  // Select all existing text in a field right after CDP attaches so typing replaces it cleanly;
  // or restore the previous value if real typing fails.
  'field:select': ({ target } = {}) => {
    const el = resolve(target);
    el.focus?.();
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.select?.();
    } else if (el.isContentEditable) {
      el.ownerDocument?.defaultView?.getSelection()?.selectAllChildren(el);
    }
    return {};
  },
  'field:restore': ({ target, value } = {}) => {
    const el = resolve(target);
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const win = el.ownerDocument?.defaultView || window;
      const proto = el.tagName === 'INPUT' ? win.HTMLInputElement.prototype : win.HTMLTextAreaElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, String(value ?? ''));
    } else if (el.isContentEditable) {
      el.textContent = String(value ?? '');
    }
    return {};
  },
  // Check what sits at viewport (x, y) in the top frame (used by click_at to name the target,
  // detect buying/sending/deleting risk, outline it while asking, and warn about cross-origin iframes).
  pointInfo: ({ x, y } = {}) => {
    const el = deepElementFromPoint(Number(x), Number(y), document);
    // Our outline marks ignore the pointer, so this is only true over controls of ours that take clicks, such as the
    // area box. A click there would act on harness203 itself, so it is refused rather than described as nothing.
    if (isOwnUi(el)) return { own: 'That point is on harness203’s own controls, not on the page. Nothing was done.' };
    if (!el) return { label: '', risk: '', ref: '', iframeOrigin: '', iframeHost: '' };
    const label = el === document.body || el === document.documentElement ? '' : human(el);
    const risk = riskOf(el, { typing: false });
    const targetRef = label ? ref(el) : '';
    const unread = isFrame(el);
    if (el.tagName === 'IFRAME') {
      try {
        const u = new URL(el.getAttribute('src') || '', el.ownerDocument.baseURI);
        return { label, risk, ref: targetRef, iframeOrigin: u.origin, iframeHost: u.host, unread };
      } catch {
        return { label, risk, ref: targetRef, iframeOrigin: '', iframeHost: '', unread };
      }
    }
    return { label, risk, ref: targetRef, iframeOrigin: '', iframeHost: '', unread };
  },
  // What an element is, in plain words, for an approval question.
  describe: ({ target, typing, press_enter, activates }) => {
    let el;
    try {
      const options = { typing, press_enter, activates };
      el = approvalElement(target);
      return { text: human(el), risk: riskOf(el, options), leads: leadsOf(el, options), binding: bindApproval(el, options), origin: location.origin, url: location.href };
    } catch (error) {
      return { text: 'something on this page', origin: location.origin, url: location.href, ...(!el && { missing: error.message }) };
    }
  },
  // While the user is asked about a click or typing, what it would act on is outlined on the
  // page. With no target, the outline is taken away.
  point: ({ target, scroll = true } = {}) => {
    unpoint?.();
    unpoint = null;
    if (!target) return {};
    try {
      const el = resolve(target);
      if (scroll) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      unpoint = mark([el]);
    } catch {
      // nothing to outline
    }
    return {};
  },
  // For a routine run: find what a saved step names, by what it is and what it says.
  // The selector from the recording is tried first, and only trusted if it still fits.
  'routine:find': async ({ kind, saying, selector }) => {
    const fits = (el) => !isOwnUi(el) && shown(el) && kindOf(el) === kind && sayingOf(el) === saying;
    const look = () => {
      if (selector) {
        try {
          const el = queryDeep(document, selector);
          if (el && fits(el)) return el;
        } catch {}
      }
      if (!saying) return null; // "a button" could be any button
      for (const el of queryAllDeep(document.body, 'a, button, input, select, textarea, label, summary, [role], [contenteditable], h1, h2, h3, h4, h5, h6, li, td, th, img, p, span, div')) if (fits(el)) return el;
      return null;
    };
    for (const until = Date.now() + 4000; ; await new Promise((r) => setTimeout(r, 200))) {
      const el = look();
      if (el) return { target: ref(el) };
      if (Date.now() > until) return { missing: true };
    }
  },
  'rec:start': () => (isTop && startRecording(), {}),
  'rec:stop': () => (stopRecording(), {}),
  'areaSelect:start': ({ skills }) => (isTop && startAreaSelect(skills), {}),
  'areaSelect:clear': () => (clearAreaSelect(), {}),
  'areaSelect:place': async () => ({ place: await selectionOnScreen() }),
  peek: ({ on }) => (setPeek(on), { peeking }),
  reset: () => ({ undone: undoVisit() }),
  'hook:undo': ({ run }) => (undoRun(run), {}),
  'styles:draft': () => ({ ...styleDraft(), expected: { documentId, url: location.href } }),
  'styles:kept': keptStyle,
  'styles:refresh': async () => { await refreshStyles(); return {}; },
  status: () => ({
    recording: isRecording(),
    edits: journal.length,
    ...styleStatus(),
    peeking,
  }),
};

const MOVED = 'This tab is no longer on the site it was attached on.';

// The script can arrive twice: once with the page, and again when the panel adds it to a
// page that was open before harness203 was installed or reloaded. Only the first one answers.
if (!window.__harness203Loaded) {
  window.__harness203Loaded = true;
  if (isTop) globalThis.__harness203DocumentLoaded = watchPageHooks(documentId);
  chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
    const fn = msg && HANDLERS[msg.type];
    if (!fn) return;
    (async () => {
      try {
        // A read of an attached tab names the site the user attached. The page checks it here,
        // at the moment of reading, so a tab that just moved to another site never answers.
        if (msg.expectOrigin && location.origin !== msg.expectOrigin) throw new Error(MOVED);
        // A reload changes documentId. A same-document route change only changes the URL.
        // An old outline still needs clearing after a route change in the same document.
        const clearing = msg.type === 'point' && !msg.target;
        if (msg.expected && (msg.expected.documentId !== documentId || (!clearing && msg.expected.url !== location.href))) {
          respond({ ok: false, stale: true, error: APPROVAL_CHANGED });
          return;
        }
        if (msg.binding && (msg.type === 'tool' || msg.type === 'locate')) useApprovalBinding(msg.binding, msg.type === 'tool' ? msg.args?.target : msg.target);
        const r = await fn(msg);
        respond({ ok: true, ...r });
      } catch (e) {
        respond({ ok: false, stale: e?.message === APPROVAL_CHANGED, error: String(e?.message || e) });
      }
    })();
    return true;
  });
}
