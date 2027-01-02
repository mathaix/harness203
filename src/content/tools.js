// The model's tools, carried out inside the page.
import { OPAQUE, SKIP, checkSelector, deepActiveElement, deepClosest, deepElementChildren, deepText, deepTextMap, describe, hitCheck, human, isField, isInput, isOwn, isOwnUi, isSelect, isTextArea, kindOf, markAdded, norm, outline, parentAcross, protectControl, queryAllDeep, queryDeep, ref, resolve, shadowOf, shown, viewOf, viewportRect } from './dom.js';
import { attributeAllowed, attributeLoads, cssLoads, heldBack, writable, quietly, record, recordStyle, sanitize, setPeek } from './edits.js';
import { clip } from '../lib.js';
import { PAGE_TOOLS } from '../generated/tools.page.js';
import { asActions, asMap, asText, buildIndex, fieldHint, findLists, headingLevel, mainOf, pictures, search, sectionAt } from './pageindex.js';

// Each tool leaves one plain sentence about what it did, shown in the chat.
export let did = '';
export const say = (sentence) => (did = sentence);

// ───────────────────────── extracting lists ─────────────────────────
// The model names the pattern once (which elements are rows, where each
// field sits inside a row); the rows are then read here, exactly, so a long
// list is never retyped by the model.

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pageScroller = (doc = document) => doc.scrollingElement || doc.documentElement;

// The nearest element that actually scrolls, or the element's document itself.
function scrollerOf(el) {
  const doc = el?.ownerDocument || document;
  const win = doc.defaultView || window;
  for (let n = el; n && n !== doc.body && n !== doc.documentElement; n = parentAcross(n, false)) {
    const o = win.getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 4) return n;
  }
  return pageScroller(doc);
}

// A URL can itself contain commas (including data URLs). Read through the next
// space, then the width or density up to the comma, even when no space follows it.
function largestPicture(srcset, full) {
  let best = '';
  let size = 0;
  const tokens = /[^,\s]\S*/g;
  for (let match; (match = tokens.exec(srcset));) {
    const raw = match[0];
    let descriptor = '';
    if (!raw.endsWith(',')) {
      const comma = srcset.indexOf(',', tokens.lastIndex);
      const end = comma < 0 ? srcset.length : comma;
      descriptor = srcset.slice(tokens.lastIndex, end).trim();
      tokens.lastIndex = end + 1;
    }
    if (descriptor && !/^(?:\d+w|(?:\d+|\d*\.\d+)x)$/.test(descriptor)) continue;
    const rank = descriptor ? parseFloat(descriptor) : 1;
    if (rank <= size || !Number.isFinite(rank)) continue;
    const url = full(raw.replace(/,+$/, ''));
    if (url) {
      best = url;
      size = rank;
    }
  }
  return best;
}

// Check the parsed protocol. The browser reads "java<tab>script:" as javascript:.
function pictureAddress(img) {
  const full = (raw) => {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    try {
      const u = new URL(s, img.baseURI);
      return ['http:', 'https:', 'blob:', 'file:'].includes(u.protocol) ? u.href : '';
    } catch {
      return '';
    }
  };
  const src = full(img.getAttribute('src'));
  if (src && !/\/(?:spacer|blank|transparent|pixel|1x1)\.(?:gif|png|webp)$/i.test(new URL(src).pathname)) return src;
  return full(img.getAttribute('data-src')) || full(img.getAttribute('data-lazy-src')) || full(img.getAttribute('data-original')) ||
    largestPicture(img.getAttribute('data-srcset') || '', full) || largestPicture(img.getAttribute('srcset') || '', full) || src;
}

// A field is "selector", "selector@attribute", "@attribute", or "" for the row's own text.
function fieldReader(spec) {
  const raw = String(spec ?? '').trim();
  const at = raw.lastIndexOf('@');
  const hasAttr = at >= 0 && /^[\w:-]+$/.test(raw.slice(at + 1));
  const sel = (hasAttr ? raw.slice(0, at) : raw).trim();
  const attr = hasAttr ? raw.slice(at + 1) : '';
  // Some lists put one item in two rows, such as a title and the line of counts below it.
  const next = sel.startsWith('+');
  const inner = next ? sel.slice(1).trim() : sel;
  const own = !inner || inner === '.';
  if (!own) checkSelector(inner);
  return (item) => {
    const row = next ? item.nextElementSibling : item;
    const el = !row || own ? row : queryDeep(row, inner);
    if (!el) return '';
    if (attr === 'src' && el.tagName === 'IMG') return pictureAddress(el);
    if (attr === 'href' || attr === 'src') return String(el[attr] || el.getAttribute(attr) || ''); // full address
    if (attr) return el.getAttribute(attr) ?? '';
    if (isField(el)) return el.value;
    return norm(deepText(el));
  };
}

// ───────────────────────── tools ─────────────────────────

export function place(target, position, nodes) {
  if (position === 'before') target.before(...nodes);
  else if (position === 'after') target.after(...nodes);
  else if (position === 'inside_start') target.prepend(...nodes);
  else target.append(...nodes);
}

// Resolve once the page has stopped changing: nothing added, removed or reworded
// for `quiet` ms, or `max` ms have passed. Resolves with how long it took.
export function settle(quiet = 350, max = 3000) {
  return new Promise((done) => {
    const started = Date.now();
    let timer;
    const finish = () => {
      obs.disconnect();
      clearTimeout(timer);
      clearTimeout(cap);
      done(Date.now() - started);
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(finish, quiet);
    };
    const obs = new MutationObserver(arm);
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    const cap = setTimeout(finish, max);
    arm();
  });
}

const secs = (ms) => `${Math.max(0.1, Math.round(ms / 100) / 10)}s`;

// The keys press_key knows, with the codes older pages still read.
const KEYS = { Enter: 13, Escape: 27, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Backspace: 8, Space: 32 };

// Press and let go of one key on an element. False when the page cancelled the key.
function pressKey(el, name) {
  const win = viewOf(el);
  const k = { key: name === 'Space' ? ' ' : name, code: name, keyCode: KEYS[name], which: KEYS[name], bubbles: true, cancelable: true, composed: true };
  const go = el.dispatchEvent(new win.KeyboardEvent('keydown', k));
  el.dispatchEvent(new win.KeyboardEvent('keyup', k));
  return go;
}

// The index covers what is showing. When parts of the page are folded away, say so, so
// that "not found" is not taken as final.
const HIDDEN_NOTE = () => {
  const folded = queryAllDeep(document, 'details:not([open]), [aria-expanded="false"], [role="tab"][aria-selected="false"]').length;
  return folded ? `\n(${folded} part${folded === 1 ? ' is' : 's are'} folded away, such as a closed section, tab or menu. What is inside is not included until it is opened.)` : '';
};

const NOT_WRITABLE = 'Content cannot be written into a style, script, template, meta or base element. Use insert_css for styles.';

const TOOLS = {
  // Wait for words or an element to show up (or go away), or for the page to stop changing.
  async wait({ text, target, gone, seconds } = {}) {
    const limit = Math.min(Math.max(Number(seconds) || 8, 1), 30) * 1000;
    const words = norm(String(text ?? ''));
    const where = typeof target === 'string' ? target.trim() : '';
    const started = Date.now();
    if (!words && !where) {
      await settle(500, limit);
      say('Waited for the page to settle');
      return `The page has stopped changing (waited ${secs(Date.now() - started)}).`;
    }
    const there = () => {
      if (words) {
        const want = words.toLowerCase();
        return norm(document.body?.innerText ?? '').toLowerCase().includes(want) || norm(deepText(document.body)).toLowerCase().includes(want);
      }
      try {
        const el = resolve(where);
        return shown(el);
      } catch (e) {
        if (/not a valid CSS selector/.test(e.message)) throw e;
        return false;
      }
    };
    const name = words ? `“${clip(words, 60)}”` : /^e\d+$/.test(where) ? 'that element' : `"${where}"`;
    while (!!there() === !!gone) {
      if (Date.now() - started > limit)
        throw new Error(`${name} ${gone ? 'was still on the page' : 'did not appear'} after ${Math.round(limit / 1000)} seconds. Read the page to see what is there now.`);
      await new Promise((r) => setTimeout(r, 200));
    }
    await settle(250, 1500);
    say(gone ? `Waited until ${words ? name : 'it'} went away` : `Waited until ${words ? name : 'it'} appeared`);
    return `${name} ${gone ? 'is no longer on the page' : 'is now on the page'} (waited ${secs(Date.now() - started)}).`;
  },

  // Two views. "actions" lists what can be clicked or typed into, by role and name;
  // "structure" is the outline of every part, for restyling and editing.
  read_page({ root, max_chars, view } = {}) {
    const budget = Math.min(Math.max(Number(max_chars) || 12000, 500), 40000);
    const el = root ? resolve(root) : document.body;
    const head = root
      ? ''
      : `Page: ${document.title}\nURL: ${location.href}\nViewport: ${innerWidth}x${innerHeight}, scrolled ${Math.round(scrollY)}px of ${document.documentElement.scrollHeight}px\n\n`;
    if (view === 'structure') {
      say(root ? `Read ${human(el)}` : 'Read how the page is built');
      return head + outline(el, budget);
    }
    const { lines, cut } = asActions(buildIndex(el), budget);
    say(root ? `Read what can be done in ${human(el)}` : 'Read what can be done on the page');
    return (
      head +
      (lines.length ? lines.join('\n') : 'Nothing here can be clicked or typed into.') +
      (cut ? `\n… cut off at ${budget} characters. Pass root to read one part, or use find with the words on what you want.` : '') +
      HIDDEN_NOTE()
    );
  },

  // The page's words as Markdown. Menus, sidebars and footers are left out unless asked for.
  read_text({ root, max_chars, offset, all } = {}) {
    const budget = Math.min(Math.max(Number(max_chars) || 20000, 500), 40000);
    const from = Math.max(Number(offset) || 0, 0);
    const el = root ? resolve(root) : null;
    // A heading's reference reads the section under it.
    const options = { includeSkipLinks: all };
    const full = !el || headingLevel(el) ? buildIndex(document.body, options) : null;
    const entries = el ? ((full && sectionAt(full, el)) ?? buildIndex(el, options)) : mainOf(full, all);
    const { text, total, next } = asText(entries, budget, from);
    say(el ? `Read the text of ${human(el)}` : 'Read the page as text');
    if (!text) return from ? `There is no more text: the ${el ? 'part' : 'page'} has ${total} characters.` : 'There is no text here to read. If the page is a picture, a chart or a map, use look.';
    const head = el || from ? '' : `Page: ${document.title}\nURL: ${location.href}\n\n`;
    const more = next ? `\n\n… ${total - next} more characters. Call read_text with offset ${next} to go on, or search_page to find one thing.` : '';
    const left = !el && !all && entries.length < full.length && !next ? '\n\n(Menus, sidebars and footers were left out. Pass all: true to include them.)' : '';
    return head + text + more + left + (next ? '' : HIDDEN_NOTE());
  },

  // The page's headings and how much sits under each: the shape of a long page at a glance.
  page_map() {
    const { heads, before, chars, blocks, acts } = asMap(buildIndex());
    say('Read the page’s headings');
    const pics = pictures();
    const kinds = [pics.photos && `${pics.photos} image${pics.photos === 1 ? '' : 's'}`, pics.drawings && `${pics.drawings} drawing${pics.drawings === 1 ? '' : 's'} or chart${pics.drawings === 1 ? '' : 's'}`, pics.videos && `${pics.videos} video${pics.videos === 1 ? '' : 's'}`].filter(Boolean).join(', ');
    const picLine = `Pictures showing: ${pics.big}${kinds ? ` (${kinds})` : ''}${pics.unnamed ? `; ${pics.unnamed} of the images have no description` : ''}; ${pics.small} smaller than 40 pixels, such as icons, not counted. Pictures set as a background, or not loaded yet further down, are not counted. To see what a picture shows, use look.`;
    const size = (h) => [`${h.chars} characters`, h.rows ? `${h.rows} table rows` : '', h.items ? `${h.items} list items` : ''].filter(Boolean).join(', ');
    const lines = heads.map((h) => `${'  '.repeat(Math.max(h.e.level - 1, 0))}[${ref(h.e.el)}] ${h.e.text} (${size(h)})`);
    return (
      `Page: ${document.title}\nURL: ${location.href}\n${chars} characters of text in ${blocks} blocks; ${acts} things that can be clicked or typed into.\n${picLine}\n\n` +
      (heads.length ? `${before ? `(${before} characters before the first heading)\n` : ''}${lines.join('\n')}\n\nTo read one section, call read_text with root set to its heading's reference.` : 'The page has no headings. Use read_text, or search_page for one thing.') +
      HIDDEN_NOTE()
    );
  },

  // Grep for the page: only the blocks that match come back. Several patterns in one call
  // save a trip to the model each.
  search_page({ pattern, patterns, regex, context, limit, count, all, root } = {}) {
    const wanted = [...new Set([pattern, ...(Array.isArray(patterns) ? patterns : [])].map((p) => String(p ?? '').trim()).filter(Boolean))].slice(0, 10);
    if (!wanted.length) throw new Error('pattern is required: the words to look for, or a regular expression with regex set to true.');
    const el = root ? resolve(root) : null;
    const options = { includeSkipLinks: all !== false };
    const full = buildIndex(document.body, options);
    const index = el ? (sectionAt(full, el) ?? buildIndex(el, options)) : full;
    const entries = all === false ? mainOf(index) : index;
    const n = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const lists = count ? [] : findLists();
    const quoted = (p) => `“${clip(p, 60)}”`;
    let total = 0;
    const parts = wanted.map((what) => {
      const found = search(entries, { pattern: what, regex: !!regex, context: Math.min(Math.max(Number(context ?? 1), 0), 3), limit: n, lists });
      total += found.hits;
      if (!found.hits) return `Nothing on the page matches ${quoted(what)} (${found.blocks} blocks of text searched). Try another word for it, or fewer words.`;
      const head = `${found.hits} of ${found.blocks} blocks match ${quoted(what)}`;
      if (count) return `${head}.`;
      return `${head}${found.shown < found.hits ? `, showing the first ${found.shown}` : ''}. Each match starts with its reference:\n${found.lines.join('\n')}`;
    });
    const named = wanted.length === 1 ? quoted(wanted[0]) : `${wanted.length} things`;
    say(total ? `Searched the page for ${named}: ${total} place${total === 1 ? '' : 's'}` : `Searched the page for ${named}, and found nothing`);
    return parts.join('\n\n') + (total ? '' : HIDDEN_NOTE() || ' If the page loads more as it scrolls, scroll and search again.');
  },

  // The page's lists, found by their shape, each ready to hand to extract.
  find_lists({ root } = {}) {
    const lists = findLists(root ? resolve(root) : document.body);
    say(lists.length ? `Found ${lists.length} list${lists.length === 1 ? '' : 's'} on the page` : 'Looked for lists, and found none');
    if (!lists.length) return `No run of three or more like items was found. If the items are plain paragraphs or sit in running text, read them with read_text.${HIDDEN_NOTE()}`;
    const index = buildIndex();
    // The heading above the list, not one inside its first row.
    const under = (el) => {
      const at = index.findIndex((e) => e.el === el || el.contains(e.el));
      return (at > 0 ? index[at - 1].section : '') || 'the top of the page';
    };
    return (
      `${lists.length} list${lists.length === 1 ? '' : 's'}, biggest first. To pull one, call extract with its rows and fields; the rows never pass through you.\n` +
      lists
        .map(
          (l, i) =>
            `${i + 1}. ${l.count} rows under “${under(l.rows[0])}”. rows: "${l.selector}"${fieldHint(l)}\n` +
            `   first row [${ref(l.rows[0])}]: ${l.fields.length ? l.fields.map((f) => `${f.name}=${f.sample}`).join(' | ') : clip(norm(l.rows[0].textContent), 160)}`,
        )
        .join('\n') +
      HIDDEN_NOTE()
    );
  },

  // Find things by the words on them, the way a person looks for a button or a field.
  find({ text, kind, limit } = {}) {
    const words = norm(String(text ?? '')).toLowerCase();
    if (!words) throw new Error('text is required: the words to look for, as they read on the page.');
    const want = ['button', 'link', 'field', 'heading'].includes(String(kind).toLowerCase()) ? String(kind).toLowerCase() : 'any';
    const low = (s) => norm(s || '').toLowerCase();
    // What an element is known by besides its text: a label, a placeholder, a tooltip.
    const labelOf = (el) =>
      low([el.getAttribute('aria-label'), el.labels?.[0]?.textContent, el.getAttribute('placeholder'), el.getAttribute('alt'), el.getAttribute('title'), isInput(el) && ['button', 'submit', 'reset'].includes(el.type) ? el.value : ''].filter(Boolean).join(' '));
    let folded = false; // second pass: things that are there but not showing
    const usable = (el) => !SKIP.has(el.tagName) && !isOwnUi(el) && (folded || shown(el));
    // Walk each visited subtree at most once, lazily, and reuse its texts across passes and ranking.
    const rawTexts = new Map();
    const lowTexts = new Map();
    const rawTextOf = (el) => {
      if (!rawTexts.has(el)) deepTextMap(el, rawTexts);
      return rawTexts.get(el) ?? '';
    };
    const textOf = (el) => {
      let s = lowTexts.get(el);
      if (s === undefined) lowTexts.set(el, (s = low(rawTextOf(el))));
      return s;
    };
    const hits = new Set();
    const gather = () => {
      // By text: walk down to the smallest element that still holds the words (including inside open shadow roots and same-origin iframes).
      (function visit(el) {
        let deeper = false;
        for (const c of deepElementChildren(el)) {
          if (!usable(c) || isField(c) || !textOf(c).includes(words)) continue;
          deeper = true;
          visit(c);
        }
        if (!deeper && el !== document.body && el !== el.ownerDocument?.body) hits.add(el);
      })(document.body);
      // By label: fields, images and icon buttons have no text of their own.
      for (const el of queryAllDeep(document.body, '[aria-label], [placeholder], [alt], [title], input, textarea, select')) if (usable(el) && labelOf(el).includes(words)) hits.add(el);
    };
    gather();
    if (!hits.size) {
      folded = true;
      gather();
    }
    // Something inside a button or link is that button or link.
    const found = new Map();
    for (const el of hits) {
      const top = deepClosest(el, 'a[href], button, [role="button"], [role="link"], summary, label') ?? el;
      const known = top === el || isField(el) ? el : top;
      const k = kindOf(known);
      const fits = want === 'any' || (want === 'field' ? isField(known) || known.isContentEditable : k === want);
      if (!fits) continue;
      const ownText = rawTextOf(known);
      const name = low(isField(known) || OPAQUE.has(known.tagName) ? labelOf(known) : `${ownText} ${labelOf(known)}`);
      const score = (name === words || textOf(known) === words || labelOf(known) === words ? 4 : name.startsWith(words) ? 2 : 1) + (known !== el || isField(known) || ['button', 'link'].includes(k) ? 1 : 0);
      if ((found.get(known) ?? 0) < score) found.set(known, score);
    }
    const ranked = [...found].sort((a, b) => b[1] - a[1]).map(([el]) => el);
    const quoted = `“${clip(norm(String(text)), 60)}”`;
    const what = want === 'any' ? 'thing' : want;
    say(ranked.length ? `Found ${ranked.length} ${what}${ranked.length === 1 ? '' : 's'} that say${ranked.length === 1 ? 's' : ''} ${quoted}` : `Looked for ${quoted}, and found nothing`);
    if (!ranked.length) return `Nothing visible on the page says ${quoted}${want === 'any' ? '' : ` as a ${want}`}. Try fewer words, scroll to bring more into view, or read the page.`;
    const n = Math.min(Math.max(Number(limit) || 8, 1), 40);
    const lines = ranked.slice(0, n).map((el) => describe(el, OPAQUE.has(el.tagName) ? '' : clip(norm(rawTextOf(el)), 120)));
    const note = folded ? ' None of them is showing: they are folded away, often behind “more” or a menu. Clicking one directly usually still works; if it does not, open what holds it first.' : '';
    return `${ranked.length} match${ranked.length === 1 ? '' : 'es'}, best first${ranked.length > n ? ` (showing ${n})` : ''}.${note}\n${lines.join('\n')}`;
  },

  query({ selector, limit } = {}) {
    const sel = String(selector ?? '').trim();
    checkSelector(sel);
    const all = queryAllDeep(document, sel);
    say(all.length ? `Found ${all.length} matching part${all.length === 1 ? '' : 's'} of the page` : 'Looked, and found nothing matching');
    if (!all.length) return `No elements match "${selector}".`;
    const n = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const lines = all.slice(0, n).map((el) => {
      const text = OPAQUE.has(el.tagName) ? '' : clip(norm(deepText(el)), 160);
      return describe(el, text) + (shown(el) ? '' : ' (hidden)');
    });
    return `${all.length} match${all.length === 1 ? '' : 'es'}${all.length > n ? `, showing ${n}` : ''}:\n${lines.join('\n')}`;
  },

  edit({ target, op, value, name } = {}, allow = []) {
    const el = resolve(target);
    if ((op === 'set_text' || op === 'set_html') && typeof value !== 'string')
      throw new Error(`${op} needs "value": the new ${op === 'set_text' ? 'text' : 'HTML'} for the element. Nothing was changed.`);
    if ((op === 'set_text' || op === 'set_html') && !writable(el)) throw new Error(NOT_WRITABLE);
    // Nothing is changed while the new content would load from a website the user has not allowed.
    const html = op === 'set_html' ? sanitize(value) : null;
    const held = heldBack(html ? html.outside : op === 'set_attribute' && name && value != null ? attributeLoads(el, name, value) : [], allow);
    if (held) return held;
    const who = human(el);
    say({ set_text: `Changed the text of ${who}`, set_html: `Rewrote ${who}`, set_attribute: `Adjusted ${who}`, remove: `Removed ${who}` }[op] ?? '');
    setPeek(false);
    const protect = protectControl(el, op);
    const recordChange = entry => record(protect(entry));
    return quietly(() => {
      if (op === 'set_text') {
        const prev = [...el.childNodes];
        const next = String(value ?? '');
        el.textContent = next;
        recordChange({ undo: () => el.replaceChildren(...prev), redo: () => (el.textContent = next) });
        return `Set the text of ${describe(el, '')}.`;
      }
      if (op === 'set_html') {
        const prev = [...el.childNodes];
        const frag = html.frag();
        const next = [...frag.childNodes];
        markAdded(next);
        el.replaceChildren(frag);
        recordChange({ undo: () => el.replaceChildren(...prev), redo: () => el.replaceChildren(...next) });
        return `Replaced the contents of ${describe(el, '')}.`;
      }
      if (op === 'set_attribute') {
        if (!name) throw new Error('set_attribute needs "name".');
        if (!attributeAllowed(el, name, value)) throw new Error(`Setting ${name} to that value is not allowed.`);
        const prev = el.getAttribute(name);
        const apply = (v) => (v == null ? el.removeAttribute(name) : el.setAttribute(name, String(v)));
        apply(value ?? null);
        // This can turn a harmless button into one that sends the form.
        if (/^(type|form)$/i.test(name)) markAdded([el]);
        recordChange({ undo: () => apply(prev), redo: () => apply(value ?? null) });
        return value == null ? `Removed ${name} from ${describe(el, '')}.` : `Set ${name} on ${describe(el, '')}.`;
      }
      if (op === 'remove') {
        const parent = el.parentNode;
        const next = el.nextSibling;
        const what = describe(el, clip(norm(el.textContent), 60));
        el.remove();
        recordChange({
          undo: () => parent?.isConnected && parent.insertBefore(el, next?.parentNode === parent ? next : null),
          redo: () => el.remove(),
        });
        return `Removed ${what}.`;
      }
      throw new Error('op must be one of: set_text, set_html, set_attribute, remove.');
    });
  },

  insert_html({ target, position, html } = {}, allow = []) {
    const el = resolve(target);
    const pos = ['before', 'after', 'inside_start', 'inside_end'].includes(position) ? position : 'inside_end';
    if (!writable(pos.startsWith('inside') ? el : el.parentElement)) throw new Error(NOT_WRITABLE);
    const clean = sanitize(html);
    const held = heldBack(clean.outside, allow);
    if (held) return held;
    say(`Added content ${{ before: 'before', after: 'after', inside_start: 'at the start of', inside_end: 'at the end of' }[pos]} ${human(el)}`);
    setPeek(false);
    const protect = protectControl(pos.startsWith('inside') ? el : el.parentElement);
    const recordChange = entry => record(protect(entry));
    return quietly(() => {
      const nodes = [...clean.frag().childNodes];
      if (!nodes.length) throw new Error('Nothing to insert: the HTML was empty after sanitizing.');
      markAdded(nodes);
      place(el, pos, nodes);
      recordChange({ undo: () => nodes.forEach((n) => n.remove()), redo: () => el.isConnected && place(el, pos, nodes) });
      const refs = nodes.filter((n) => n.nodeType === 1).map(ref);
      return `Inserted ${refs.length ? refs.join(', ') : 'text'} ${pos.replace('_', ' ')} ${ref(el)}.`;
    });
  },

  insert_css({ css } = {}, allow = [], hook) {
    const text = String(css ?? '').slice(0, 100_000);
    if (!text.trim()) throw new Error('css is empty.');
    const held = heldBack(cssLoads(text, !!hook), allow);
    if (held) return held;
    setPeek(false);
    const rules = recordStyle(text, undefined, hook?.path, hook);
    say('Restyled the page');
    return `Added a stylesheet with ${rules} rule${rules === 1 ? '' : 's'}.`;
  },

  scroll({ target, to } = {}) {
    const el = target ? resolve(target) : null;
    const dir = ['down', 'up', 'top', 'bottom', 'into_view'].includes(to) ? to : 'down';
    if (dir === 'into_view') {
      if (!el) throw new Error('into_view needs a target.');
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      say(`Scrolled to ${human(el)}`);
      return `Scrolled ${describe(el, '')} into view.`;
    }
    const box = el ? scrollerOf(el) : pageScroller();
    const step = Math.max(80, box.clientHeight * 0.85);
    // Ask for the move and let the browser keep it in range. A newest-first chat pane
    // (column-reverse) runs from 0 at the bottom to negative at the top, so we must not clamp at 0.
    // Move at once, even where the page asks for smooth scrolling: a smooth scroll is still moving
    // when we read the position, and in a tab that is not showing it does not move at all.
    box.scrollTo({ top: dir === 'top' ? -1e9 : dir === 'bottom' ? 1e9 : box.scrollTop + (dir === 'up' ? -step : step), behavior: 'instant' });
    const end = Math.max(0, box.scrollHeight - box.clientHeight);
    // ponytail: a reversed pane is known by a negative position or column-reverse; other ways to reverse one (rtl writing modes) would read as an ordinary box.
    // column-reverse counts only on a flex box: the style is reported on any box, but does nothing on others.
    const boxStyle = getComputedStyle(box);
    const reversed = box.scrollTop < 0 || (/flex/.test(boxStyle.display) && boxStyle.flexDirection === 'column-reverse');
    const landed = reversed ? end + box.scrollTop : box.scrollTop;
    say(box === pageScroller() ? 'Scrolled the page' : `Scrolled ${human(box)}`);
    const where = landed >= end - 2 ? 'at the bottom' : landed <= 0 ? 'at the top' : `${Math.round((landed / (end || 1)) * 100)}% of the way down`;
    return `Scrolled ${box === pageScroller() ? 'the page' : describe(box, '')}: now ${where} (${Math.round(landed)}px of ${Math.round(end)}px).`;
  },

  async extract({ rows, fields, scroll, max_rows, append_to } = {}) {
    const rowSel = String(rows ?? '').trim();
    if (!rowSel) throw new Error('rows is required: a CSS selector that matches each row or item of the list.');
    checkSelector(rowSel);
    const spec = fields && typeof fields === 'object' && !Array.isArray(fields) && Object.keys(fields).length ? fields : { text: '' };
    if (append_to && Object.keys(spec).length > 30) throw new Error('Choose at most 30 fields to append. Nothing was added.');
    const columns = Object.keys(spec).slice(0, 30);
    const readers = columns.map((c) => fieldReader(spec[c]));
    const cap = Math.min(Math.max(Number(max_rows) || 2000, 1), 10000);
    const first = queryAllDeep(document, rowSel).find((el) => !isOwn(el));
    if (!first) throw new Error(`No elements match "${rowSel}". Use read_page or query to find the selector for one row.`);

    const read = () =>
      queryAllDeep(document, rowSel)
        .filter((el) => !isOwn(el))
        .map((row) => readers.map((r) => r(row)))
        .filter((vals) => vals.some(Boolean));

    let data;
    let note = '';
    if (!scroll) {
      data = read().slice(0, cap);
    } else {
      // Lists that load as they scroll only hold the rows near the viewport,
      // so walk the list top to bottom and keep each distinct row once.
      const seen = new Map();
      const take = () => {
        let added = 0;
        for (const vals of read()) {
          const key = vals.join('\u001f');
          if (seen.has(key) || seen.size >= cap) continue;
          seen.set(key, vals);
          added++;
        }
        return added;
      };
      const box = scrollerOf(first.parentElement || first);
      const start = box.scrollTop;
      const deadline = Date.now() + 45_000;
      box.scrollTop = 0;
      await sleep(150);
      take();
      let idle = 0;
      for (let steps = 0; steps < 600 && seen.size < cap; steps++) {
        if (Date.now() > deadline) {
          note = ' Stopped after 45 seconds, so the list may be incomplete.';
          break;
        }
        const before = box.scrollTop;
        box.scrollTop = before + Math.max(80, box.clientHeight * 0.8);
        await sleep(120);
        if (globalThis.scheduler?.yield) await scheduler.yield();
        if (take()) {
          idle = 0;
          continue;
        }
        const atEnd = box.scrollTop === before || box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
        if (!atEnd) continue;
        if (++idle >= 3) break; // nothing new after waiting at the end
        await sleep(500); // give a list that fetches more a moment to do so
      }
      box.scrollTop = start;
      data = [...seen.values()];
      note += ' Rows that were identical in every column were counted once.';
    }

    if (!data.length) throw new Error(`"${rowSel}" matched elements, but every field came back empty. Check the field selectors.`);
    if (data.length >= cap) note += ` Stopped at the limit of ${cap} rows.`;
    say(`Collected ${data.length} row${data.length === 1 ? '' : 's'}`);
    const empty = columns.filter((_, i) => data.every((r) => !r[i]));
    const warning = empty.length ? `Warning: ${empty.join(', ')} was empty in every row. Check that field's selector and call extract again.\n` : '';
    const table = { columns, rows: data };
    // Only the panel knows which rows are new. Leave the sample to it on append.
    if (append_to) return { result: (note + '\n' + warning).trim(), table };
    const sample = data
      .slice(0, 3)
      .map((r, i) => `${i + 1}. ` + columns.map((c, j) => `${c}: ${clip(r[j], 80)}`).join(' | '))
      .join('\n');
    const result =
      `Extracted ${data.length} row${data.length === 1 ? '' : 's'}${scroll ? ' while scrolling the list' : ''}. Columns: ${columns.join(', ')}.${note}\n` +
      `First rows:\n${sample}\n` +
      warning +
      'The user now has the full table in the panel, with buttons to copy it, download it as CSV, or send it to a destination. Do not repeat the rows in your reply.';
    return { result, table };
  },

  click({ target } = {}) {
    const el = resolve(target);
    const win = viewOf(el);
    setPeek(false);
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, composed: true, view: win, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    const p = { ...o, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    el.dispatchEvent(new win.PointerEvent('pointerdown', { ...p, buttons: 1 }));
    el.dispatchEvent(new win.MouseEvent('mousedown', { ...o, buttons: 1 }));
    el.focus?.();
    el.dispatchEvent(new win.PointerEvent('pointerup', p));
    el.dispatchEvent(new win.MouseEvent('mouseup', o));
    el.click();
    say(`Clicked ${human(el)}`);
    return `Clicked ${describe(el, clip(norm(deepText(el)), 60))}.`;
  },

  // Move the pointer onto something, for menus that open when pointed at.
  hover({ target } = {}) {
    const el = resolve(target);
    const win = viewOf(el);
    setPeek(false);
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, composed: true, view: win, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const p = { ...o, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    el.dispatchEvent(new win.PointerEvent('pointerover', p));
    el.dispatchEvent(new win.PointerEvent('pointerenter', { ...p, bubbles: false }));
    el.dispatchEvent(new win.MouseEvent('mouseover', o));
    el.dispatchEvent(new win.MouseEvent('mouseenter', { ...o, bubbles: false }));
    el.dispatchEvent(new win.PointerEvent('pointermove', p));
    el.dispatchEvent(new win.MouseEvent('mousemove', o));
    say(`Pointed at ${human(el)}`);
    return `Pointed at ${describe(el, clip(norm(deepText(el)), 60))}. If nothing opened, the site may only react to a real pointer: try clicking it instead.`;
  },

  // Press one key, in a field or wherever the page's focus is.
  press_key({ key, target } = {}) {
    const name = String(key ?? '');
    if (!(name in KEYS)) throw new Error(`key must be one of: ${Object.keys(KEYS).join(', ')}.`);
    const el = target ? resolve(target) : deepActiveElement();
    setPeek(false);
    if (target) el.focus?.();
    if (pressKey(el, name) && name === 'Enter' && isInput(el) && el.form) el.form.requestSubmit();
    const where = el === document.body ? 'on the page' : `in ${human(el)}`;
    say(`Pressed ${name} ${where}`);
    return `Pressed ${name} ${el === document.body ? 'on the page' : `in ${ref(el)}`}.`;
  },

  type({ target, text, press_enter } = {}) {
    const el = resolve(target);
    const win = viewOf(el);
    const doc = el.ownerDocument || document;
    setPeek(false);
    const value = String(text ?? '');
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    el.focus?.();
    if (el.isContentEditable) {
      win.getSelection()?.selectAllChildren(el);
      if (!doc.execCommand('insertText', false, value)) el.textContent = value;
    } else if (isInput(el) || isTextArea(el)) {
      const proto = isInput(el) ? win.HTMLInputElement.prototype : win.HTMLTextAreaElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new win.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: value }));
      el.dispatchEvent(new win.Event('change', { bubbles: true, composed: true }));
    } else if (isSelect(el)) {
      const opt = [...el.options].find((o) => o.value === value || norm(o.textContent) === norm(value));
      if (!opt) throw new Error(`The select has no option "${value}".`);
      el.value = opt.value;
      el.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }));
      el.dispatchEvent(new win.Event('change', { bubbles: true, composed: true }));
    } else {
      throw new Error(`${ref(el)} is a ${el.tagName.toLowerCase()}, which cannot be typed into.`);
    }
    if (press_enter && pressKey(el, 'Enter') && el.form) el.form.requestSubmit();
    say(`Typed into ${human(el)}${press_enter ? ' and pressed Enter' : ''}`);
    return `Typed into ${ref(el)}${press_enter ? ' and pressed Enter' : ''}.`;
  },
};

// Carry out one tool. Returns { result, summary }, and a table when the tool made one.
// A change that would load from another website is not made: the answer is { outside }, the
// websites to ask the user about. `allow` lists those the user has said yes to; it comes
// from the panel, never from the model's own arguments.
// What a tool in ./tools may use inside the page. Nothing else of the core is theirs to import.
const SDK = { shown, isOwn, say, resolve, human, describe, ref, norm, clip, queryDeep, queryAllDeep, viewportRect, hitCheck };

export async function runTool(name, args, allow, hook) {
  const folder = PAGE_TOOLS[name];
  const fn = TOOLS[name] ?? (folder && ((a, allowed) => folder(a, SDK, allowed)));
  if (!fn) throw new Error(`Unknown tool: ${name}`);
  did = '';
  const out = await fn(args || {}, Array.isArray(allow) ? allow : [], hook);
  return typeof out === 'string' ? { result: out, summary: did } : { ...out, summary: did };
}
