// Selecting an area: click an item or drag across several, then ask about it or use a skill.
import { SKIP, deepElementChildren, deepElementFromPoint, frameDocOf, isOwn, kindOf, outline, ref, sayingOf, send, shadowOf, shown, viewportRect } from './dom.js';
import { inLiveUi, layer, ui, whenUiGone } from './ui.js';
import { pickArea } from './area-picker.js';
import { glow } from '../glow.js';
import { h } from '../lib.js';

export let areaSelect = null;
// Our host was taken away: the selection in it ends. Its nodes are already gone, so the layer is not touched here.
whenUiGone(() => {
  areaSelect?.cleanup();
  areaSelect = null;
});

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
export function wordsIn(rect, limit = 3000, root = document.body) {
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
  const local = root.getBoundingClientRect();
  const view = viewportRect(root);
  walkScope(root, view.left - local.left, view.top - local.top);
  return lines.join('\n').slice(0, limit);
}

function labelFor(els) {
  if (els.length > 1) return `${els.length} items`;
  const says = sayingOf(els[0]);
  if (says) return `“${says}”`;
  const kind = kindOf(els[0]);
  return kind ? kind[0].toUpperCase() + kind.slice(1) : 'Selected area';
}

const ownWords = (els) => els.map((el) => wordsIn(viewportRect(el), 3000, el)).filter(Boolean).join('\n').slice(0, 3000);
const snapshot = (els, words) => ({
  label: labelFor(els),
  words,
  items: els.slice(0, 12).map((el) => ({ ref: ref(el), outline: outline(el, 3000) })),
});

export function clearAreaSelect() {
  areaSelect?.cleanup();
  areaSelect = null;
  layer().replaceChildren();
}

// Where the selection is on screen, as shares of the window's width (down as well as across), with everything of ours taken away so that none
// of it is in the picture. Null when nothing is selected.
export async function selectionOnScreen() {
  if (!areaSelect) return null;
  const rects = areaSelect.els?.().map(viewportRect).filter((r) => r.width && r.height);
  clearAreaSelect();
  // Two frames, so the page is drawn without us. A hidden tab draws none, so do not wait for ever.
  await Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 200))]);
  if (!rects) return null;
  const { offsetLeft, offsetTop, scale } = visualViewport;
  const x = (n) => ((n - offsetLeft) * scale) / innerWidth, y = (n) => ((n - offsetTop) * scale) / innerWidth;
  const full = [x(Math.min(...rects.map((r) => r.left))), y(Math.min(...rects.map((r) => r.top))), x(Math.max(...rects.map((r) => r.right))), y(Math.max(...rects.map((r) => r.bottom)))];
  const end = [1, innerHeight / innerWidth];
  const [left, top, right, bottom] = full.map((n, i) => Math.max(0, Math.min(n, end[i % 2])));
  return { left, top, right, bottom, cut: full.some((n, i) => n < -0.005 || n > end[i % 2] + 0.005) };
}

// `shade` dims the rest of the page, so what is selected stands out while the user writes.
export function mark(els, shade = null) {
  const marks = els.map((el) => {
    const node = h('div', { class: 'mark' });
    return { el, node };
  });
  // Behind whatever of ours is already showing, so a new outline never covers the question box.
  layer().prepend(...(shade ? [shade] : []), ...marks.map((m) => m.node));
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
    if (shade) {
      const holes = rects.map((r) => {
        const [l, t, b, e] = [(r.left - o.left) / s, (r.top - o.top) / s, (r.bottom - o.top) / s, (r.right - o.left) / s].map((n) => `${n}px`);
        return `, ${l} ${t}, ${e} ${t}, ${e} ${b}, ${l} ${b}, ${l} ${t}, 0 0`;
      });
      shade.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0${holes.join('')})`;
      shade.hidden = marks.some((m) => m.node.style.visibility === 'hidden') || !rects.some((r) => r.width && r.height);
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
    shade?.remove();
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
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (areaSelect?.closeMenu?.()) return; // Escape closes an open Skills menu first
      clearAreaSelect();
    }
  };
  addEventListener('keydown', onKey, true);
  const stop = pickArea((drag, items, sizes) => {
    const els = drag ? pick(drag) : items;
    if (!els.length) return clearAreaSelect();
    // Freeze the same words and references the user saw, even if the page
    // scrolls or redraws while they are typing. Without a box, only the items themselves are read.
    const selection = snapshot(els, drag ? wordsIn(drag) : ownWords(els));
    openBubble(els, selection, els.length === 1 && !drag ? sizes : [], onKey, Array.isArray(skills) ? skills : []);
  }, clearAreaSelect);
  areaSelect = {
    cleanup: () => {
      stop();
      removeEventListener('keydown', onKey, true);
    },
  };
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

function openBubble(els, selection, sizes, onKey, skills) {
  const shade = h('div', { class: 'shade' });
  let stopMarks = mark(els, shade);
  areaSelect = {
    cleanup: () => {
      stopMarks();
      closeBubble();
      removeEventListener('keydown', onKey, true);
    },
  };

  const input = h('textarea', { rows: 1, 'aria-label': 'Ask about the selection', placeholder: 'Ask about the selection…' });
  const askBtn = h('button', { type: 'button', class: 'ask', disabled: true, 'aria-label': 'Send', title: 'Send (Enter)' }, svgIcon('M12 19V5M5.5 11.5L12 5l6.5 6.5'));
  const attachBtn = h('button', { type: 'button', class: 'attach', title: 'Attach this selection to the chat so you can pick more' }, svgIcon('M12 5v14M5 12h14'), 'Add to chat');
  const snapBtn = h('button', { type: 'button', class: 'snap', title: 'Save a picture of this part to Downloads' }, svgIcon('M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.2 3.2 0 1 0 .01 0'), 'Snap');
  const cancelBtn = h('button', { type: 'button', class: 'x', 'aria-label': 'Cancel', title: 'Cancel (Esc)' }, svgIcon('M6 6l12 12M18 6L6 18'));
  // Skills ▾ runs one of the user's agent skills on the selection. No skills, no button.
  const skillsBtn = skills.length ? h('button', { type: 'button', class: 'skills', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: 'Use a skill on this selection' }, 'Skills ▾') : null;
  const items = skills.map((s) =>
    h('button', { type: 'button', role: 'menuitem', 'data-skill': String(s.name) }, String(s.title), s.servers?.length ? h('small', { text: ` → ${s.servers.join(', ')}` }) : null),
  );
  const menu = h('div', { class: 'menu', role: 'menu', hidden: '' }, ...items);
  // The outline shows what is selected. This says it to someone who cannot see it.
  const what = h('div', { class: 'what', role: 'status' });
  // The guess at what was meant can be wrong on any page, so the user can take in more of it or less.
  const lessBtn = h('button', { type: 'button', class: 'size', 'aria-label': 'Select less', title: 'Select less' }, '− Less');
  const moreBtn = h('button', { type: 'button', class: 'size', 'aria-label': 'Select more', title: 'Select more' }, '+ More');
  const head = h('div', { class: 'head' }, what, sizes.length > 1 ? lessBtn : null, sizes.length > 1 ? moreBtn : null, cancelBtn);
  const row = h('div', { class: 'row' }, skillsBtn, attachBtn, snapBtn, h('span', { class: 'grow' }), askBtn);
  const prompts = [
    ['Translate', 'Translate the selected text into English.'],
    ['Summarize', 'Summarize the selection in a few sentences.'],
    ['Explain', 'Explain the selection in plain language.'],
  ];
  const actions = prompts.map(([text]) => h('button', { type: 'button', text }));
  const quick = h('div', { class: 'quick' }, ...actions);
  const bubble = h('div', { class: 'bubble glow sheen' }, head, quick, input, row, menu);
  layer().append(bubble);
  let at = sizes.indexOf(els[0]);
  const describe = () => {
    what.textContent = `Selected: ${selection.label}`;
    quick.hidden = !selection.words;
    lessBtn.disabled = at <= 0;
    moreBtn.disabled = at >= sizes.length - 1;
  };
  describe();

  // Prefer open space beside the actual highlights, even when the user
  // clicked near the middle or the box expanded to fit several items.
  // `stay` keeps the box where it is as long as it covers none of the selection.
  const place = (stay) => {
    const { left: x0, top: y0, width, height } = bubble.getBoundingClientRect();
    // innerWidth counts the scrollbar, which would cover the edge of the box.
    const maxX = visualViewport.width * visualViewport.scale - width - 10, maxY = innerHeight - height - 10;
    const fit = (n, max) => Math.max(10, Math.min(n, max));
    const move = (x, y) => Object.assign(bubble.style, { left: fit(x, maxX) + 'px', top: fit(y, maxY) + 'px' });
    // The page can redraw and drop the items while the user types. Stay put then.
    const rects = els.map(viewportRect).filter((r) => r.width || r.height);
    if (!rects.length) return move(x0, y0);
    const left = Math.min(...rects.map(r => r.left)), right = Math.max(...rects.map(r => r.right));
    const top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.bottom));
    const clear = ([x, y]) => x + width + 6 <= left || x >= right + 6 || y + height + 6 <= top || y >= bottom + 6;
    const spots = [[left, bottom + 14], [left, top - height - 14], [right + 14, top], [left - width - 14, top]];
    if (stay) spots.unshift([x0, y0]);
    // A selection that fills the window leaves no room beside it. Its last corner hides the least.
    move(...(spots.map(([x, y]) => [fit(x, maxX), fit(y, maxY)]).find(clear) ?? [right - width - 14, maxY]));
  };
  const follow = () => place(false);
  const observer = new ResizeObserver(() => place(true));
  observer.observe(bubble);
  addEventListener('resize', follow);
  addEventListener('scroll', follow, { capture: true, passive: true });
  follow();
  glow(ui());
  // The timer can run late. Do not pull the user back out of the skills menu.
  setTimeout(() => bubble.contains(input.getRootNode().activeElement) || input.focus(), 0);
  if (!CSS.supports('field-sizing', 'content')) {
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
    });
  }

  const update = () => {
    askBtn.disabled = !input.value.trim();
    // Never overwrite a question the user has written or edited.
    const custom = !askBtn.disabled && !prompts.some(([, text]) => text === input.value);
    for (const action of actions) action.disabled = custom;
  };
  input.addEventListener('input', update);

  const closeBubble = () => {
    observer.disconnect();
    removeEventListener('resize', follow);
    removeEventListener('scroll', follow, true);
    bubble.remove();
    shade.remove();
  };

  // The panel takes the picture. It asks for the place first, which also closes this box.
  const snap = () => send({ type: 'areaSelect:done', action: 'snap' });

  const ask = () => {
    const prompt = input.value.trim();
    if (!prompt) return;
    closeBubble();
    send({ type: 'areaSelect:done', action: 'ask', prompt, selection });
  };

  const openMenu = (open) => {
    menu.hidden = !open;
    skillsBtn?.setAttribute('aria-expanded', String(open));
    if (open) {
      place(true);
      items[0]?.focus();
    }
  };
  areaSelect.els = () => els;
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
  actions.forEach((button, i) => button.addEventListener('click', real(() => {
    input.value = prompts[i][1];
    update();
    input.focus();
    input.select();
  })));
  const resize = (step) => {
    const next = sizes[at + step];
    if (!next?.isConnected) return;
    at += step;
    els = [next];
    selection = snapshot(els, ownWords(els));
    stopMarks();
    stopMarks = mark(els, shade);
    describe();
    place(true);
    // A disabled button drops the focus onto the page.
    if (lessBtn.disabled || moreBtn.disabled) input.focus();
  };
  lessBtn.addEventListener('click', real(() => resize(-1)));
  moreBtn.addEventListener('click', real(() => resize(1)));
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
      closeBubble();
      send({ type: 'areaSelect:done', action: 'skill', skill: skills[i].name, prompt, selection });
    })),
  );

  const attach = () => {
    const prompt = input.value.trim();
    closeBubble();
    send({ type: 'areaSelect:done', action: 'attach', prompt, selection });
  };

  askBtn.addEventListener('click', real(ask));
  attachBtn.addEventListener('click', real(attach));
  snapBtn.addEventListener('click', real(snap));
  cancelBtn.addEventListener('click', real(clearAreaSelect));
  input.addEventListener('keydown', (e) => {
    if (!e.isTrusted || !inLiveUi(bubble) || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    ask();
  });
}
