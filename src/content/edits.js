// Changes harness203 makes to a page: cleaning model-written HTML, and the journal that undoes them.
import { h } from '../lib.js';
import { PIXEL_FILTER, PIXEL_SVG } from '../pixel-filter.js';
import DOMPurify from 'dompurify';
import { attributeAddresses, cssAddresses, leadsTo } from './loads.js';

// ───────────────────────── sanitizing model-written HTML ─────────────────────────
// Anything the model writes may have been steered by the page it read, so it
// is untrusted. DOMPurify removes scripts, event handlers and script URLs;
// on top of that, forms cannot post anywhere and pages cannot be redirected.
// Scripts are not the only way out: an image or a style that loads from another
// website can carry the page's content away in its address. Those are found
// (loads.js) and held back until the user allows the website by name.

const PURIFY = {
  FORCE_BODY: true,
  FORBID_TAGS: ['base', 'meta', 'link', 'iframe', 'object', 'embed'],
  FORBID_ATTR: ['action', 'formaction', 'ping', 'srcdoc'],
};

// Two passes, on purpose. Chrome registers an inline event handler at the
// moment HTML is parsed, and removing the attribute afterwards from an
// extension's isolated world does not unregister it: a cleaned node would
// still fire its onerror once it reached the page. So the dirty HTML is
// only ever reduced to a clean string, and the nodes that reach the page
// are parsed from that string, which never contained a handler.
function clean(html) {
  const text = DOMPurify.sanitize(String(html ?? '').slice(0, 200_000), PURIFY);
  return new DOMParser().parseFromString('<body>' + text, 'text/html').body;
}

const fragmentOf = (body) => {
  const frag = document.createDocumentFragment();
  frag.append(...body.childNodes);
  return frag;
};

// The other websites these addresses lead to. Empty when they all stay on this one.
const outside = (addresses) => [...new Set(addresses.map((a) => leadsTo(a, document.baseURI, location.origin)).filter(Boolean))];

// Check the source first, then the rules Chrome parsed in a detached sheet.
// The source check is required even when Chrome drops a rule such as @import.
// Never attach this sheet or apply a declaration to a live element to parse it.
export function cssLoads(css, localOnly = false) {
  const addresses = cssAddresses(css);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  for (const rule of sheet.cssRules) addresses.push(...cssAddresses(rule.cssText));
  if (localOnly && addresses.length) throw new Error('Automatic styles cannot load other resources.');
  return outside(addresses);
}

export function attributeLoads(el, name, value) {
  const addresses = attributeAddresses(el.localName, name, value, el.namespaceURI === 'http://www.w3.org/2000/svg');
  if (name.toLowerCase() === 'style') {
    const style = document.createElement('span').style;
    style.cssText = value;
    addresses.push(...cssAddresses(style.cssText));
  }
  return outside(addresses);
}

// The other websites the cleaned HTML would fetch from. With `strip`, whatever would
// fetch from one is taken out instead.
function htmlLoads(body, strip) {
  const found = new Set();
  const hit = (sites, drop) => {
    if (strip && sites.length) drop();
    else for (const s of sites) found.add(s);
  };
  for (const el of body.querySelectorAll('*')) {
    if (el.localName === 'style') hit(cssLoads(el.textContent), () => el.remove());
    if (el.isConnected) for (const a of [...el.attributes]) hit(attributeLoads(el, a.name, a.value), () => el.removeAttribute(a.name));
  }
  return [...found];
}

// Model-written HTML, cleaned: the other websites it would load from, and `frag()`, which makes
// the nodes to put on the page. The caller must not call it while `outside` holds a website the
// user has not allowed: Chrome fetches a picture as soon as its node belongs to the page's
// document, even one that is never shown.
export function sanitize(html) {
  const body = clean(html);
  const outside = htmlLoads(body, false);
  return { frag: () => fragmentOf(body), outside };
}

// What is left of `sites` once the websites the user allowed are taken out, in the shape
// a tool answers with to say "ask first". Null when nothing is left.
export function heldBack(sites, allow) {
  const more = sites.filter((s) => !allow.includes(s));
  return more.length ? { outside: more } : null;
}

// Style and script elements take text as code, so they are never written into; neither
// are the elements that can send the whole page elsewhere.
export const writable = (el) => !el?.closest?.('style, script, template') && !['meta', 'base'].includes(el?.localName);

export function attributeAllowed(el, name, value) {
  const n = String(name).toLowerCase();
  if (n.startsWith('on') || PURIFY.FORBID_ATTR.includes(n) || !writable(el)) return false;
  if (value == null) return true;
  return DOMPurify.isValidAttribute(el.tagName.toLowerCase(), n, String(value));
}

// ───────────────────────── undo journal and peek ─────────────────────────

export const journal = [];
export let peeking = false;
export let muted = 0; // > 0 while harness203 itself is changing the page

export function quietly(fn) {
  muted++;
  try {
    return fn();
  } finally {
    setTimeout(() => muted--, 0);
  }
}

export function record(entry) {
  journal.push(entry);
}

export function setPeek(on) {
  on = !!on;
  if (on === peeking) return;
  peeking = on;
  quietly(() => {
    if (on) for (let i = journal.length - 1; i >= 0; i--) try { journal[i].undo(); } catch {}
    else for (const e of journal) try { e.redo(); } catch {}
  });
}

export function resetEdits() {
  quietly(() => {
    if (!peeking) for (let i = journal.length - 1; i >= 0; i--) try { journal[i].undo(); } catch {}
  });
  const n = journal.length;
  journal.length = 0;
  peeking = false;
  return n;
}

// Some sites rebuild their <head> as they start or change route, and our styles go with it.
// Put them back, a few times for each path: a site that removes them every time wins.
const RESTORES = 5;
let restores = 0;
let restoredOn = '';
let watcher;

function watchStyles() {
  watcher ??= new MutationObserver(restoreStyles);
  watcher.disconnect(); // the head may be a new one
  for (const el of [document, document.documentElement, document.head]) if (el) watcher.observe(el, { childList: true });
}

function restoreStyles() {
  if (!journal.some((e) => e.css)) return watcher.disconnect();
  watchStyles();
  if (peeking || !document.documentElement) return;
  if (restoredOn !== location.pathname) {
    restoredOn = location.pathname;
    restores = 0;
  }
  const lost = journal.filter((e) => e.css && !e.live());
  if (!lost.length || restores >= RESTORES) return;
  restores++;
  quietly(() => lost.forEach((e) => e.redo()));
}

// Resolve only a complete filter declaration in the parsed sheet. Never
// substitute into raw CSS, where a token could be part of a resource load.
function attachFilter(sheet, id) {
  let used = false;
  for (const rule of sheet.cssRules) {
    if (rule.style?.getPropertyValue('filter').trim() === PIXEL_FILTER) {
      rule.style.setProperty('filter', 'url(#' + id + ')', rule.style.getPropertyPriority('filter'));
      used = true;
    }
    if (rule.cssRules && attachFilter(rule, id)) used = true;
  }
  return used;
}

// Keep the original text in the isolated world. A page can change a style
// node, so neither saving nor redoing an edit should read back its contents.
export function recordStyle(css, revision, path, hook) {
  return quietly(() => {
    const style = h('style', { 'data-harness203': 'css' });
    let svg;
    const undo = () => { style.remove(); svg?.remove(); };
    const redo = () => {
      undo();
      svg = undefined;
      style.textContent = css;
      const root = document.head || document.documentElement;
      root.append(style);
      if (style.sheet && css.includes(PIXEL_FILTER)) {
        try {
          const id = 'h203-' + crypto.randomUUID();
          if (attachFilter(style.sheet, id)) {
            svg = clean(PIXEL_SVG).querySelector('svg');
            svg.querySelector('filter').id = id;
            // Chrome resolves the URL in a hidden head but renders no effect.
            // Keep the zero-sized definitions outside the page's content.
            document.documentElement.append(svg);
          }
        } catch (error) {
          undo();
          throw error;
        }
      }
    };
    redo();
    let rules = 0;
    try { rules = style.sheet?.cssRules.length ?? 0; } catch {}
    if (!rules) {
      undo();
      throw new Error('That CSS did not parse into any rules, so nothing was added. Send plain CSS, for example: body { background: black; }');
    }
    if (peeking) undo();
    // Ownership comes from the panel envelope, never the model's CSS or
    // page-visible attributes. Preserve all sheets from this run and replace
    // older runs only after the first new sheet has parsed successfully.
    if (hook) {
      for (let i = journal.length - 1; i >= 0; i--) {
        const prior = journal[i].hook;
        if (prior && prior.id === hook.id && prior.run !== hook.run) {
          journal[i].undo();
          journal.splice(i, 1);
        }
      }
    }
    record({ css, revision, path, hook, live: () => style.isConnected && (!svg || svg.isConnected), undo, redo });
    watchStyles();
    return rules;
  });
}
