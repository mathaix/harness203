// harness203's own layer on top of the page, kept in a shadow root.
// Shares the same adaptive Alabaster & Obsidian palette and composer anatomy as the side panel.
import { GLOW_CSS } from '../glow.js';
import { h } from '../lib.js';
import { claimHost } from './dom.js';

const UI_CSS = `
  :host {
    /* Every property important: inside a shadow root an important rule wins over the page's own important styles
       on the host, so a page cannot move, scale, hide or fade our interface, or make it catch the pointer. The
       colours too: all does not reset custom properties, so a page could otherwise set --accent to transparent. */
    all: initial !important;
    position: fixed !important;
    inset: 0 !important;
    z-index: 2147483647 !important;
    pointer-events: none !important;
    color-scheme: dark light !important;
    --bg: #0e0d0c !important;
    --panel: #161513 !important;
    --raised: #201e1b !important;
    --line: #2f2c28 !important;
    --text: #f5f3ef !important;
    --muted: #a8a298 !important;
    --accent: #f59e0b !important;
    --accent-ink: #0e0d0c !important;
    --cta: #f5f3ef !important;
    --cta-ink: #0e0d0c !important;
    --bad: #f87171 !important;
    --bevel: inset 0 1px 0 color-mix(in oklab, #ffffff 7%, transparent) !important;
    --shadow: 0 14px 40px rgba(0, 0, 0, 0.5), 0 2px 10px rgba(0, 0, 0, 0.3), var(--bevel) !important;
    font: 13px/1.5 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif !important;
    color: var(--text) !important;
  }
  @media (prefers-color-scheme: light) {
    :host {
      --bg: #f9f7f3 !important;
      --panel: #ffffff !important;
      --raised: #f2efe9 !important;
      --line: #e2ddd4 !important;
      --text: #1c1917 !important;
      --muted: #5c564f !important;
      --accent: #9a3412 !important;
      --accent-ink: #ffffff !important;
      --cta: #1c1917 !important;
      --cta-ink: #faf9f6 !important;
      --bad: #b91c1c !important;
      --bevel: inset 0 1px 0 rgba(255, 255, 255, 0.9) !important;
      --shadow: 0 16px 42px rgba(28, 25, 23, 0.16), 0 2px 10px rgba(28, 25, 23, 0.08), var(--bevel) !important;
    }
  }
  * { box-sizing: border-box; }
  .icon { width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; display: block; }
  .veil { position: fixed; inset: 0; cursor: pointer; pointer-events: auto; touch-action: none; user-select: none; }
  .hint, .rec {
    position: fixed;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
    max-width: calc(100vw - 20px);
    padding: 7px 14px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--text);
    box-shadow: var(--shadow);
    text-align: center;
    font-size: 12.5px;
  }
  .hint { cursor: default; width: max-content; font-size: 14px; padding: 6px 8px 6px 16px; }
  .hint b { color: var(--accent); font-weight: 600; }
  .hint button, .quick button {
    font: inherit; font-size: 13px; font-weight: 500; color: var(--text);
    cursor: pointer; padding: 6px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--raised);
  }
  .hint button { border-radius: 999px; padding-inline: 12px; }
  .quick { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
  .hint button:hover, .quick button:enabled:hover { background: color-mix(in oklab, var(--accent) 12%, var(--raised)); }
  .bubble button:disabled { opacity: .55; cursor: default; }
  .rec i { width: 9px; height: 9px; border-radius: 50%; background: var(--bad); animation: blink 1.1s infinite alternate; }
  .rec b { font-weight: 600; }
  .rec span { padding-left: 8px; border-left: 1px solid var(--line); color: var(--muted); }
  @keyframes blink { to { opacity: 0.35; } }
  .box { pointer-events: none; position: fixed; border: 1.5px dashed var(--accent); border-radius: 8px; box-shadow: 0 0 0 9999px rgba(14, 13, 12, 0.28); }
  .box.preview { border: 2px solid var(--accent); border-radius: 6px; box-shadow: 0 0 0 9999px rgba(14, 13, 12, 0.15); }
  .shade { position: fixed; inset: 0; background: rgba(14, 13, 12, 0.3); }
  .shade[hidden], .quick[hidden] { display: none; }
  /* The dimmed page already shows what is selected. A tint would only make it harder to read. */
  .shade ~ .mark { border-width: 2px; background: none; }
  .mark { position: fixed; border: 1.5px solid var(--accent); border-radius: 6px; background: color-mix(in oklab, var(--accent) 12%, transparent); }

  /* Area prompt bubble — mirrors #composer .box in the side panel. */
  .bubble {
    position: fixed;
    width: min(340px, calc(100vw - 20px));
    max-height: calc(100vh - 20px);
    overflow: auto;
    padding: 9px 10px 8px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--panel);
    pointer-events: auto;
    box-shadow: var(--shadow);
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }
  .bubble:focus-within {
    border-color: color-mix(in oklab, var(--accent) 65%, var(--line));
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 14%, transparent), var(--shadow);
  }
  .bubble .head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
  }
  .bubble .what {
    display: block;
    min-width: 0;
    padding-left: 4px;
    font-size: 12.5px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bubble .size {
    flex: none; font: inherit; font-size: 12px; color: var(--muted); cursor: pointer; white-space: nowrap;
    min-block-size: 24px; padding: 2px 6px; border: 0; border-radius: 6px; background: none;
  }
  .bubble .what + .size { margin-left: auto; }
  .bubble .size + .x { margin-left: 0; }
  .bubble .size:enabled:hover { color: var(--text); background: var(--raised); }
  .bubble .x {
    all: unset;
    cursor: pointer;
    margin-left: auto;
    flex: none;
    width: 24px;
    height: 24px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    color: var(--muted);
    transition: background-color 120ms ease, color 120ms ease;
  }
  .bubble .x:hover { color: var(--text); background: var(--raised); }
  .bubble textarea {
    display: block;
    width: 100%;
    height: auto;
    field-sizing: content;
    min-height: 30px;
    max-height: 140px;
    resize: none;
    border: 0;
    outline: 0;
    padding: 2px 4px 6px;
    background: transparent;
    color: var(--text);
    font: inherit;
  }
  .bubble textarea::placeholder { color: var(--muted); }
  .bubble .row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
  }
  .bubble .grow { flex: 1; min-width: 0; }
  .bubble .skills {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-block-size: 28px;
    padding: 4px 9px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--text);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .bubble .skills:hover, .bubble .skills[aria-expanded='true'] {
    background: color-mix(in oklab, var(--accent) 12%, var(--raised));
  }
  .bubble .attach {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-block-size: 28px;
    padding: 4px 9px;
    border-radius: 7px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .bubble .attach .icon { width: 13px; height: 13px; }
  .bubble .attach:hover { color: var(--text); background: var(--raised); }
  .bubble .ask {
    all: unset;
    cursor: pointer;
    flex: none;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    display: grid;
    place-items: center;
    background: var(--cta);
    color: var(--cta-ink);
    transition: opacity 120ms ease, transform 120ms ease;
  }
  .bubble .ask:hover { opacity: 0.88; }
  .bubble .ask .icon { width: 16px; height: 16px; stroke-width: 2.3; }
  .bubble button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .bubble .menu {
    display: grid;
    gap: 2px;
    max-height: 220px;
    overflow-y: auto;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .bubble .menu[hidden] { display: none; }
  .bubble .menu button {
    all: unset;
    cursor: pointer;
    display: block;
    min-block-size: 28px;
    padding: 6px 9px;
    border-radius: 8px;
    color: var(--text);
    font-size: 12px;
    font-weight: 500;
  }
  .bubble .menu button:focus, .bubble .menu button:hover { background: var(--raised); outline: none; }
  .bubble .menu button:focus-visible { outline: 1.5px solid var(--accent); }
  .bubble .menu small { color: var(--muted); font-weight: 400; }
  @media (prefers-reduced-motion: reduce) {
    .rec i { animation: none; }
    .bubble, .bubble .x, .bubble .skills, .bubble .attach, .bubble .ask { transition: none; }
  }${GLOW_CSS}`;

let uiRoot = null;
let uiSheet = null;
// What to stop when the page takes our host away, such as a selection in progress.
const gone = new Set();
export const whenUiGone = (fn) => gone.add(fn);
// Whether a node of ours sits in the live interface, not in a host the page took away.
export const inLiveUi = (node) => !!uiRoot?.host.isConnected && node.getRootNode() === uiRoot;

// Our host belongs directly on <html>: under an element of the page's, that element's transform, zoom or opacity
// would move or hide what we draw. If the page moved it, it goes back.
const placeHost = () => {
  const host = uiRoot?.host;
  if (host?.isConnected && host.parentNode !== document.documentElement) document.documentElement.append(host);
};
// While something of ours is showing (an outline while the user is asked, the veil, the box, the recording badge),
// the page may move the host at any moment, so it is watched and put back at once. With nothing showing, the
// watch stops at the page's next change.
const showing = () => !!uiRoot?.host.isConnected && !!uiRoot.querySelector('.layer > *, .rec');
let watching = false;
let placing = 0;
let putBacks = [];
const watch = new MutationObserver(() => {
  if (!showing()) {
    watch.disconnect();
    watching = false;
    return;
  }
  // Never put it back from inside this callback: a page observer that moves it away again would fight ours in
  // microtasks forever. One put-back a frame, and after 5 in 2 seconds we stop and take away what we show
  // (outline, veil, box): no outline is honest, a fight is not.
  if (placing || uiRoot.host.parentNode === document.documentElement) return;
  placing = requestAnimationFrame(() => {
    placing = 0;
    const now = performance.now();
    putBacks = putBacks.filter((t) => now - t < 2000);
    if (putBacks.length < 5) {
      putBacks.push(now);
      return placeHost();
    }
    watch.disconnect();
    watching = false;
    uiRoot.querySelector('.layer')?.replaceChildren();
    for (const fn of gone) fn();
  });
});

// Every outline, veil, box and badge is shown through here, so the host's place is checked each time it is used.
export function ui() {
  if (!watching) {
    watch.observe(document, { childList: true, subtree: true });
    watching = true;
  }
  if (uiRoot && uiRoot.host.isConnected) {
    placeHost();
    return uiRoot;
  }
  // The page took our host away. Empty it before making a new one, so that if the page puts it back it is a shell
  // with none of our controls in it.
  if (uiRoot) {
    uiRoot.replaceChildren();
    for (const fn of gone) fn();
  }
  // A plain div: a page can define a custom element under any hyphenated name, and its constructor would then run when
  // we make one, handing the page the element. No page can define div.
  const host = document.createElement('div');
  // Closed, and held only here: a page script cannot reach in to add something that would pass as ours.
  // Claimed only once the root is ours: if attaching fails, nothing is claimed.
  const root = host.attachShadow({ mode: 'closed' });
  claimHost(host);
  uiRoot = root;
  try {
    if (!uiSheet) {
      uiSheet = new CSSStyleSheet();
      uiSheet.replaceSync(UI_CSS);
    }
    uiRoot.adoptedStyleSheets = [uiSheet];
    uiRoot.append(h('div', { class: 'layer' }));
  } catch {
    uiRoot.append(h('style', { text: UI_CSS }), h('div', { class: 'layer' }));
  }
  for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, (e) => e.stopPropagation());
  document.documentElement.append(host);
  return uiRoot;
}

export const layer = () => ui().querySelector('.layer');
