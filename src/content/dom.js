// Reading the page: element references, and describing elements to the model and to the user.
import { clip } from '../lib.js';

// SVG elements report tagName in lowercase, so include lowercase script and style too. Our own interface is not listed here: it is known by identity (isOwnUi, HOSTS).
export const SKIP = new Set(['SCRIPT', 'STYLE', 'script', 'style', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'HEAD', 'BR', 'HR', 'WBR']);
const KEEP = new Set([
  'A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IMG', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'NAV', 'MAIN', 'HEADER',
  'FOOTER', 'SECTION', 'ARTICLE', 'ASIDE', 'FORM', 'TABLE', 'TR', 'UL', 'OL', 'LI', 'LABEL', 'SUMMARY', 'DIALOG',
  'VIDEO', 'AUDIO', 'IFRAME', 'CANVAS', 'svg', 'P', 'PRE', 'BLOCKQUOTE', 'FIGURE',
]);
export const OPAQUE = new Set(['svg', 'CANVAS', 'IFRAME', 'VIDEO', 'AUDIO', 'SELECT', 'TEXTAREA']);
const LEAF_BREAK =
  'a,button,input,select,textarea,img,video,audio,iframe,canvas,svg,table,ul,ol,li,p,div,section,article,aside,nav,main,header,footer,h1,h2,h3,h4,h5,h6,form,label,pre,blockquote,figure,details,dl';

export const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

// Realm-safe helpers: elements inside same-origin iframes come from another window's
// constructors, so tagName and ownerDocument checks work everywhere instanceof would not.
export const viewOf = (el) => el?.ownerDocument?.defaultView || window;
export const isInput = (el) => el?.tagName === 'INPUT';
export const isTextArea = (el) => el?.tagName === 'TEXTAREA';
export const isSelect = (el) => el?.tagName === 'SELECT';
export const isField = (el) => isInput(el) || isTextArea(el) || isSelect(el);
export const isButton = (el) => el?.tagName === 'BUTTON';

// Shadow roots are part of the page as the user sees it. chrome.dom reaches closed ones too.
export function shadowOf(el) {
  if (!el || el.nodeType !== 1) return null;
  if (el.shadowRoot) return el.shadowRoot;
  const win = viewOf(el);
  // chrome.dom throws for anything that is not an HTML element, such as part of a drawing.
  if (!(el instanceof win.HTMLElement)) return null;
  try {
    return globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) ?? null;
  } catch {
    return null;
  }
}

// Follow focus through open shadow roots and same-origin frames as one page tree.
export function deepActiveElement(doc = document) {
  let el = doc.activeElement;
  for (let depth = 0; el && depth < 12; depth++) {
    const sh = shadowOf(el);
    if (sh?.activeElement && sh.activeElement !== el) {
      el = sh.activeElement;
      continue;
    }
    if (el.tagName === 'IFRAME') {
      try {
        if (el.contentDocument?.activeElement) {
          el = el.contentDocument.activeElement;
          continue;
        }
      } catch {}
    }
    break;
  }
  const root = doc.body || doc.documentElement;
  return el && el !== doc.body ? el : root;
}

// Hidden, tiny, or known ad-network iframes add noise without content the user cares about.
const AD_FRAME = /(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.|googletagmanager\.com|googletagservices\.com|amazon-adsystem\.com|adnxs\.com|criteo\.(com|net)|taboola\.com|outbrain\.com|facebook\.com\/tr\b)/i;

export function isSkippedFrame(el) {
  if (!el || el.tagName !== 'IFRAME') return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  const src = el.getAttribute('src') || '';
  if (src && AD_FRAME.test(src)) return true;
  const r = el.getBoundingClientRect();
  return r.width < 40 || r.height < 20;
}

// Fast check: does this page have any visible, non-ad cross-origin iframe?
export function hasCrossOriginFrames() {
  for (const el of queryAllDeep(document, 'iframe')) {
    if (!shown(el) || isSkippedFrame(el)) continue;
    if (!frameDocOf(el)) return true;
  }
  return false;
}

// The hit test goes into every frame it can. One still on top of a point shows another site, or was skipped as an ad
// or too small and may hold one, so what a real click there would do is unknown.
export const isFrame = (el) => ['iframe', 'frame', 'object', 'embed'].includes(el?.localName);
// A frame whose document cannot be read shows another site, whatever address it started with.
export const opaqueFrame = (el) => isFrame(el) && !el.contentDocument;

// The document inside a visible same-origin iframe, or null when cross-origin or hidden.
export function frameDocOf(el) {
  if (!el || el.tagName !== 'IFRAME') return null;
  if (!shown(el) || isSkippedFrame(el)) return null;
  try {
    const doc = el.contentDocument;
    if (!doc?.body) return null;
    if (doc.URL === 'about:blank' && !doc.body.childNodes.length) return null;
    return doc;
  } catch {
    return null;
  }
}

// Walk up through both light DOM parents and shadow host boundaries (and same-origin frame hosts).
export function parentAcross(el, acrossFrames = false) {
  if (!el) return null;
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode?.();
  if (root && root !== el.ownerDocument && root.host) return root.host;
  if (acrossFrames) {
    try {
      const frame = el.ownerDocument?.defaultView?.frameElement;
      if (frame) return frame;
    } catch {}
  }
  return null;
}

export function containsDeep(ancestor, node) {
  for (let n = node; n; n = parentAcross(n, true)) if (n === ancestor) return true;
  return false;
}

export function frameContentRect(rect, width, height, { left, right, top, bottom }) {
  if (!(width > left + right && height > top + bottom && rect.width > 0 && rect.height > 0)) return null;
  const sx = rect.width / width;
  const sy = rect.height / height;
  return {
    left: rect.left + left * sx,
    top: rect.top + top * sy,
    width: (width - left - right) * sx,
    height: (height - top - bottom) * sy,
    sx,
    sy,
  };
}

export function frameProjection(el, measure = frameContentRect) {
  const win = el.ownerDocument.defaultView;
  for (let node = el; node; node = node.parentElement || node.getRootNode().host) {
    const { transform, rotate, scale, perspective } = win.getComputedStyle(node);
    if (rotate !== 'none' || perspective !== 'none' || (scale !== 'none' && scale.split(/\s+/).some((n) => !(Number(n) > 0)))) return null;
    if (transform !== 'none') {
      const m = new win.DOMMatrixReadOnly(transform);
      if (!m.is2D || m.b || m.c || m.a <= 0 || m.d <= 0) return null;
    }
  }
  const style = win.getComputedStyle(el);
  const px = (key) => Number.parseFloat(style[key]) || 0;
  const edge = (side) => px(`border${side}Width`) + px(`padding${side}`);
  const left = edge('Left'), right = edge('Right'), top = edge('Top'), bottom = edge('Bottom');
  const contentBox = style.boxSizing === 'content-box';
  return measure(el.getBoundingClientRect(),
    px('width') + (contentBox ? left + right : 0) || el.offsetWidth,
    px('height') + (contentBox ? top + bottom : 0) || el.offsetHeight,
    { left, right, top, bottom });
}

// Find the topmost element at viewport (x, y), drilling into open shadow roots and same-origin iframes.
export function deepElementFromPoint(x, y, startDoc = document) {
  let doc = startDoc;
  let cx = x;
  let cy = y;
  let el = doc.elementFromPoint(cx, cy);
  for (let depth = 0; el && depth < 12; depth++) {
    const sh = shadowOf(el);
    if (sh?.elementFromPoint) {
      const inner = sh.elementFromPoint(cx, cy);
      if (inner && inner !== el) {
        el = inner;
        continue;
      }
    }
    const fd = el.localName === 'iframe' || el.localName === 'frame' ? el.contentDocument : null;
    if (fd?.elementFromPoint) {
      const fr = frameProjection(el);
      const win = fd.defaultView;
      if (!fr || !win || cx < fr.left || cx >= fr.left + fr.width || cy < fr.top || cy >= fr.top + fr.height) break;
      cx = (cx - fr.left) / fr.sx;
      cy = (cy - fr.top) / fr.sy;
      const inner = fd.elementFromPoint(cx, cy);
      if (inner && inner !== el) {
        doc = fd;
        el = inner;
        continue;
      }
    }
    break;
  }
  return el;
}

// Verify that what is visually on top at the click point is the approved target (or inside it / its label).
export function isHitTargetAllowed(hit, target, contains = containsDeep) {
  if (!hit || !target) return false;
  if (hit === target || contains(target, hit)) return true;
  if (hit.tagName === 'LABEL' && hit.control === target) return true;
  return false;
}

// Compute viewport coordinates and verify nothing covers the target at its click point.
export function hitCheck(el, point) {
  const r = viewportRect(el);
  const x = point?.x ?? Math.round(r.left + r.width / 2);
  const y = point?.y ?? Math.round(r.top + r.height / 2);
  const inViewport = r.width > 0 && r.height > 0 && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight;
  let hit = null;
  if (inViewport) {
    try {
      hit = deepElementFromPoint(x, y, document);
    } catch {}
  }
  const hitOk = inViewport && isHitTargetAllowed(hit, el);
  const blockedBy = !hitOk && hit && !isOwnUi(hit) ? human(hit) : '';
  return { x, y, width: r.width, height: r.height, inViewport, hitOk, blockedBy, unread: isFrame(hit) };
}

// Our interface is known by the very host elements ui.js made, never by a tag name, id or class: a page can write
// <harness203-ui> (our old tag) or any other, but it cannot reach these, which live in the content script's own world.
// HOSTS is every host we made; HOST is the live one. A page may take a host away and put it back later.
const HOSTS = new WeakSet();
let HOST = null;
export const claimHost = (host) => {
  HOSTS.add(host);
  HOST = host;
};
const isLiveHost = (n) => !!n && n === HOST && n.isConnected;
// Only the live host itself and the closed roots we made are ours. Anything a
// page puts in a host's light DOM still belongs to the page. Jump straight to
// each tree boundary instead of walking every ancestor for every element.
export function isOwnUi(el) {
  if (!HOST) return false;
  if (isLiveHost(el)) return true;
  for (let n = el; n;) {
    const root = Node.prototype.getRootNode.call(n);
    if (root === document) return false;
    if (root.nodeType === 11 && root.host) {
      if (HOSTS.has(root.host)) return true;
      n = root.host;
    } else if (root.nodeType === 9) {
      n = parentAcross(root.documentElement, true);
    } else return false;
  }
  return false;
}
export const isOwn = isOwnUi;

// A display:contents element has no box of its own, so checkVisibility says no, yet what is inside it shows.
export const shown = (el) => {
  if (!el || el.nodeType !== 1) return false;
  if (!el.checkVisibility) return true;
  if (el.checkVisibility({ visibilityProperty: true })) return true;
  try {
    return viewOf(el).getComputedStyle(el).display === 'contents';
  } catch {
    return false;
  }
};

// Bounding rect in top-frame viewport coordinates, offsetting any same-origin ancestor iframes.
export function viewportRect(el) {
  const r = el.getBoundingClientRect();
  let left = r.left;
  let top = r.top;
  let width = r.width;
  let height = r.height;
  try {
    let win = el.ownerDocument?.defaultView;
    while (win && win !== window && win.frameElement) {
      const frame = win.frameElement;
      const fr = frameProjection(frame);
      if (!fr || !win.innerWidth || !win.innerHeight) break;
      left = fr.left + left * fr.sx;
      top = fr.top + top * fr.sy;
      width *= fr.sx;
      height *= fr.sy;
      win = win.frameElement.ownerDocument?.defaultView;
    }
  } catch {}
  return { left, top, right: left + width, bottom: top + height, width, height };
}

// What is drawn inside an element: its shadow tree (with slots filled in) or same-origin iframe body.
export function kids(node) {
  if (!node) return [];
  if (node.nodeType === 1) {
    const fdoc = frameDocOf(node);
    if (fdoc) return [fdoc.body];
  }
  const from = (node.nodeType === 1 && shadowOf(node)) || node;
  const out = [];
  for (const c of from.childNodes) {
    if (c.nodeName === 'SLOT') {
      const assigned = c.assignedNodes({ flatten: true });
      out.push(...(assigned.length ? assigned : c.childNodes));
    } else out.push(c);
  }
  return out;
}

// Element children of a node, stepping into open shadow roots, slots, and accessible same-origin iframes.
export function deepElementChildren(node) {
  const out = [];
  for (const c of kids(node)) {
    if (c.nodeType === 1) out.push(c);
  }
  return out;
}

// Like el.closest(sel), but also climbs across shadow host boundaries.
export function deepClosest(el, sel) {
  for (let n = el; n;) {
    const hit = n.closest?.(sel);
    if (hit) return hit;
    // closest already checked every ancestor in this tree.
    const root = Node.prototype.getRootNode.call(n);
    n = root.nodeType === 11 ? root.host : null;
  }
  return null;
}

// Tags allowed to join with neighbours when their layout also agrees they are inline.
// Includes OUTPUT and lowercase SVG inline tags (a, tspan); also used as the fallback for unrendered elements.
const INLINE = new Set([
  'A', 'ABBR', 'B', 'BDI', 'BDO', 'CITE', 'CODE', 'DATA', 'DEL', 'DFN', 'EM', 'FONT', 'I', 'INS', 'KBD', 'LABEL',
  'MARK', 'OUTPUT', 'Q', 'S', 'SAMP', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U', 'VAR', 'a', 'tspan',
]);

// An element starts and ends a word if its tag is not inline or its layout is not inline,
// except display:contents which has no box and always joins. Unrendered elements fall back to INLINE.
function breaksWord(el) {
  const inline = INLINE.has(el.tagName);
  const view = el.ownerDocument?.defaultView;
  if (!view?.getComputedStyle || !el.isConnected) return !inline;
  if (el.checkVisibility) {
    const hasBox = el.checkVisibility();
    // A rendered non-inline element has a box (so not display:contents) and already breaks by tag.
    // A boxless inline element is either display:contents or unrendered, both of which join.
    if (!inline && hasBox) return true;
    if (inline && !hasBox) return false;
  }
  let display;
  try {
    display = view.getComputedStyle(el).display;
  } catch {
    return !inline;
  }
  if (display === 'contents') return false;
  if (!inline) return true;
  if (!display || display === 'none') return false;
  return !display.startsWith('inline');
}

// Combine lazy word-break probes (false, true, an element, or a pair of probes),
// keeping the outer element first so block containers short-circuit without checking their children.
const joinProbe = (a, b) => (a === true || b === true ? true : !a ? b : !b ? a : [a, b]);
const hasBreak = (p) => p === true || (Array.isArray(p) ? hasBreak(p[0]) || hasBreak(p[1]) : !!p && breaksWord(p));

// Text inside an element, including open shadow roots, slots and same-origin frames, in one pass over the nodes.
// Left out: styles, scripts, templates and our own interface (SKIP for the tags, HOSTS for our interface). Spacing: elements join with neighbours only
// when both tag and layout are inline, or when display is contents; other elements and <br> start and end a word.
// Style reads are deferred until two pieces of text actually meet, so empty or trailing elements cost no style lookup.
// Whether our own interface holds the start is asked once; below it, only a host element can begin it, so no step walks the ancestors again.
// `apart` puts a space at every element edge, whatever the layout: see riskOf.
function walkText(node, map, apart) {
  if (!node || node.nodeType !== 1) return '';
  if (isOwnUi(node) || SKIP.has(node.tagName)) {
    map?.set(node, '');
    return '';
  }
  const walk = (n) => {
    if (n.nodeType === 3) return [n.nodeValue || '', false, false];
    if (n.nodeType !== 1) return ['', false, false];
    if (n.tagName === 'BR') {
      map?.set(n, '');
      return ['', true, true];
    }
    if (SKIP.has(n.tagName) || HOSTS.has(n)) {
      map?.set(n, '');
      return ['', false, false];
    }
    let text = '';
    let lead = false;
    let trail = false;
    for (const c of kids(n)) {
      const [ct, cl, cr] = walk(c);
      if (ct) {
        if (text) text += hasBreak(trail) || hasBreak(cl) ? ' ' + ct : ct;
        else {
          text = ct;
          lead = joinProbe(lead, cl);
        }
        trail = cr;
      } else if (cl) {
        if (text) trail = joinProbe(trail, cl);
        else lead = joinProbe(lead, cl);
      }
    }
    map?.set(n, text);
    if (n === node) return [text, false, false];
    return [text, apart || joinProbe(n, lead), apart || joinProbe(n, trail)];
  };
  return walk(node)[0];
}

export function deepText(node, apart) {
  if (!node) return '';
  if (node.nodeType === 3) return node.nodeValue || '';
  return walkText(node, null, apart);
}

// So `find` reads each element's text once instead of re-walking subtrees per candidate.
export function deepTextMap(node, map = new Map()) {
  walkText(node, map);
  return map;
}

// Validate a CSS selector, including optional ">>>" segments for stepping across shadow/frame boundaries.
export function checkSelector(sel) {
  const parts = String(sel ?? '').split('>>>').map((p) => p.trim());
  if (!parts.length || parts.some((p) => !p)) throw new Error(`"${sel}" is not a valid CSS selector.`);
  const frag = document.createDocumentFragment();
  for (const part of parts) {
    try {
      frag.querySelector(part);
    } catch {
      throw new Error(`"${sel}" is not a valid CSS selector.`);
    }
  }
}

// Shared deep traversal for plain CSS selectors: yields matches in `root`, then inside open shadow
// roots and accessible same-origin iframes. When `firstOnly` is true, tries native querySelector
// first in each scope and lets `queryDeep` stop the generator on the first real match.
function* iterPlain(root, raw, sel, firstOnly) {
  const seen = firstOnly ? null : new Set();
  function* visit(scope) {
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    let hit;
    if (firstOnly) {
      try {
        hit = scope.querySelector(raw);
      } catch {
        throw new Error(`"${sel}" is not a valid CSS selector.`);
      }
      if (hit && !isOwnUi(hit)) yield hit;
    }
    if (!firstOnly || hit) {
      let matches;
      try {
        matches = scope.querySelectorAll(raw);
      } catch {
        throw new Error(`"${sel}" is not a valid CSS selector.`);
      }
      for (const el of matches) {
        if (seen?.has(el) || isOwnUi(el)) continue;
        seen?.add(el);
        yield el;
      }
    }
    // Descend into open shadow roots and accessible same-origin iframes inside this scope.
    for (const el of scope.querySelectorAll('*')) {
      if (SKIP.has(el.tagName) || isOwnUi(el)) continue;
      const sh = shadowOf(el);
      if (sh) yield* visit(sh);
      const fd = frameDocOf(el);
      if (fd) yield* visit(fd);
    }
  }
  // If `root` itself is an element with a shadow root or same-origin iframe, include its interior too.
  yield* visit(root);
  if (root?.nodeType === 1) {
    const sh = shadowOf(root);
    if (sh) yield* visit(sh);
    const fd = frameDocOf(root);
    if (fd) yield* visit(fd);
  }
}

// Query every matching element under `root`, descending into open shadow roots and accessible same-origin iframes.
// Supports both plain CSS selectors and "host >>> inner" shadow/frame-piercing selectors.
export function queryAllDeep(root, sel) {
  const raw = String(sel ?? '').trim();
  if (!raw) return [];
  if (raw.includes('>>>')) {
    const parts = raw.split('>>>').map((p) => p.trim());
    if (parts.some((p) => !p)) throw new Error(`"${sel}" is not a valid CSS selector.`);
    let current = [root];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const next = [];
      const seen = new Set();
      for (const node of current) {
        const scopes = [];
        if (i === 0) scopes.push(node);
        else {
          const sh = shadowOf(node);
          if (sh) scopes.push(sh);
          const fd = frameDocOf(node);
          if (fd) scopes.push(fd);
        }
        for (const sc of scopes) {
          for (const hit of queryAllDeep(sc, part)) {
            if (!seen.has(hit)) {
              seen.add(hit);
              next.push(hit);
            }
          }
        }
      }
      current = next;
    }
    return current;
  }
  return [...iterPlain(root, raw, sel, false)];
}

export function queryDeep(root, sel) {
  const raw = String(sel ?? '').trim();
  if (!raw) return null;
  if (raw.includes('>>>')) return queryAllDeep(root, sel)[0] ?? null;
  return iterPlain(root, raw, sel, true).next().value ?? null;
}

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

function isAlive(el) {
  if (!el || !el.isConnected) return false;
  try {
    let win = el.ownerDocument?.defaultView;
    while (win && win !== window) {
      const frame = win.frameElement;
      if (!frame || !frame.isConnected) return false;
      win = frame.ownerDocument?.defaultView;
    }
  } catch {
    return false;
  }
  return true;
}

export function resolve(target) {
  const t = typeof target === 'string' ? target.trim() : '';
  if (!t) throw new Error('target is required: an element reference like e12, or a CSS selector.');
  let el;
  if (/^e\d+$/.test(t)) {
    el = elOf.get(t)?.deref();
    if (!isAlive(el)) throw new Error(`Element ${t} is no longer on the page. Call read_page or query again.`);
  } else {
    checkSelector(t);
    el = queryDeep(document, t);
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
  if (own || isField(el) || OPAQUE.has(el.tagName)) return clip(norm(own || ''), 40);
  // A larger area is known by its heading, when it has one.
  const hasKids = el.children.length || !!shadowOf(el);
  const title = hasKids ? queryDeep(el, 'h1, h2, h3, h4, h5, h6, legend, caption') : null;
  return clip(norm(deepText(title || el)), 40);
}

export function human(el) {
  if (el === document.body || el === document.documentElement) return 'the page';
  if (el === el.ownerDocument?.body || el === el.ownerDocument?.documentElement) return 'an embedded frame';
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
const fillable = (f) => (isInput(f) ? !['hidden', 'submit', 'button', 'reset', 'image', 'checkbox', 'radio'].includes(f.type) : isTextArea(f) || isSelect(f)) && shown(f);
const bigForm = (form) => !!form && ([...form.elements].filter(fillable).length >= 2 || !!queryDeep(form, 'input[type="password"]'));

const BUTTON = 'button, [role="button"]';
const CONTROL = BUTTON + ', a, input[type="submit"], input[type="button"], input[type="image"], summary, label';
const submits = el => (isButton(el) && el.type === 'submit') || (isInput(el) && ['submit', 'image'].includes(el.type));
const priorRisk = new WeakMap();
const priorSubmit = new WeakMap();

function controlOf(el) {
  const nearest = deepClosest(el, CONTROL);
  // A label inside a button describes the button. Changing that child
  // must preserve the risk on the element that receives the click.
  if (nearest?.tagName === 'LABEL') return deepClosest(nearest, BUTTON) ?? nearest;
  return nearest;
}

// Only content we added can take over the action of a control we changed or removed.
// The page keeps adding its own, such as stories in a feed or a menu, and that is
// judged on its own words. Otherwise removing one advert would warn on every later story.
const added = new WeakSet();
export function markAdded(nodes) {
  for (const n of nodes) added.add(n);
}
function isAdded(el) {
  for (let n = el; n; n = parentAcross(n)) if (added.has(n)) return true;
  return false;
}

const replacedRisk = new WeakMap();
const removedRisk = new WeakMap();
function inheritedRisk(el) {
  let ours = false; // something below n, or el itself, was added by us
  for (let n = el; n; n = parentAcross(n)) {
    const risk = ((ours || n === el) && replacedRisk.get(n)) || (ours && removedRisk.get(n));
    if (risk) return risk;
    ours ||= added.has(n);
  }
  return '';
}

// Remember categories in the isolated world, never labels or field values.
// Mark only what this edit owns, so undoing it keeps earlier edits intact.
export function protectControl(el, op) {
  const marks = [];
  const mark = (map, node, risk) => {
    if (node && risk && !map.has(node)) marks.push({ map, node, risk });
  };
  let removed = '';
  const remember = node => {
    const risk = (isField(node) && riskOf(node, { typing: true })) || riskOf(node);
    mark(priorRisk, node, risk);
    if (submits(node)) mark(priorSubmit, node.form, risk);
    if (node === el && op === 'remove') removed = risk;
  };

  const control = controlOf(el);
  if (el && (!control || isField(el))) remember(el);
  if (control) remember(control);
  if (!control || control.tagName === 'LABEL') {
    // A custom click target may have no role. Keep the risk on short
    // wrappers of this label, stopping at unrelated controls.
    for (let parent = parentAcross(control ?? el); parent && !parent.matches('body, html, form'); parent = parentAcross(parent)) {
      if (norm(parent.textContent).length > 60) break;
      const other = parent.querySelector(CONTROL);
      if (other && other !== control) break;
      remember(parent);
    }
  }
  if (op === 'set_html' || op === 'set_text' || op === 'remove') {
    for (const old of el.querySelectorAll(CONTROL)) {
      const risk = riskOf(old);
      if (!risk) continue;
      if (submits(old)) mark(priorSubmit, old.form, risk);
      // Replacement nodes have new identities, even when their IDs match.
      if (op === 'remove') removed ||= risk;
      else mark(replacedRisk, el, risk);
    }
  }
  // A later insertion can be a separate edit. Keep the warning with the
  // removal, so undo restores both the original button and the old scope.
  if (removed) mark(removedRisk, parentAcross(el), removed);
  if (!marks.length) return entry => entry;
  const apply = () => {
    for (const { map, node, risk } of marks) if (!map.has(node)) map.set(node, risk);
  };
  return ({ undo, redo }) => {
    apply();
    return {
      undo() { undo(); for (const { map, node } of marks) map.delete(node); },
      redo() { apply(); redo(); },
    };
  };
}

// Somewhere text goes. An <input> that is really a button (submit, image, button, reset) is not.
const typeable = (el) => el.isContentEditable || (isField(el) && !(isInput(el) && ['submit', 'image', 'button', 'reset'].includes(el.type)));
// `activates`: the key being pressed is Enter or Space. On a button or link that is as good as a
// click, so it is judged like one; in a field it is still typing.
export function riskOf(el, { typing, press_enter, activates } = {}) {
  if (typing && !(activates && !typeable(el))) {
    if (priorRisk.get(el) === 'private' || el.type === 'password' || PRIVATE.test(`${el.getAttribute('autocomplete') || ''} ${el.name || ''} ${el.id || ''}`)) return 'private';
    return press_enter ? formRisk(el.form) : '';
  }
  const control = controlOf(el);
  const top = control ?? el;
  const risk = priorRisk.get(el) || directRisk(top);
  if (risk) return risk;
  // A button we added may stand in for any other in its form. The page's own buttons,
  // such as "Update quantity" beside "Buy now", are judged on their own words.
  if (submits(top)) return isAdded(top) ? formRisk(top.form) : bigForm(top.form) ? 'send' : '';
  // A delegated click handler can cover an entire article. Check the
  // clicked item's own words first, then the enclosing handler's label.
  const handler = !control && deepClosest(el, '[onclick]');
  return handler && handler !== el ? directRisk(handler) : '';
}

// The warning for Enter in a field, and for a submit button we added. Read each submitter
// directly so evaluating one button never recurses through the others.
function formRisk(form) {
  if (!form) return '';
  const original = priorSubmit.get(form) || inheritedRisk(form);
  if (original) return original;
  // form.elements includes external controls but omits image buttons.
  const images = form.getRootNode().querySelectorAll?.('input[type="image"]') ?? [];
  for (const button of [...form.elements, ...images]) {
    if (button.form !== form || !submits(button)) continue;
    const risk = directRisk(button);
    if (risk) return risk;
  }
  return bigForm(form) ? 'send' : '';
}

function directRisk(top) {
  const original = priorRisk.get(top) || inheritedRisk(top);
  if (original) return original;
  const text = norm(deepText(top));
  // The label as drawn can glue an action to what sits beside it ("Remove" and a count read "Remove2",
  // two spans read "Buynow"), and the word would be missed. So also judge it with every element apart.
  // Known cost: a word with one part highlighted ("<b>post</b>code") is judged as "post" and gets a warning it
  // does not need. An extra question is the safer mistake; see issue #27.
  // Long links are often headlines. Keep the full wording for buttons and labels.
  const full = top.matches(BUTTON + ', label');
  const label = full || text.length <= 60 ? text + ' ' + norm(deepText(top, true)) : '';
  const hint = name => {
    const value = top.getAttribute(name) || '';
    return !full && top.matches('a') && value.length > 60 ? '' : value;
  };
  const words = `${label} ${hint('aria-label')} ${isInput(top) ? top.value : ''} ${hint('title')}`;
  for (const [risk, pattern] of RISKS) if (pattern.test(words)) return risk;
  return '';
}

// Stable serialization for the page-controlled facts an approval card described.
export function approvalFingerprint({ tag = '', type = '', role = '', label = '', href = '', action = '', risk = '', opaque = false, root = false } = {}) {
  if (root) return JSON.stringify([tag]);
  return JSON.stringify([tag, type, role, label, href, action, risk, opaque]);
}

export function outline(root, budget) {
  const lines = [];
  let used = 0;
  let truncated = false;
  const rootIsLeaf = !queryDeep(root, LEAF_BREAK) && !shadowOf(root) && !frameDocOf(root);

  (function walk(el, depth) {
    if (truncated || SKIP.has(el.tagName) || HOSTS.has(el)) return;
    if (el !== root && !shown(el)) return;
    const sameOriginFrame = el.tagName === 'IFRAME' && !!frameDocOf(el);
    const opaque = OPAQUE.has(el.tagName) && !sameOriginFrame;
    const childEls = opaque ? [] : deepElementChildren(el);
    const leaf = opaque || (!sameOriginFrame && !shadowOf(el) && !queryDeep(el, LEAF_BREAK));
    let text = opaque || sameOriginFrame ? '' : leaf ? norm(deepText(el)) : directText(el);
    text = clip(text, el === root && rootIsLeaf ? budget : 300);
    let childDepth = depth;
    if (text || KEEP.has(el.tagName) || el.hasAttribute('role') || shadowOf(el) || el === root) {
      const line = '  '.repeat(depth) + describe(el, text);
      if (used + line.length > budget) {
        truncated = true;
        return;
      }
      lines.push(line);
      used += line.length + 1;
      childDepth = depth + 1;
    }
    if (!leaf) for (const c of childEls) walk(c, childDepth);
  })(root, 0);

  if (truncated)
    lines.push(`… cut off at ${budget} characters. Call read_page with root set to one section's reference to read further.`);
  return lines.join('\n');
}

function cssPathWithin(el, scope) {
  const parts = [];
  const doc = el.ownerDocument;
  for (let n = el; n && n.nodeType === 1 && n !== doc.documentElement; n = n.parentElement) {
    if (n.id && /^[A-Za-z][\w-]*$/.test(n.id) && !/\d{4,}/.test(n.id) && scope.querySelectorAll('#' + CSS.escape(n.id)).length === 1) {
      parts.unshift('#' + CSS.escape(n.id));
      break;
    }
    if (n === doc.body) {
      parts.unshift('body');
      break;
    }
    let i = 1;
    for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
    parts.unshift(`${n.tagName.toLowerCase()}:nth-of-type(${i})`);
  }
  return parts.join(' > ');
}

export function cssPath(el) {
  if (!el || el.nodeType !== 1) return '';
  const root = el.getRootNode?.();
  if (root && root !== el.ownerDocument && root.host) {
    const hostPath = cssPath(root.host);
    const inner = cssPathWithin(el, root);
    return hostPath && inner ? `${hostPath} >>> ${inner}` : inner;
  }
  const inner = cssPathWithin(el, el.ownerDocument);
  try {
    const frame = el.ownerDocument?.defaultView?.frameElement;
    if (frame && frame.ownerDocument) {
      const framePath = cssPath(frame);
      return framePath && inner ? `${framePath} >>> ${inner}` : inner;
    }
  } catch {}
  return inner;
}
