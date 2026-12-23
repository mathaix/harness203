// The picker only previews page geometry. Read content once the user chooses an area.
import { deepElementFromPoint, isOwn, shown, viewportRect } from './dom.js';
import { h } from '../lib.js';
import { layer, inLiveUi } from './ui.js';

const CONTROL = 'button,input,textarea,select,[role="button"]';
const TEXT = 'p,h1,h2,h3,h4,h5,h6,li,dt,dd,pre,blockquote,figcaption,[role="heading"]';
// Many emails and older sites lay out the whole page with tables. Only one with headings or a caption holds data.
const DATA_TABLE = 'table:not([role="presentation"],[role="none"]):has(th,caption),[role="table"],[role="grid"]';

// A product card in a list is one item. A whole product page, marked the same way, is not.
function productCard(hit) {
  const el = hit.closest('[itemtype$="/Product"]:not(:has(h1))');
  const r = el?.getBoundingClientRect();
  return r && r.width * r.height < (innerWidth * innerHeight) / 2 ? el : null;
}

// One of several alike side by side, such as list rows or menu links, is an item of its own.
const hasTwin = (el) => [...(el.parentElement?.children ?? [])].some((o) => o !== el && o.tagName === el.tagName && o.getAttribute('class') === el.getAttribute('class'));
const isInline = (el) => /^(inline|contents)/.test(getComputedStyle(el).display);
const inMenu = (el) => !!el.closest('nav,[role="navigation"],[role="menu"],[role="menubar"],[role="tablist"]');

// A few words in a link or a bold run are rarely what the user means: take the line they belong to.
// Links in a menu are the exception, as each one stands alone.
// A short line on its own, such as a price or a name, takes the small block around it.
function textBlock(hit) {
  let el = hit.closest(TEXT);
  const above = (e) => (e.parentElement?.matches('html,body') ? null : e.parentElement);
  if (!el) for (el = hit; above(el) && isInline(el) && !(inMenu(el) && hasTwin(el));) el = above(el);
  const low = (e) => e && viewportRect(e).height <= innerHeight / 4;
  const isShort = (e) => { const n = e.textContent.trim().length; return n > 0 && n < 40; };
  while (low(above(el)) && isShort(el) && !hasTwin(el)) el = above(el);
  return el;
}

function hitAt(veil, x, y) {
  let hit;
  // Look through the overlay synchronously. The real pointer stays on the veil,
  // including when the item underneath is a link or a submit button.
  veil.style.pointerEvents = 'none';
  try {
    hit = deepElementFromPoint(x, y);
  } finally {
    veil.style.pointerEvents = '';
  }
  return !hit || isOwn(hit) || hit.matches('html,body') ? null : hit;
}

// Keep a paragraph together across inline formatting, a table across cells and a
// product across its title and price. A picture or control can be picked on its own.
function itemAt(veil, x, y) {
  const hit = hitAt(veil, x, y);
  if (!hit) return null;
  // An icon inside a button stands for the button.
  const el = hit.closest('img,video,canvas') || hit.closest(CONTROL) || hit.closest('svg,[role="img"]')
    || hit.closest(DATA_TABLE) || productCard(hit) || textBlock(hit);
  return el.getClientRects().length && shown(el) ? el : hit;
}

// What else the user could have meant at this point, from the smallest piece to the largest block around it.
function sizesAt(hit, item) {
  const sizes = [];
  let last = null;
  for (let el = hit; el && !el.matches('html,body'); el = el.parentElement || el.getRootNode().host) {
    const r = viewportRect(el);
    if (el !== item && (!r.width || !r.height)) continue;
    // A wrapper of the same size would look as if the button did nothing.
    if (last && Math.abs(r.width - last.width) < 8 && Math.abs(r.height - last.height) < 8) {
      if (el === item) sizes[sizes.length - 1] = el;
      continue;
    }
    sizes.push(el);
    last = r;
  }
  return sizes;
}

// A drag along one line has no area to measure, so it takes each item it passed over.
function itemsAlong(veil, a, b) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
  const found = new Set();
  for (let i = 0; i <= steps; i++) found.add(itemAt(veil, a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps));
  found.delete(null);
  // The gap between two items belongs to whatever holds them both. Leave that out, and a link inside a paragraph already taken.
  const all = [...found];
  const items = all.filter((el) => el.matches(TEXT) || !all.some((other) => other !== el && el.contains(other)));
  return items.filter((el) => !items.some((other) => other !== el && other.contains(el))).slice(0, 40);
}

export function pickArea(onPick, onCancel) {
  const box = h('div', { class: 'box', hidden: '' });
  const cancel = h('button', { type: 'button', text: 'Cancel', title: 'Cancel (Esc)' });
  const hint = h('div', { class: 'hint' },
    h('span', { role: 'status' }, h('b', { text: 'Click what you want to ask about' }), ' or drag across several things'), cancel);
  const veil = h('div', { class: 'veil' }, box, hint);
  layer().append(veil);
  let start = null;
  let point = null;
  let frame = 0;

  const dragRect = () => {
    const left = Math.min(start.x, point.x), right = Math.max(start.x, point.x);
    const top = Math.min(start.y, point.y), bottom = Math.max(start.y, point.y);
    if (right - left < 8 && bottom - top < 8) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const paint = () => {
    frame = 0;
    if (!point || !inLiveUi(veil)) return;
    const drag = start && dragRect();
    const item = !drag && (start ? start.item : itemAt(veil, point.x, point.y));
    if (!drag && !item) {
      box.hidden = true;
      return;
    }
    const r = drag || viewportRect(item);
    const pad = drag ? 0 : 3;
    box.classList.toggle('preview', !drag);
    box.hidden = false;
    Object.assign(box.style, { left: r.left - pad + 'px', top: r.top - pad + 'px',
      width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
  };
  const schedule = () => {
    if (point && !frame) frame = requestAnimationFrame(paint);
  };
  const reset = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    point = start = null;
    box.hidden = true;
  };
  const stop = () => {
    reset();
    removeEventListener('scroll', schedule, true);
    removeEventListener('resize', schedule);
    veil.remove();
  };
  addEventListener('scroll', schedule, { capture: true, passive: true });
  addEventListener('resize', schedule);
  cancel.addEventListener('click', (e) => {
    if (e.isTrusted && inLiveUi(veil)) onCancel();
  });
  veil.addEventListener('pointerdown', (e) => {
    if (start || !e.isTrusted || !e.isPrimary || e.button !== 0 || hint.contains(e.target)) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    start = { x, y, id: e.pointerId, item: itemAt(veil, x, y) };
    point = { x, y };
    try { veil.setPointerCapture(e.pointerId); } catch {}
    schedule();
  });
  veil.addEventListener('pointermove', (e) => {
    if (!e.isTrusted || !e.isPrimary || (start && start.id !== e.pointerId)) return;
    if (!start && hint.contains(e.target)) return reset();
    point = { x: e.clientX, y: e.clientY };
    schedule();
  });
  veil.addEventListener('pointerleave', () => { if (!start) reset(); });
  for (const event of ['pointercancel', 'lostpointercapture']) {
    veil.addEventListener(event, (e) => { if (start?.id === e.pointerId) reset(); });
  }
  veil.addEventListener('pointerup', (e) => {
    if (!e.isTrusted || !start || start.id !== e.pointerId || !inLiveUi(veil)) return;
    point = { x: e.clientX, y: e.clientY };
    const drag = dragRect();
    const item = start.item;
    // If the page changed under the pointer, keep picking instead of taking its replacement.
    if (!drag && (!item || itemAt(veil, point.x, point.y) !== item)) return reset();
    const line = drag && Math.min(drag.width, drag.height) < 8;
    const items = line ? itemsAlong(veil, start, point) : [item];
    if (!items.length) return reset();
    const sizes = drag ? items : sizesAt(hitAt(veil, start.x, start.y), item);
    stop();
    onPick(line ? null : drag, items, sizes);
  });
  return stop;
}
