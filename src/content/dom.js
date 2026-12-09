// Reading the page: element references, and describing elements to the model and to the user.
import { clip } from '../lib.js';

export const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'HEAD', 'BR', 'HR', 'WBR', 'HARNESS203-UI']);
const KEEP = new Set([
  'A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IMG', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'NAV', 'MAIN', 'HEADER',
  'FOOTER', 'SECTION', 'ARTICLE', 'ASIDE', 'FORM', 'TABLE', 'TR', 'UL', 'OL', 'LI', 'LABEL', 'SUMMARY', 'DIALOG',
  'VIDEO', 'AUDIO', 'IFRAME', 'CANVAS', 'svg', 'P', 'PRE', 'BLOCKQUOTE', 'FIGURE',
]);
export const OPAQUE = new Set(['svg', 'CANVAS', 'IFRAME', 'VIDEO', 'AUDIO', 'SELECT', 'TEXTAREA']);
const LEAF_BREAK =
  'a,button,input,select,textarea,img,video,audio,iframe,canvas,svg,table,ul,ol,li,p,div,section,article,aside,nav,main,header,footer,h1,h2,h3,h4,h5,h6,form,label,pre,blockquote,figure,details,dl';

export const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

export const isOwnUi = (el) => !!el?.closest?.('harness203-ui');
export const isOwn = isOwnUi;
// A display:contents element has no box of its own, so checkVisibility says no, yet what is inside it shows.
export const shown = (el) => !el.checkVisibility || el.checkVisibility({ visibilityProperty: true }) || getComputedStyle(el).display === 'contents';

export function hash(str) {
  let x = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    x ^= str.charCodeAt(i);
    x = Math.imul(x, 0x01000193);
  }
  return (x >>> 0).toString(16) + '-' + str.length.toString(16);
}

export async function send(msg) {
  try {
    return await chrome.runtime.sendMessage(msg);
  } catch {
    return undefined; // nobody listening, or the extension was reloaded
  }
}

// ───────────────────────── element references ─────────────────────────
// References live in memory only, so reading a page never changes it.

let refSeq = 0;
const refOf = new WeakMap();
const elOf = new Map();
const refCleanup = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry((key) => elOf.delete(key)) : null;

export function ref(el) {
  let r = refOf.get(el);
  if (!r) {
    r = 'e' + ++refSeq;
    refOf.set(el, r);
    elOf.set(r, new WeakRef(el));
    refCleanup?.register(el, r);
  }
  return r;
}

export function resolve(target) {
  const t = typeof target === 'string' ? target.trim() : '';
  if (!t) throw new Error('target is required: an element reference like e12, or a CSS selector.');
  let el;
  if (/^e\d+$/.test(t)) {
    el = elOf.get(t)?.deref();
    if (!el || !el.isConnected) throw new Error(`Element ${t} is no longer on the page. Call read_page or query again.`);
  } else {
    try {
      el = document.querySelector(t);
    } catch {
      throw new Error(`"${t}" is not a valid CSS selector.`);
    }
    if (!el) throw new Error(`No element matches "${t}".`);
  }
  if (isOwnUi(el)) throw new Error('That element belongs to harness203 itself.');
  return el;
}

// ───────────────────────── reading ─────────────────────────

function directText(el) {
  let s = '';
  for (const n of el.childNodes) if (n.nodeType === 3) s += n.nodeValue;
  return norm(s);
}

function attrs(el) {
  const out = [];
  const add = (k, v) => v != null && v !== '' && out.push(`${k}="${clip(norm(String(v)), 90)}"`);
  const tag = el.tagName;
  if (el.id) add('id', el.id);
  add('role', el.getAttribute('role'));
  add('aria-label', el.getAttribute('aria-label'));
  if (tag === 'A') add('href', el.getAttribute('href'));
  if (tag === 'IMG') add('alt', el.getAttribute('alt') ?? '');
  if (tag === 'IFRAME') add('src', el.getAttribute('src'));
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
    add('type', el.getAttribute('type'));
    add('name', el.getAttribute('name'));
    add('placeholder', el.getAttribute('placeholder'));
    if (tag !== 'BUTTON' && el.type !== 'password') add('value', el.value);
    if (el.checked) out.push('checked');
    if (el.disabled) out.push('disabled');
  }
  return out.join(' ');
}

export function describe(el, text) {
  const a = attrs(el);
  return `[${ref(el)}] ${el.tagName.toLowerCase()}${a ? ' ' + a : ''}${text ? ' "' + text + '"' : ''}`;
}

// How an element is described to the user: by what it is and what it says,
// never by a reference or a selector.
const KIND = {
  H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', H5: 'heading', H6: 'heading',
  P: 'paragraph', A: 'link', BUTTON: 'button', IMG: 'image', UL: 'list', OL: 'list', LI: 'list item',
  TABLE: 'table', TR: 'table row', TD: 'table cell', TH: 'table cell', TEXTAREA: 'text box', SELECT: 'menu',
  FORM: 'form', NAV: 'navigation', HEADER: 'header', FOOTER: 'footer', MAIN: 'main content', ARTICLE: 'article',
  ASIDE: 'sidebar', VIDEO: 'video', IFRAME: 'embedded frame', CANVAS: 'canvas', svg: 'graphic', LABEL: 'label',
  SPAN: 'text', BLOCKQUOTE: 'quote', PRE: 'code block', FIGURE: 'figure',
};

export function kindOf(el) {
  if (el.tagName === 'INPUT') return ['checkbox', 'radio'].includes(el.type) ? 'checkbox' : ['button', 'submit', 'reset'].includes(el.type) ? 'button' : 'field';
  return KIND[el.tagName] || (el.getAttribute('role') === 'button' ? 'button' : 'section');
}

export function sayingOf(el) {
  const own = el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.getAttribute('placeholder') || el.getAttribute('alt') || el.getAttribute('title');
  const isField = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  if (own || isField || OPAQUE.has(el.tagName)) return clip(norm(own || ''), 40);
  // A larger area is known by its heading, when it has one.
  const title = el.children.length ? el.querySelector('h1, h2, h3, h4, h5, h6, legend, caption') : null;
  return clip(norm((title || el).textContent), 40);
}

export function human(el) {
  if (el === document.body || el === document.documentElement) return 'the page';
  const says = sayingOf(el);
  const kind = kindOf(el);
  return says ? `the ${kind} “${says}”` : `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}`;
}

// Does acting on this element look like spending money, deleting something or
// sending something? Judged by the words on it, so the user is always asked first.
const RISKS = [
  ['pay', /\b(buy|pay|purchase|checkout|check out|place (your |the |my )?order|order now|complete (your |the |my )?(order|purchase)|donate|subscribe|upgrade|book now|reserve|bid|transfer|withdraw)\b/i],
  ['delete', /\b(delete|remove|erase|discard|clear all|unsubscribe|deactivate|close (my |your )?account|cancel (my |your |the )?(order|subscription|booking|plan|membership))\b/i],
  ['send', /\b(send|submit|post|publish|reply|tweet|confirm|sign up|register|create (an |my )?account|invite)\b/i],
];
const PRIVATE = /card|cc-|cvv|cvc|iban|ssn|passport|security.?code/i;
const fillable = (f) => (f instanceof HTMLInputElement ? !['hidden', 'submit', 'button', 'reset', 'image', 'checkbox', 'radio'].includes(f.type) : f instanceof HTMLTextAreaElement || f instanceof HTMLSelectElement) && shown(f);
const bigForm = (form) => !!form && ([...form.elements].filter(fillable).length >= 2 || !!form.querySelector('input[type="password"]'));

export function riskOf(el, { typing, press_enter } = {}) {
  if (typing) {
    if (el.type === 'password' || PRIVATE.test(`${el.getAttribute('autocomplete') || ''} ${el.name || ''} ${el.id || ''}`)) return 'private';
    return press_enter && bigForm(el.form) ? 'send' : '';
  }
  const top = el.closest('button, a, [role="button"], input[type="submit"], input[type="button"], summary, label') ?? el;
  const text = norm(top.textContent);
  const words = `${text.length <= 60 ? text : ''} ${top.getAttribute('aria-label') || ''} ${top.value && typeof top.value === 'string' && top.tagName === 'INPUT' ? top.value : ''} ${top.getAttribute('title') || ''}`;
  for (const [risk, pattern] of RISKS) if (pattern.test(words)) return risk;
  const submits = (top instanceof HTMLButtonElement && top.type === 'submit') || (top instanceof HTMLInputElement && top.type === 'submit');
  return submits && bigForm(top.form) ? 'send' : '';
}

export function outline(root, budget) {
  const lines = [];
  let used = 0;
  let truncated = false;
  const rootIsLeaf = !root.querySelector(LEAF_BREAK);

  (function walk(el, depth) {
    if (truncated || SKIP.has(el.tagName)) return;
    if (el !== root && !shown(el)) return;
    const opaque = OPAQUE.has(el.tagName);
    const leaf = opaque || !el.querySelector(LEAF_BREAK);
    let text = opaque ? '' : leaf ? norm(el.textContent) : directText(el);
    text = clip(text, el === root && rootIsLeaf ? budget : 300);
    let childDepth = depth;
    if (text || KEEP.has(el.tagName) || el.hasAttribute('role') || el === root) {
      const line = '  '.repeat(depth) + describe(el, text);
      if (used + line.length > budget) {
        truncated = true;
        return;
      }
      lines.push(line);
      used += line.length + 1;
      childDepth = depth + 1;
    }
    if (!leaf) for (const c of el.children) walk(c, childDepth);
  })(root, 0);

  if (truncated)
    lines.push(`… cut off at ${budget} characters. Call read_page with root set to one section's reference to read further.`);
  return lines.join('\n');
}

export function cssPath(el) {
  const parts = [];
  for (let n = el; n && n.nodeType === 1 && n !== document.documentElement; n = n.parentElement) {
    if (n.id && /^[A-Za-z][\w-]*$/.test(n.id) && !/\d{4,}/.test(n.id) && document.querySelectorAll('#' + CSS.escape(n.id)).length === 1) {
      parts.unshift('#' + CSS.escape(n.id));
      break;
    }
    if (n === document.body) {
      parts.unshift('body');
      break;
    }
    let i = 1;
    for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
    parts.unshift(`${n.tagName.toLowerCase()}:nth-of-type(${i})`);
  }
  return parts.join(' > ');
}
