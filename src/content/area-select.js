// Selecting an area: drag a box around part of the page, then ask about it or use a skill.
import { SKIP, deepElementChildren, frameDocOf, isOwn, kindOf, outline, ref, sayingOf, send, shadowOf, shown, viewportRect } from './dom.js';
import { inLiveUi, layer, ui, whenUiGone } from './ui.js';
import { glow } from '../glow.js';
import { h } from '../lib.js';

export let areaSelect = null;
// Our host was taken away: the selection in it ends. Its nodes are already gone, so the layer is not touched here.
whenUiGone(() => {
  areaSelect?.cleanup();
  areaSelect = null;
});

function deepElementFromPoint(x, y) {
  let doc = document;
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
    const fd = frameDocOf(el);
    if (fd?.elementFromPoint) {
      const fr = el.getBoundingClientRect();
      cx -= fr.left;
      cy -= fr.top;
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

function pick(rect) {
  const out = [];
  const overlap = (r) => {
    const w = Math.min(r.right, rect.right) - Math.max(r.left, rect.left);
    const ht = Math.min(r.bottom, rect.bottom) - Math.max(r.top, rect.top);
    return w > 0 && ht > 0 ? w * ht : 0;
  };
  (function visit(el) {
    for (const c of deepElementChildren(el)) {
      if (out.length >= 40) return;
      if (SKIP.has(c.tagName) || isOwn(c) || !shown(c)) continue;
      const r = viewportRect(c);
      const area = r.width * r.height;
      const inside = area ? overlap(r) : 0;
      if (area && inside / area >= 0.6 && !frameDocOf(c)) out.push(c);
      else if (inside > 0 || !area) visit(c);
    }
  })(document.body);
  if (!out.length) {
    const el = deepElementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
    if (el && !isOwn(el) && el !== document.documentElement) out.push(el);
  }
  return out;
}

// The words inside the box itself, line by line. The elements picked above are whole parts of
// the page and often reach well outside what was drawn; this is what the user actually circled.
export function wordsIn(rect, limit = 3000) {
  const lines = [];
  let size = 0;
  const walkScope = (root, dx, dy) => {
    if (!root || size >= limit) return;
    const doc = root.ownerDocument || document;
    const range = doc.createRange();
    const inside = (r) => {
      const cx = (r.left + r.right) / 2 + dx;
      const cy = (r.top + r.bottom) / 2 + dy;
      return r.width > 0 && r.height > 0 && cx >= rect.left && cx <= rect.right && cy >= rect.top && cy <= rect.bottom;
    };
    const visit = (node) => {
      if (size >= limit || !node) return;
      if (node.nodeType === 3) {
        const text = node.nodeValue.replace(/\s+/g, ' ').trim();
        const host = node.parentElement;
        if (!text || !host || SKIP.has(host.tagName) || isOwn(host) || !shown(host)) return;
        range.selectNodeContents(node);
        // A long paragraph is many line boxes: it counts when most of them sit in the box.
        const boxes = [...range.getClientRects()];
        if (!boxes.length || boxes.filter(inside).length * 2 < boxes.length) return;
        lines.push(text);
        size += text.length;
        return;
      }
      if (node.nodeType === 1) {
        if (SKIP.has(node.tagName) || isOwn(node) || !shown(node)) return;
        const fd = frameDocOf(node);
        if (fd) {
          const fr = node.getBoundingClientRect();
          walkScope(fd.body, dx + fr.left, dy + fr.top);
          return;
        }
        const sh = shadowOf(node);
        if (sh) {
          for (const c of sh.childNodes) {
            if (c.nodeName === 'SLOT') {
              const assigned = c.assignedNodes({ flatten: true });
              for (const a of assigned.length ? assigned : c.childNodes) visit(a);
            } else visit(c);
          }
          return;
        }
      }
      for (const c of node.childNodes) visit(c);
    };
    visit(root);
  };
  walkScope(document.body, 0, 0);
  return lines.join('\n').slice(0, limit);
}

function labelFor(els) {
  if (els.length > 1) return `${els.length} items`;
  const says = sayingOf(els[0]);
  if (says) return `“${says}”`;
  const kind = kindOf(els[0]);
  return kind ? kind[0].toUpperCase() + kind.slice(1) : 'Selected area';
}

export function clearAreaSelect() {
  areaSelect?.cleanup();
  areaSelect = null;
  layer().replaceChildren();
}

export function mark(els) {
  const marks = els.map((el) => {
    const node = h('div', { class: 'mark' });
    return { el, node };
  });
  layer().append(...marks.map((m) => m.node));
  let raf = 0;
  const sync = () => {
    raf = 0;
    // The outline was taken away (we stopped fighting a page for our host, or the page removed it): stop looking,
    // before ui() below would put the host back or make a new one for nothing.
    if (!marks.some((m) => m.node.isConnected)) return stop();
    const host = ui().host; // puts our host back on <html> if the page moved it since the outline was drawn
    // A transform on <html> carries our host as well, so place each outline in the host's own coordinates.
    const o = host.getBoundingClientRect();
    const s = host.offsetWidth ? o.width / host.offsetWidth : 1;
    // Batch all layout reads before style writes to avoid layout thrashing.
    const rects = marks.map(({ el }) => viewportRect(el));
    for (let i = 0; i < marks.length; i++) {
      const r = rects[i];
      Object.assign(marks[i].node.style, { left: (r.left - o.left) / s - 3 + 'px', top: (r.top - o.top) / s - 3 + 'px', width: r.width / s + 6 + 'px', height: r.height / s + 6 + 'px', visibility: '' });
    }
    // Rotated, skewed or in perspective, an outline cannot be put on its target. None is honest; one beside it is not.
    for (let i = 0; i < marks.length; i++) {
      const b = marks[i].node.getBoundingClientRect();
      const r = rects[i];
      const off = Math.max(Math.abs(b.left + 3 * s - r.left), Math.abs(b.top + 3 * s - r.top), Math.abs(b.width - 6 * s - r.width), Math.abs(b.height - 6 * s - r.height));
      if (off > 2) marks[i].node.style.visibility = 'hidden';
    }
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(sync);
  };
  let again = 0;
  const stop = () => {
    clearInterval(again);
    if (raf) cancelAnimationFrame(raf);
    removeEventListener('scroll', schedule, true);
    removeEventListener('resize', schedule);
    for (const { node } of marks) node.remove();
  };
  sync();
  addEventListener('scroll', schedule, { capture: true, passive: true });
  addEventListener('resize', schedule, { passive: true });
  // A page can move the target, or undo what hid the outline, with no scroll or resize to tell us. An outline
  // shows only while the user is being asked, so looking again a few times a second for that long is cheap.
  again = setInterval(schedule, 250);
  return stop;
}

// `skills` are the switched-on agent skills, handed over by the panel: [{ name, title, servers }].
export function startAreaSelect(skills = []) {
  clearAreaSelect();
  const box = h('div', { class: 'box', hidden: '' });
  const veil = h(
    'div',
    { class: 'veil' },
    h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' }, h('b', { text: 'Drag a box' }), ' around the part you mean', h('span', { text: 'Esc to cancel' })),
    box,
  );
  layer().append(veil);

  let start = null;
  let dragRaf = 0;
  let pendingRect = null;
  const flushDrag = () => {
    dragRaf = 0;
    if (!pendingRect) return;
    const r = pendingRect;
    pendingRect = null;
    box.hidden = false;
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  const cancelDrag = () => {
    if (dragRaf) {
      cancelAnimationFrame(dragRaf);
      dragRaf = 0;
    }
    pendingRect = null;
    start = null;
    box.hidden = true;
  };
  const rectOf = (e) => {
    const x1 = Math.min(start.x, e.clientX), y1 = Math.min(start.y, e.clientY);
    const x2 = Math.max(start.x, e.clientX), y2 = Math.max(start.y, e.clientY);
    return { left: x1, top: y1, right: x2, bottom: y2, width: x2 - x1, height: y2 - y1 };
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (areaSelect?.closeMenu?.()) return; // Escape closes an open Skills menu first
      clearAreaSelect();
    }
  };
  addEventListener('keydown', onKey, true);
  areaSelect = {
    cleanup: () => {
      cancelDrag();
      removeEventListener('keydown', onKey, true);
    },
  };

  veil.addEventListener('pointerdown', (e) => {
    if (start) return;
    e.preventDefault();
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try { veil.setPointerCapture(e.pointerId); } catch {}
  });
  veil.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    pendingRect = rectOf(e);
    if (!dragRaf) dragRaf = requestAnimationFrame(flushDrag);
  });
  veil.addEventListener('pointercancel', (e) => {
    if (start && e.pointerId === start.id) cancelDrag();
  });
  veil.addEventListener('lostpointercapture', () => {
    if (start) cancelDrag();
  });
  veil.addEventListener('pointerup', (e) => {
    if (!start || e.pointerId !== start.id) return;
    if (dragRaf) {
      cancelAnimationFrame(dragRaf);
      dragRaf = 0;
    }
    pendingRect = null;
    let r = rectOf(e);
    if (r.width < 8 || r.height < 8) r = { left: e.clientX - 1, top: e.clientY - 1, right: e.clientX + 1, bottom: e.clientY + 1, width: 2, height: 2 };
    start = null;
    veil.remove();
    const els = pick(r);
    if (!els.length) return clearAreaSelect();
    openBubble(els, r, onKey, Array.isArray(skills) ? skills : []);
  });
}

const SVG = 'http://www.w3.org/2000/svg';
function svgIcon(d) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function openBubble(els, rect, onKey, skills) {
  const stopMarks = mark(els);
  areaSelect = {
    cleanup: () => {
      stopMarks();
      removeEventListener('keydown', onKey, true);
    },
  };

  const input = h('textarea', { rows: 2, 'aria-label': 'Ask about this area', placeholder: 'Ask about this area…' });
  const askBtn = h('button', { type: 'button', class: 'ask', 'aria-label': 'Send', title: 'Send (Enter)' }, svgIcon('M12 19V5M5.5 11.5L12 5l6.5 6.5'));
  const attachBtn = h('button', { type: 'button', class: 'attach', title: 'Attach this selection to the chat so you can pick more' }, svgIcon('M12 5v14M5 12h14'), 'Add to chat');
  const cancelBtn = h('button', { type: 'button', class: 'x', 'aria-label': 'Cancel', title: 'Cancel (Esc)' }, svgIcon('M6 6l12 12M18 6L6 18'));
  // Skills ▾ runs one of the user's agent skills on the selection. No skills, no button.
  const skillsBtn = skills.length ? h('button', { type: 'button', class: 'skills', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: 'Use a skill on this selection' }, 'Skills ▾') : null;
  const items = skills.map((s) =>
    h('button', { type: 'button', role: 'menuitem', 'data-skill': String(s.name) }, String(s.title), s.servers?.length ? h('small', { text: ` → ${s.servers.join(', ')}` }) : null),
  );
  const menu = h('div', { class: 'menu', role: 'menu', hidden: '' }, ...items);
  const head = h('div', { class: 'head' }, h('div', { class: 'what', text: labelFor(els) }), cancelBtn);
  const row = h('div', { class: 'row' }, skillsBtn, attachBtn, h('span', { class: 'grow' }), askBtn);
  const bubble = h('div', { class: 'bubble glow sheen' }, head, input, row, menu);

  const left = Math.min(Math.max(rect.left, 10), Math.max(innerWidth - 350, 10));
  const below = rect.bottom + 12;
  const top = below + 170 < innerHeight ? below : Math.max(rect.top - 170, 10);
  Object.assign(bubble.style, { left: left + 'px', top: top + 'px' });
  layer().append(bubble);
  const clampBubble = () => {
    const r = bubble.getBoundingClientRect();
    const maxTop = Math.max(10, innerHeight - r.height - 10);
    const maxLeft = Math.max(10, innerWidth - r.width - 10);
    if (r.bottom > innerHeight - 10) bubble.style.top = maxTop + 'px';
    if (r.right > innerWidth - 10) bubble.style.left = maxLeft + 'px';
  };
  clampBubble();
  glow(ui());
  // The timer can run late. Do not pull the user back out of the skills menu.
  setTimeout(() => bubble.contains(input.getRootNode().activeElement) || input.focus(), 0);
  if (!CSS.supports('field-sizing', 'content')) {
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
    });
  }

  const selection = () => ({
    label: labelFor(els),
    words: wordsIn(rect),
    items: els.slice(0, 12).map((el) => ({ ref: ref(el), outline: outline(el, 3000) })),
  });

  const ask = () => {
    const prompt = input.value.trim();
    bubble.remove();
    send({ type: 'areaSelect:done', action: prompt ? 'ask' : 'attach', prompt, selection: selection() });
  };

  const openMenu = (open) => {
    menu.hidden = !open;
    skillsBtn?.setAttribute('aria-expanded', String(open));
    if (open) {
      clampBubble();
      items[0]?.focus();
    }
  };
  areaSelect.closeMenu = () => {
    if (menu.hidden) return false;
    openMenu(false);
    skillsBtn.focus();
    return true;
  };
  // The box sits in the page's DOM, so the page can reach it and fire synthetic events.
  // Only a real click or key press from the user may act; isTrusted is false for script-made events.
  // And only while the box is in our live interface, not in a host the page took away and put back.
  const real = (fn) => (e) => e.isTrusted && inLiveUi(bubble) && fn(e);
  skillsBtn?.addEventListener('click', real(() => openMenu(menu.hidden)));
  menu.addEventListener('keydown', (e) => {
    const at = items.indexOf(e.target);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    }
  });
  items.forEach((item, i) =>
    item.addEventListener('click', real(() => {
      const prompt = input.value.trim();
      bubble.remove();
      send({ type: 'areaSelect:done', action: 'skill', skill: skills[i].name, prompt, selection: selection() });
    })),
  );

  const attach = () => {
    const prompt = input.value.trim();
    bubble.remove();
    send({ type: 'areaSelect:done', action: 'attach', prompt, selection: selection() });
  };

  askBtn.addEventListener('click', real(ask));
  attachBtn.addEventListener('click', real(attach));
  cancelBtn.addEventListener('click', real(clearAreaSelect));
  input.addEventListener('keydown', (e) => {
    if (!e.isTrusted || !inLiveUi(bubble) || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    ask();
  });
}
