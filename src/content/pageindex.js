// An index of the page: its text, block by block, and the things on it that can be acted on,
// in the order they appear. It stays in the page. The model's reading tools are queries on
// it, so the model is sent the part it asked for, never the whole page.
import { SKIP, containsDeep, cssPath, deepClosest, deepText, frameDocOf, isField, isInput, isOwn, kids, norm, queryAllDeep, queryDeep, ref, shadowOf, shown } from './dom.js';
import { clip } from '../lib.js';

const BLOCK =
  'address,article,aside,blockquote,dd,details,div,dl,dt,fieldset,figcaption,figure,footer,form,h1,h2,h3,h4,h5,h6,header,li,main,nav,ol,p,pre,section,table,tbody,thead,tfoot,tr,td,th,ul';
const ACT =
  'a[href],button,input:not([type=hidden]),select,textarea,summary,[contenteditable=""],[contenteditable="true"],' +
  '[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=switch],[role=combobox],[role=textbox],[role=searchbox]';
// Menus, sidebars, footers, cookie banners, breadcrumbs, share bars and skip-links:
// on the page, but not what it is about. Intentionally excludes generic dialogs/modals
// so user-opened overlays remain readable.
export const AROUND = [
  'nav',
  'aside',
  'footer',
  '[role=navigation]',
  '[role=complementary]',
  '[role=contentinfo]',
  '[role=banner]',
  'body>header',
  '[aria-label*="cookie" i]',
  '[aria-label*="consent" i]',
  '[aria-label="breadcrumb" i]',
  '#onetrust-banner-sdk',
  '#CybotCookiebotDialog',
  '.cookie-banner',
  '.cookie-consent',
  '.cookie-notice',
  '.breadcrumb',
  '.breadcrumbs',
  '.social-share',
  '.share-buttons',
  '.skip-link',
  '.skip-to-content',
  '#sidebar',
  '.sidebar',
].join(',');
const INPUT_ROLE = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', range: 'slider', search: 'searchbox' };

const isBlock = (el) => el.matches(BLOCK) || !!shadowOf(el) || !!frameDocOf(el) || !!queryDeep(el, BLOCK);

function roleOf(el) {
  const role = el.getAttribute('role');
  if (role) return role;
  const tag = el.tagName;
  if (tag === 'A') return 'link';
  if (tag === 'BUTTON' || tag === 'SUMMARY') return 'button';
  if (tag === 'SELECT') return 'menu';
  if (tag === 'INPUT') return INPUT_ROLE[el.type] ?? 'textbox';
  return 'textbox';
}

// What an element is known by: its label, or failing that the words on it.
function nameOf(el) {
  const inside = isField(el) ? null : queryDeep(el, 'img[alt], [aria-label], [title]');
  const own = el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.getAttribute('placeholder') || el.getAttribute('title') || inside?.alt || inside?.getAttribute('aria-label') || inside?.getAttribute('title');
  if (own) return clip(norm(own), 80);
  if (isInput(el) && ['button', 'submit', 'reset'].includes(el.type)) return clip(norm(el.value), 80);
  return isField(el) ? '' : clip(norm(deepText(el)), 80);
}

// Build the index for `root`. Entries are in page order:
//   { el, kind: 'heading'|'text'|'item'|'row'|'code'|'act', text, level?, role?, state?, section, around }
// `section` is the heading the entry sits under; `around` marks menus, sidebars and footers.
export function buildIndex(root = document.body) {
  const entries = [];
  let section = '';
  const around = (el) => !!deepClosest(el, AROUND);
  const push = (el, kind, text, more) => entries.push({ el, kind, text, section, around: around(el), ...more });

  const act = (el) => {
    const state = [];
    if (isField(el)) {
      if (el.type === 'password') state.push('password');
      else if (el.type !== 'checkbox' && el.type !== 'radio' && el.value) state.push(`value="${clip(norm(el.selectedOptions?.[0]?.textContent ?? el.value), 60)}"`);
      if (el.checked) state.push('checked');
    }
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') state.push('disabled');
    if (el.getAttribute('aria-expanded')) state.push(el.getAttribute('aria-expanded') === 'true' ? 'open' : 'closed');
    const name = nameOf(el);
    const role = roleOf(el);
    if (!name && role === 'link') return; // a link with nothing to call it by cannot be chosen
    push(el, 'act', name, { role, state: state.join(' ') });
  };

  // The words in a run of inline content, as they read. Things to act on are noted on the way.
  const inline = (node, parts) => {
    if (node.nodeType === 3) return void parts.push(node.nodeValue);
    if (node.nodeType !== 1 || SKIP.has(node.tagName) || isOwn(node) || !shown(node)) return;
    if (node.matches(ACT)) act(node);
    if (node.tagName === 'IMG') return void (node.alt && parts.push(` [image: ${node.alt}] `));
    if (isField(node) || node.tagName === 'svg') return;
    // Words in separate blocks stay separate words.
    const apart = node.matches(BLOCK);
    if (apart) parts.push(' ');
    for (const c of kids(node)) inline(c, parts);
    if (apart) parts.push(' ');
  };

  const walk = (el) => {
    const tag = el.tagName;
    // A table row is one entry, its cells side by side, so a search hit shows the whole row.
    // A row that holds another table is page layout, not data: its parts are read on their own.
    if (tag === 'TR' && !el.querySelector('table')) {
      const cells = [...el.cells].filter(shown).map((cell) => {
        const parts = [];
        inline(cell, parts);
        return norm(parts.join(''));
      });
      if (cells.some(Boolean)) push(el, 'row', cells.join(' | '), { head: [...el.cells].every((c) => c.tagName === 'TH') });
      return;
    }
    if (tag === 'PRE') {
      const code = el.textContent.trim();
      return void (code && push(el, 'code', clip(code, 4000)));
    }
    const heading = /^H[1-6]$/.test(tag) ? Number(tag[1]) : el.getAttribute('role') === 'heading' ? Number(el.getAttribute('aria-level')) || 2 : 0;
    const kind = heading ? 'heading' : tag === 'LI' || tag === 'DT' || tag === 'DD' ? 'item' : 'text';
    let run = [];
    const flush = () => {
      const text = norm(run.join(''));
      run = [];
      if (!text) return;
      if (heading) section = clip(text, 80);
      push(el, kind, text, heading ? { level: heading } : {});
    };
    for (const c of kids(el)) {
      if (c.nodeType === 1 && !SKIP.has(c.tagName) && !isOwn(c) && shown(c) && isBlock(c)) {
        flush();
        if (c.matches(ACT)) act(c);
        walk(c);
      } else inline(c, run);
    }
    flush();
  };

  if (root.matches?.(ACT)) act(root);
  walk(root);
  return entries;
}

// ───────────────────────── queries ─────────────────────────

const line = (e) =>
  e.kind === 'heading' ? `${'#'.repeat(Math.min(e.level, 6))} ${e.text}` : e.kind === 'item' ? `- ${e.text}` : e.kind === 'row' ? `| ${e.text} |` : e.kind === 'code' ? '```\n' + e.text + '\n```' : e.text;

const textOf = (entries) => entries.filter((e) => e.kind !== 'act');

// What the page is about: everything outside menus, sidebars and footers, unless that
// leaves next to nothing (a page with no main part marked).
export function mainOf(entries, all) {
  if (all) return entries;
  const main = entries.filter((e) => !e.around);
  return textOf(main).reduce((n, e) => n + e.text.length, 0) >= 200 ? main : entries;
}

// The entries from one heading up to the next heading of the same or a higher level.
export function sectionAt(entries, el) {
  const start = entries.findIndex((e) => e.el === el && e.kind === 'heading');
  if (start < 0) return null;
  const end = entries.findIndex((e, i) => i > start && e.kind === 'heading' && e.level <= entries[start].level);
  return entries.slice(start, end < 0 ? entries.length : end);
}

// The page's words as Markdown, from `offset`, at most `budget` characters, cut at a line.
export function asText(entries, budget, offset = 0) {
  const blocks = textOf(entries);
  let out = '';
  blocks.forEach((e, i) => {
    const prev = blocks[i - 1];
    // Rows and list items sit on consecutive lines; everything else gets a blank line.
    out += (i === 0 ? '' : prev.kind === e.kind && (e.kind === 'item' || e.kind === 'row') ? '\n' : '\n\n') + line(e);
  });
  const total = out.length;
  if (offset >= total) return { text: '', total, next: 0 };
  let end = Math.min(total, offset + budget);
  if (end < total) end = Math.max(out.lastIndexOf('\n', end), offset + Math.floor(budget / 2));
  return { text: out.slice(offset, end), total, next: end < total ? end : 0 };
}

// The page's headings, each with how much text sits under it.
export function asMap(entries) {
  const blocks = textOf(entries);
  const heads = [];
  let before = 0;
  for (const e of blocks) {
    if (e.kind === 'heading') heads.push({ e, chars: 0, rows: 0, items: 0 });
    else if (heads.length) {
      const h = heads.at(-1);
      h.chars += e.text.length;
      if (e.kind === 'row') h.rows++;
      if (e.kind === 'item') h.items++;
    } else before += e.text.length;
  }
  return { heads, before, chars: blocks.reduce((n, e) => n + e.text.length, 0), blocks: blocks.length, acts: entries.length - blocks.length };
}

// The pictures a person would count: showing, and at least 40 pixels each way. Icons and
// tracking dots are counted apart.
export function pictures(root = document.body) {
  const top = queryAllDeep(root, 'img, svg, canvas, video').filter((el) => !isOwn(el) && shown(el) && !el.parentElement?.closest('svg'));
  const big = top.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 40 && r.height >= 40;
  });
  const of = (tag) => big.filter((el) => el.localName === tag).length;
  return { big: big.length, small: top.length - big.length, photos: of('img'), drawings: of('svg') + of('canvas'), videos: of('video'), unnamed: big.filter((el) => el.localName === 'img' && !el.alt).length };
}

// Lines that match, grep-style: each hit with its reference, the heading it is under, and
// `context` blocks either side. A plain pattern matches without regard to case.
export function search(entries, { pattern, regex, context = 1, limit = 20, lists = [] }) {
  const told = new Set(); // lists already pointed out
  const blocks = textOf(entries);
  let test;
  if (regex) {
    let re;
    try {
      re = new RegExp(pattern, 'i');
    } catch (e) {
      throw new Error(`"${pattern}" is not a valid pattern: ${e.message}. Set regex to false to search for the words as they are.`, { cause: e });
    }
    // ponytail: a slow pattern can stall this tab for a moment; each block is cut to 5,000
    // characters to bound it. Run the search in a worker if that ever bites.
    test = (s) => re.exec(s.slice(0, 5000))?.index ?? -1;
  } else {
    const words = pattern.toLowerCase();
    test = (s) => s.toLowerCase().indexOf(words);
  }
  const hits = [];
  blocks.forEach((e, i) => {
    const at = test(e.text);
    if (at >= 0) hits.push({ i, at });
  });
  const shownHits = hits.slice(0, limit);
  const lines = [];
  let last = -1; // the last block already printed
  let under = null;
  for (const { i, at } of shownHits) {
    const from = Math.max(i - context, last + 1);
    if (last >= 0 && from > last + 1) lines.push('--');
    const e = blocks[i];
    if (e.section !== under && e.kind !== 'heading') lines.push(`under “${(under = e.section) || 'the top of the page'}”`);
    for (let j = from; j <= Math.min(i + context, blocks.length - 1); j++) {
      const b = blocks[j];
      if (j < i || j > i) lines.push(`     ${clip(line(b), 160)}`);
      else {
        // A long block is shown as a window around the match.
        const start = Math.max(0, at - 120);
        const body = (start ? '…' : '') + b.text.slice(start, at + 240) + (at + 240 < b.text.length ? '…' : '');
        lines.push(`[${ref(b.el)}] ${line({ ...b, text: body })}`);
        const row = listOf(lists, b.el);
        if (row && !told.has(row.list)) {
          told.add(row.list);
          lines.push(`     ^ row ${row.at} of ${row.list.count} like it. To pull them all, call extract with rows "${row.list.selector}"${fieldHint(row.list)}.`);
        }
      }
      last = j;
    }
  }
  return { hits: hits.length, shown: shownHits.length, blocks: blocks.length, lines };
}

// How a list's fields are handed to extract.
export const fieldHint = (l) => (l.fields.length ? ` and fields ${JSON.stringify(Object.fromEntries(l.fields.map((f) => [f.name, f.selector])))}` : '');

// What can be acted on, by role and name, with the headings kept for bearings.
export function asActions(entries, budget) {
  const lines = [];
  let used = 0;
  let cut = false;
  for (const e of entries) {
    if (e.kind !== 'act' && e.kind !== 'heading') continue;
    const l = e.kind === 'heading' ? `[${ref(e.el)}] heading ${e.level} "${clip(e.text, 80)}"` : ` [${ref(e.el)}] ${e.role}${e.text ? ` "${e.text}"` : ''}${e.state ? ' ' + e.state : ''}`;
    if (used + l.length > budget) {
      cut = true;
      break;
    }
    lines.push(l);
    used += l.length + 1;
  }
  return { lines, cut };
}

// ───────────────────────── lists ─────────────────────────
// A list on a page is a run of sibling elements with the same shape: results, cards, table
// rows. Finding them here means the model need not read the page's structure to learn what a
// row is. Each list comes with the selector for its rows and for the fields inside one,
// ready for extract.

const cls = (el) => [...el.classList].filter((c) => /^[A-Za-z_][\w-]*$/.test(c) && !/\d{3,}/.test(c)); // not generated names
const shapeOf = (el) => el.localName + cls(el).sort().map((c) => '.' + CSS.escape(c)).join('');

// Where each value sits inside a row, read off the first row and kept if most rows have it.
// A dense row (a shop result) has dozens of bits of text, so the likeliest fields are kept:
// the heading, anything that reads as a price or a rating, links and pictures.
function fieldsOf(rows) {
  const first = rows[0];
  const found = [];
  const add = (name, selector, sample, weight) => {
    const shownAs = clip(norm(sample), 50);
    const sel = selector.split('@')[0];
    if (shownAs.length < 2 || /^javascript:/i.test(shownAs) || found.length >= 60) return;
    // The same value twice is one field; a heading is the better name for it than a picture's description.
    const same = found.find((f) => f.selector === selector || f.sample === shownAs);
    if (same && weight === 5 && same.weight < 5) return void Object.assign(same, { name, selector, weight });
    if (same) return;
    if (rows.filter((r) => queryDeep(r, sel)).length < rows.length * 0.6) return;
    found.push({ name, selector, sample: shownAs, weight, at: found.length });
  };
  const short = (x) => (cls(x)[0] ? `.${CSS.escape(cls(x)[0])}` : x.localName);
  // extract reads the first match in a row, so a selector must lead to this element first.
  const lead = (el) => {
    const p = el.parentElement;
    const candidates = p && p !== first ? [short(el), `${short(p)} > ${short(el)}`, `${short(p)} ${el.localName}`] : [short(el)];
    return candidates.find((sel) => queryDeep(first, sel) === el) ?? '';
  };
  for (const el of queryAllDeep(first, '*')) {
    if (SKIP.has(el.tagName) || !shown(el)) continue;
    if (/^H[1-6]$/.test(el.tagName)) {
      add('title', queryDeep(first, el.localName) === el ? el.localName : lead(el) || el.localName, deepText(el), 5);
      continue;
    }
    const sel = lead(el);
    if (!sel) continue;
    const own = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(''));
    const inTitle = !!deepClosest(el, 'h1,h2,h3,h4,h5,h6');
    if (own && !inTitle) {
      const price = /^[^\d\s]{0,3}\s?\d[\d.,]*\d\s?[^\d\s]{0,3}$/.test(own) && /[$£€¥₹]|usd|eur|gbp/i.test(own);
      const rating = /\bout of \d|\bstars?\b|^\d(\.\d)?$|\breviews?\b|\bratings?\b/i.test(own);
      const time = /^\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?$/i.test(own);
      add(price ? 'price' : rating ? 'rating' : time ? 'time' : cls(el)[0] || (el.parentElement ? cls(el.parentElement)[0] : '') || el.localName, sel, el.getAttribute('title') && own.endsWith('...') ? el.getAttribute('title') : own, price ? 4 : rating || time ? 3 : 1);
    }
    if (el.tagName === 'A' && el.getAttribute('href')) add('link', `${sel}@href`, el.getAttribute('href'), inTitle || queryDeep(el, 'h1,h2,h3,h4,h5,h6') ? 4 : 1);
    if (el.tagName === 'IMG' && el.alt) add('image', `${sel}@alt`, el.alt, 2);
  }
  const kept = found.sort((a, b) => b.weight - a.weight || a.at - b.at).slice(0, 10).sort((a, b) => a.at - b.at);
  const out = [];
  for (const f of kept) {
    const base = f.name.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').toLowerCase() || 'text';
    let key = base;
    for (let n = 2; out.some((o) => o.name === key); n++) key = `${base}_${n}`;
    out.push({ name: key, selector: f.selector, sample: f.sample });
  }
  return out;
}

// "div.card.col-3.col-md-4" is every class a row has; one of them usually picks out the
// same rows by itself.
function briefest(root, shape, count) {
  const [tag, ...classes] = shape.split('.');
  const one = classes.map((c) => `${tag}.${c}`).find((sel) => queryAllDeep(root, sel).length === count && queryAllDeep(root, shape).length === count);
  return one ?? shape;
}

// The same, among one parent's children.
function within(parent, shape, count) {
  const [tag, ...classes] = shape.split('.');
  const fits = (sel) => [...parent.children].filter((c) => c.matches(sel)).length;
  if (!classes.length || fits(shape) !== count) return shape;
  return [tag, ...classes.map((c) => `${tag}.${c}`)].find((sel) => fits(sel) === count) ?? shape;
}

// Selector for one container's child rows, handling shadow root hosts cleanly.
function containerSelector(parent, shape, count) {
  const child = within(parent, shape, count);
  if (parent.nodeType === 11 && parent.host) {
    const host = cssPath(parent.host);
    return host ? `${host} >>> ${child}` : child;
  }
  return `${cssPath(parent)} > ${child}`;
}

// Every list of three or more like rows, biggest first: { rows, selector, count, fields, section }.
export function findLists(root = document.body) {
  const runs = new Map(); // shape -> [{ parent, rows }]
  const parents = [];
  const allEls = [root, ...queryAllDeep(root, '*')];
  for (const el of allEls) {
    if (SKIP.has(el.tagName) || isOwn(el)) continue;
    parents.push(el);
    const sh = shadowOf(el);
    if (sh) parents.push(sh);
  }
  const rowText = (r) => (shadowOf(r) ? deepText(r) : r.innerText ?? r.textContent ?? '').trim();
  for (const parent of parents) {
    if (parent.nodeType === 1 && (SKIP.has(parent.tagName) || isOwn(parent))) continue;
    if (parent.children.length < 3) continue;
    const groups = new Map();
    for (const c of parent.children) {
      if (SKIP.has(c.tagName) || isOwn(c)) continue;
      const shape = shapeOf(c);
      let list = groups.get(shape);
      if (!list) groups.set(shape, (list = []));
      list.push(c);
    }
    for (const [shape, all] of groups) {
      if (shape === 'p' || shape === 'br') continue; // paragraphs in a row are prose, not a list
      // innerText leaves out scripts and what is hidden, which textContent would count.
      const rows = all.filter((r) => shown(r) && rowText(r).length > 1);
      if (rows.length >= 3) {
        let bucket = runs.get(shape);
        if (!bucket) runs.set(shape, (bucket = []));
        bucket.push({ parent, rows });
      }
    }
  }
  const lists = [];
  const inAround = (el) => !!deepClosest(el.nodeType === 11 ? el.host : el, AROUND);
  const parentShape = (p) => (p.nodeType === 11 && p.host ? shapeOf(p.host) + '::shadow' : shapeOf(p));
  for (const [shape, found] of runs) {
    // Rows with a class of their own are often spread over several parents (a grid in
    // columns or multiple shelves): merge them only when they sit outside page chrome
    // (never merging header/footer/sidebar menus) and share either a page-wide class or
    // the same parent container shape.
    const every = found.flatMap((f) => f.rows);
    const contentOnly = found.every((f) => !inAround(f.parent));
    const sameShelf = new Set(found.map((f) => parentShape(f.parent))).size === 1;
    const global = shape.includes('.') ? queryAllDeep(root, shape).filter((r) => shown(r) && rowText(r).length > 1) : [];
    if (contentOnly && found.length > 1 && global.length === every.length) {
      lists.push({ rows: every, selector: briefest(root, shape, every.length) });
    } else if (contentOnly && found.length > 1 && shape.includes('.') && sameShelf) {
      const sels = found.map((f) => containerSelector(f.parent, shape, f.rows.length));
      const combined = sels.join(', ');
      if (combined.length <= 500) lists.push({ rows: every, selector: combined });
      else for (const [i, f] of found.entries()) lists.push({ rows: f.rows, selector: sels[i] });
    } else {
      for (const f of found) lists.push({ rows: f.rows, selector: shape.includes('.') && queryAllDeep(root, shape).length === f.rows.length ? briefest(root, shape, f.rows.length) : containerSelector(f.parent, shape, f.rows.length) });
    }
  }
  const size = (l) => l.rows.reduce((n, r) => n + Math.min(norm(deepText(r)).length, 300), 0);
  return lists
    .map((l) => ({ ...l, count: l.rows.length, weight: size(l) }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 12)
    .map((l) => ({ ...l, fields: fieldsOf(l.rows) }));
}

// The list a given element is a row of, or sits inside a row of.
export function listOf(lists, el) {
  for (const l of lists) {
    const i = l.rows.findIndex((r) => r === el || containsDeep(r, el));
    if (i >= 0) return { list: l, at: i + 1 };
  }
  return null;
}

// ───────────────────────── structured metadata (JSON-LD & OpenGraph) ─────────────────────────
// Compact, bounded extraction of high-signal structured facts (price, rating, author,
// publish date, event time, recipe timing) so the model can answer common questions
// directly from [Page brief] without an extra round trip.

const tameMeta = (s, n = 80) => clip(String(s ?? '').replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim(), n);

const typeNamesOf = (obj) => {
  const t = obj?.['@type'];
  return (Array.isArray(t) ? t : t ? [t] : []).map((x) => String(x).replace(/^https?:\/\/schema\.org\//i, ''));
};

const nameText = (v) => {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(nameText).filter(Boolean).slice(0, 2).join(', ');
  if (typeof v === 'object') return v.name || v.title || '';
  return '';
};

const shortDate = (v) => {
  const s = String(v ?? '').trim();
  const iso = s.match(/^\d{4}-\d{2}-\d{2}/);
  return iso ? iso[0] : s.slice(0, 24);
};

const shortAvail = (v) => String(v ?? '').replace(/^https?:\/\/schema\.org\//i, '').trim();

function flattenJsonLd(raw) {
  const out = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object' || out.length >= 40) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (Array.isArray(node['@graph'])) visit(node['@graph']);
    if (node['@type']) out.push(node);
  };
  visit(raw);
  return out;
}

export function parsePageMetadata({ jsonLdScripts = [], metaTags = [] } = {}) {
  const parts = [];
  const add = (s) => {
    const clean = tameMeta(s, 90);
    if (clean && !parts.includes(clean)) parts.push(clean);
  };

  const nodes = [];
  for (const raw of jsonLdScripts.slice(0, 8)) {
    const text = String(raw ?? '').trim();
    if (!text || text.length > 100_000) continue;
    try {
      nodes.push(...flattenJsonLd(JSON.parse(text)));
    } catch {}
  }

  let hasPrice = false;
  let hasAuthor = false;
  let hasDate = false;

  for (const obj of nodes) {
    const types = typeNamesOf(obj);
    if (types.some((t) => /^(Product|SoftwareApplication|MobileApplication|WebApplication)$/i.test(t))) {
      const brand = tameMeta(nameText(obj.brand), 40);
      const name = tameMeta(obj.name, 60);
      if (name) add(brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name);
      const offer = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers;
      const price = offer?.price ?? offer?.lowPrice;
      const cur = offer?.priceCurrency ? ` ${offer.priceCurrency}` : '';
      if (price != null && String(price).trim() !== '') {
        add(`price ${price}${cur}`);
        hasPrice = true;
      }
      const avail = shortAvail(offer?.availability);
      if (avail) add(avail);
      const agg = obj.aggregateRating;
      if (agg?.ratingValue != null) {
        const count = agg.reviewCount ?? agg.ratingCount;
        add(`rating ${agg.ratingValue}${agg.bestRating ? `/${agg.bestRating}` : ''}${count ? ` (${count})` : ''}`);
      }
      break;
    }
    if (types.some((t) => /^(Article|NewsArticle|BlogPosting|TechArticle|Report)$/i.test(t))) {
      const author = tameMeta(nameText(obj.author), 50);
      if (author) {
        add(`by ${author}`);
        hasAuthor = true;
      }
      if (obj.datePublished) {
        add(`published ${shortDate(obj.datePublished)}`);
        hasDate = true;
      }
      if (obj.dateModified && shortDate(obj.dateModified) !== shortDate(obj.datePublished)) {
        add(`updated ${shortDate(obj.dateModified)}`);
      }
      break;
    }
    if (types.some((t) => /^Recipe$/i.test(t))) {
      if (obj.totalTime || obj.prepTime || obj.cookTime) {
        add(`time ${obj.totalTime || [obj.prepTime, obj.cookTime].filter(Boolean).join(' + ')}`);
      }
      if (obj.recipeYield) add(`yield ${nameText(obj.recipeYield)}`);
      if (obj.aggregateRating?.ratingValue != null) add(`rating ${obj.aggregateRating.ratingValue}`);
      break;
    }
    if (types.some((t) => /^Event$/i.test(t))) {
      if (obj.startDate) {
        add(`starts ${shortDate(obj.startDate)}`);
        hasDate = true;
      }
      const loc = tameMeta(nameText(obj.location), 50);
      if (loc) add(`at ${loc}`);
      break;
    }
  }

  // Fill any missing high-signal facts from OpenGraph / standard meta tags.
  const metaMap = new Map();
  for (const m of metaTags) {
    const key = String(m?.key ?? '').toLowerCase().trim();
    const val = String(m?.value ?? '').trim();
    if (key && val && !metaMap.has(key)) metaMap.set(key, val);
  }
  if (!hasPrice && metaMap.has('product:price:amount')) {
    const cur = metaMap.get('product:price:currency');
    add(`price ${metaMap.get('product:price:amount')}${cur ? ` ${cur}` : ''}`);
  }
  if (!hasAuthor && metaMap.has('author')) add(`by ${metaMap.get('author')}`);
  if (!hasDate && (metaMap.has('article:published_time') || metaMap.has('date'))) {
    add(`published ${shortDate(metaMap.get('article:published_time') || metaMap.get('date'))}`);
  }

  if (!parts.length) return '';
  return clip(parts.join(' · '), 240);
}

export function pageMetadata(doc = document) {
  const jsonLdScripts = [...doc.querySelectorAll('script[type="application/ld+json"]')].slice(0, 8).map((s) => s.textContent || '');
  const metaTags = [...doc.querySelectorAll('meta[name], meta[property]')].map((m) => ({
    key: m.getAttribute('property') || m.getAttribute('name') || '',
    value: m.getAttribute('content') || '',
  }));
  return parsePageMetadata({ jsonLdScripts, metaTags });
}

// ───────────────────────── the brief ─────────────────────────
// A few lines about the page, sent with the user's message, so the model can often go
// straight to the right tool without a first call to find its bearings.
// Build both the brief and the opening-suggestion summary from one DOM pass.
export function briefAndOffer(limit = 1500) {
  // Words from the page go to the model beside the user's own, so they must not be able to pass for
  // the harness's bracketed markers or start a line of their own.
  const tame = (s, n) => clip(String(s).replace(/[[\]]/g, ' ').replace(/\s+/g, ' '), n);
  const entries = buildIndex();
  const { heads, chars, acts } = asMap(entries);
  const lists = findLists();
  const lines = [`${chars} characters of text; ${acts} things that can be clicked or typed into.`];
  const meta = pageMetadata();
  if (meta) lines.push(`Metadata: ${meta}`);
  const video = queryAllDeep(document, 'video').find((v) => shown(v) && v.getBoundingClientRect().width >= 200);
  if (video && Number.isFinite(video.duration)) lines.push(`Video: ${Math.round(video.duration)} seconds long, now at ${Math.round(video.currentTime)}${video.paused ? ', paused' : ''}. The video tool reads and moves it.`);
  const top = heads.filter((h) => h.e.level <= 3).slice(0, 14);
  if (top.length) lines.push('Headings: ' + top.map((h) => `[${ref(h.e.el)}] ${tame(h.e.text, 50)}`).join(' · '));
  for (const l of lists.slice(0, 3)) {
    const at = entries.findIndex((e) => e.el === l.rows[0] || containsDeep(l.rows[0], e.el));
    lines.push(`List: ${l.count} rows under “${tame((at > 0 ? entries[at - 1].section : '') || 'the top of the page', 50)}”, such as “${tame(shadowOf(l.rows[0]) ? deepText(l.rows[0]) : l.rows[0].innerText ?? '', 60)}”. extract rows "${l.selector}"${fieldHint(l)}`);
  }
  let out = '';
  for (const l of lines) if (out.length + l.length < limit) out += (out ? '\n' : '') + l;
  return { brief: out, offer: { rows: lists[0]?.count ?? 0, chars } };
}

export const brief = (limit = 1500) => briefAndOffer(limit).brief;
export const offer = () => briefAndOffer().offer;
