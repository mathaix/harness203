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
// Menus, sidebars and footers: on the page, but not what it is about. So are cookie banners,
// breadcrumbs, share bars and skip links, named here only by the marks sites really use for them:
// a looser match (anything labelled "cookie" or "consent", any .sidebar) would drop a recipe
// section, a consent checkbox in a form or the menu of a manual. Dialogs are left alone, since
// the user may have opened one.
const SKIP_LINK = '.skip-link,.skip-to-content';
const SURROUNDINGS =
  'nav,aside,footer,[role=navigation],[role=complementary],[role=contentinfo],[role=banner],body>header,' +
  '#onetrust-banner-sdk,#CybotCookiebotDialog,.cookie-banner,.cookie-consent,.cookie-notice,' +
  '[aria-label="breadcrumb" i],.breadcrumb,.breadcrumbs,.social-share,.share-buttons';
const AROUND = SURROUNDINGS + ',' + SKIP_LINK;
const INPUT_ROLE = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', range: 'slider', search: 'searchbox' };
export const headingLevel = el => /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1])
  : el.getAttribute('role') === 'heading' ? Number(el.getAttribute('aria-level')) || 2 : 0;

// Keep standalone navigation separate, but leave inline words such as a
// breadcrumb in their sentence. Skip links are handled inside the text run.
const besideText = (el) => [...(el.parentNode?.childNodes ?? [])].some((n) => n.nodeType === 3 && n.data.trim());
const isBlock = (el) => el.matches(BLOCK) || (el.matches(SURROUNDINGS) && !besideText(el)) || !!shadowOf(el) || !!frameDocOf(el) || !!queryDeep(el, BLOCK);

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
export function buildIndex(root = document.body, { includeSkipLinks = false } = {}) {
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
    // Keep the control available without splitting a heading, item or sentence.
    if (!includeSkipLinks && node.matches(SKIP_LINK)) return void parts.push(' ');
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
    const heading = headingLevel(el);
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

function moreThan(root, limit) {
  let count = 0;
  const pending = [...kids(root)];
  while (pending.length) {
    const node = pending.pop();
    if (node.nodeType !== 1) continue;
    if (++count > limit) return true;
    pending.push(...kids(node));
  }
  return false;
}

// Where each value sits inside a row, read off the first row and kept if most rows have it.
// A dense row (a shop result) has dozens of bits of text, so the likeliest fields are kept:
// the heading, anything that reads as a price or a rating, links and pictures.
function fieldsOf(rows, deadline) {
  const first = rows[0];
  const found = [];
  const firstFor = new Map();
  const rowsFor = new Map();
  const lookup = (root, selector) => {
    const cache = root === first ? firstFor : null;
    if (cache?.has(selector)) return cache.get(selector);
    const match = queryDeep(root, selector);
    cache?.set(selector, match);
    return match;
  };
  const add = (name, selector, sample, weight) => {
    const shownAs = clip(norm(sample), 50);
    const sel = selector.split('@')[0];
    if (shownAs.length < 2 || /^javascript:/i.test(shownAs) || found.length >= 60) return;
    // The same value twice is one field; a heading is the better name for it than a picture's description.
    const same = found.find((f) => f.selector === selector || f.sample === shownAs);
    if (same && weight === 5 && same.weight < 5) return void Object.assign(same, { name, selector, weight });
    if (same) return;
    let present = rowsFor.get(sel);
    if (present == null) {
      present = 0;
      for (const row of rows) {
        if (performance.now() >= deadline) return;
        if (lookup(row, sel)) present++;
      }
      rowsFor.set(sel, present);
    }
    if (present < rows.length * 0.6) return;
    found.push({ name, selector, sample: shownAs, weight, at: found.length });
  };
  const short = (x) => (cls(x)[0] ? `.${CSS.escape(cls(x)[0])}` : x.localName);
  // extract reads the first match in a row, so a selector must lead to this element first.
  const lead = (el) => {
    const p = el.parentElement;
    const candidates = p && p !== first ? [short(el), `${short(p)} > ${short(el)}`, `${short(p)} ${el.localName}`] : [short(el)];
    return candidates.find((sel) => lookup(first, sel) === el) ?? '';
  };
  // ponytail: field inference inspects only the first 300 descendants of a row. If useful
  // fields routinely appear later, replace selector probing with a single-pass field index.
  for (const el of queryAllDeep(first, '*').slice(0, 300)) {
    if (performance.now() >= deadline) break;
    if (SKIP.has(el.tagName) || !shown(el)) continue;
    if (/^H[1-6]$/.test(el.tagName)) {
      add('title', lookup(first, el.localName) === el ? el.localName : lead(el) || el.localName, deepText(el), 5);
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
export function findLists(root = document.body, budget = 4000) {
  // ponytail: deliberate list searches stop after four seconds by default and return completed
  // lists. If callers need exhaustive discovery, move it off the page's main thread.
  const deadline = performance.now() + budget;
  const outOfTime = () => performance.now() >= deadline;
  const runs = new Map(); // shape -> [{ parent, rows }]
  const parents = [];
  const allEls = [root, ...queryAllDeep(root, '*')];
  for (const el of allEls) {
    if (SKIP.has(el.tagName) || isOwn(el)) continue;
    parents.push(el);
    const sh = shadowOf(el);
    if (sh) parents.push(sh);
  }
  const rowTexts = new WeakMap();
  const rowVisibility = new WeakMap();
  const rowText = (r) => {
    if (!rowTexts.has(r)) rowTexts.set(r, (shadowOf(r) ? deepText(r) : r.innerText ?? r.textContent ?? '').trim());
    return rowTexts.get(r);
  };
  const rowShown = (r) => {
    if (!rowVisibility.has(r)) rowVisibility.set(r, shown(r));
    return rowVisibility.get(r);
  };
  for (const parent of parents) {
    if (outOfTime()) break;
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
      if (outOfTime()) break;
      if (all.length < 3 || shape === 'p' || shape === 'br') continue; // paragraphs in a row are prose, not a list
      // innerText leaves out scripts and what is hidden, which textContent would count.
      // ponytail: a row over 1,500 descendants is page layout, not a useful record. If a
      // real list reaches this size, teach the finder a cheaper way to identify its fields.
      const first = all.find((r) => rowShown(r) && rowText(r).length > 1);
      if (!first || moreThan(first, 1500)) continue;
      const rows = [];
      for (const r of all) {
        if (outOfTime()) break;
        if (rowShown(r) && rowText(r).length > 1) rows.push(r);
      }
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
    if (outOfTime()) break;
    // Rows with a class of their own are often spread over several parents (a grid in
    // columns or multiple shelves): merge them only when they sit outside page chrome
    // (never merging header/footer/sidebar menus) and share either a page-wide class or
    // the same parent container shape.
    const matches = shape.includes('.') ? queryAllDeep(root, shape) : [];
    if (matches.length && found.length > 1 && found.every((f) => !inAround(f.parent))) {
      const every = found.flatMap((f) => f.rows);
      if (matches.filter((r) => rowShown(r) && rowText(r).length > 1).length === every.length) {
        lists.push({ rows: every, buildSelector: () => briefest(root, shape, every.length) });
        continue;
      }
      if (new Set(found.map((f) => parentShape(f.parent))).size === 1) {
        let combined = '';
        for (const { parent, rows } of found) {
          if (combined) combined += ', ';
          combined += containerSelector(parent, shape, rows.length);
          if (combined.length > 500) break;
        }
        if (combined.length <= 500) {
          lists.push({ rows: every, buildSelector: () => combined });
          continue;
        }
      }
    }
    // A table with three cells per row has a candidate list in every row. Building
    // every path walks earlier siblings over and over. Only the winners need paths.
    for (const { parent, rows } of found) {
      const buildSelector = () => matches.length === rows.length ? briefest(root, shape, rows.length) : containerSelector(parent, shape, rows.length);
      lists.push({ rows, buildSelector });
    }
  }
  const weighted = [];
  for (const l of lists) {
    let weight = 0;
    for (const r of l.rows) {
      if (outOfTime()) break;
      weight += Math.min(norm(deepText(r)).length, 300);
    }
    if (outOfTime()) break;
    weighted.push({ ...l, count: l.rows.length, weight });
  }
  return weighted
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 12)
    .map(({ buildSelector, ...list }) => ({ ...list, selector: buildSelector(), fields: outOfTime() ? [] : fieldsOf(list.rows, deadline) }));
}

// The list a given element is a row of, or sits inside a row of.
export function listOf(lists, el) {
  for (const l of lists) {
    const i = l.rows.findIndex((r) => r === el || containsDeep(r, el));
    if (i >= 0) return { list: l, at: i + 1 };
  }
  return null;
}

// ───────────────────────── the brief ─────────────────────────
// Opening suggestions become user messages. Return only fixed categories,
// never a heading, class name or other words copied from the page.
const LIST_TYPES = [
  ['product', '.product, .product-card, [itemtype~="https://schema.org/Product"], [itemtype~="http://schema.org/Product"]'],
  ['job', '.job-listing, .job-card, [itemtype~="https://schema.org/JobPosting"], [itemtype~="http://schema.org/JobPosting"]'],
  ['story', '.story, tr.athing, [itemtype~="https://schema.org/NewsArticle"], [itemtype~="http://schema.org/NewsArticle"]'],
];

function listOffer(lists) {
  const list = lists.find((l) => !deepClosest(l.rows[0], AROUND));
  if (!list) return { rows: 0 };
  const sample = list.rows.slice(0, 3);
  const type = LIST_TYPES.find(([, selector]) => sample.every((r) => r.matches(selector)));
  return { rows: list.count, kind: type?.[0] };
}

// A few lines about the page, sent with the user's message, so the model can often go
// straight to the right tool without a first call to find its bearings.
// Build both the brief and the opening-suggestion summary from one DOM pass.
export function briefAndOffer(limit = 1500) {
  // Words from the page go to the model beside the user's own, so they must not be able to pass for
  // the harness's bracketed markers or start a line of their own.
  const tame = (s, n) => clip(String(s).replace(/[[\]]/g, ' ').replace(/\s+/g, ' '), n);
  const entries = buildIndex();
  const { heads, chars, acts } = asMap(entries);
  // ponytail: the automatic brief spends at most one second finding lists and returns those
  // completed by then. If this hides useful lists, move discovery off the page's main thread.
  const lists = findLists(document.body, 1000);
  const lines = [`${chars} characters of text; ${acts} things that can be clicked or typed into.`];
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
  return { brief: out, offer: { ...listOffer(lists), chars } };
}

export const brief = (limit = 1500) => briefAndOffer(limit).brief;
export const offer = () => briefAndOffer().offer;
