// harness203 content script: answers the panel. Bundled by build.mjs into extension/content.js.
import { hasCrossOriginFrames, human, isOwnUi, kindOf, queryAllDeep, queryDeep, ref, resolve, riskOf, sayingOf, shown } from './dom.js';
import { journal, peeking, quietly, resetEdits, setPeek } from './edits.js';
import { clearAreaSelect, mark, startAreaSelect } from './area-select.js';
import { isRecording, startRecording, stopRecording } from './recorder.js';
import { runTool, settle } from './tools.js';

import { briefAndOffer } from './pageindex.js';

const safely = (fn) => {
  try {
    return fn();
  } catch {
    return '';
  }
};

const isTop = window === window.top;
let unpoint = null;

const HANDLERS = {
  ping: ({ brief: wanted } = {}) => ({
    url: location.href,
    origin: location.origin,
    title: document.title,
    isTop,
    ...(wanted
      ? {
          ...(safely(briefAndOffer) || { brief: '', offer: { rows: 0, chars: 0 } }),
          has: { video: queryAllDeep(document, 'video').some((v) => shown(v) && v.clientWidth >= 200) },
          hasCrossOriginFrames: isTop && safely(hasCrossOriginFrames) === true,
        }
      : {}),
  }),
  // The page's own colours and typeface, for a panel set to match the page.
  theme: () => {
    if (!isTop) return {};
    const clear = (c) => !c || c === 'transparent' || /^rgba\(.*, 0\)$/.test(c);
    const css = (el) => el && getComputedStyle(el);
    const first = (sel) => [...document.querySelectorAll(sel)].slice(0, 200).find(shown);
    const fills = (sel) => [...new Set([...document.querySelectorAll(sel)].slice(0, 200).filter(shown).map((el) => css(el).backgroundColor).filter((c) => !clear(c)))].slice(0, 4);
    const bg = [document.body, document.documentElement].map((el) => css(el)?.backgroundColor).find((c) => !clear(c)) ?? 'rgb(255, 255, 255)';
    const body = document.body ?? document.documentElement;
    // What people read on the page says more about its look than the body element does.
    const para = [...document.querySelectorAll('main p, article p, p')].slice(0, 200).find((el) => shown(el) && el.textContent.trim().length > 40);
    const head = first('main h1, article h1, h1, h2');
    // The colour the site declares for itself, as the browser understands it.
    const declared = document.querySelector('meta[name="theme-color"]')?.content;
    let named = '';
    if (declared && CSS.supports('color', declared)) {
      quietly(() => {
        const probe = document.createElement('i');
        probe.style.color = declared;
        document.documentElement.append(probe);
        named = css(probe).color;
        probe.remove();
      });
    }
    const link = first('main p a[href], article p a[href], p a[href]') ?? first('a[href]');
    return {
      bg,
      texts: [para, head, body].map((el) => css(el)?.color),
      font: css(para ?? body).fontFamily,
      accents: [clear(named) ? '' : named, ...fills('button, [role="button"], input[type="submit"], a[class*="btn" i], a[class*="button" i]'), ...fills('header, [role="banner"], nav, [bgcolor]'), css(link)?.color],
    };
  },
  // After a click or typing: give the page a moment to finish reacting.
  settle: async () => ({ waited: await settle() }),
  tool: ({ name, args, allow }) => runTool(name, args, allow),
  // What an element is, in plain words, for an approval question.
  describe: ({ target, typing, press_enter }) => {
    try {
      const el = target ? resolve(target) : document.activeElement ?? document.body;
      return { text: human(el), risk: riskOf(el, { typing, press_enter }), origin: location.origin, url: location.href };
    } catch {
      return { text: 'something on this page', origin: location.origin, url: location.href };
    }
  },
  // While the user is asked about a click or typing, what it would act on is outlined on the
  // page. With no target, the outline is taken away.
  point: ({ target } = {}) => {
    unpoint?.();
    unpoint = null;
    if (!target) return {};
    try {
      const el = resolve(target);
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      unpoint = mark([el]);
    } catch {
      // nothing to outline
    }
    return {};
  },
  // For a routine run: find what a saved step names, by what it is and what it says.
  // The selector from the recording is tried first, and only trusted if it still fits.
  'routine:find': async ({ kind, saying, selector }) => {
    const fits = (el) => !isOwnUi(el) && shown(el) && kindOf(el) === kind && sayingOf(el) === saying;
    const look = () => {
      if (selector) {
        try {
          const el = queryDeep(document, selector);
          if (el && fits(el)) return el;
        } catch {}
      }
      if (!saying) return null; // "a button" could be any button
      for (const el of queryAllDeep(document.body, 'a, button, input, select, textarea, label, summary, [role], [contenteditable], h1, h2, h3, h4, h5, h6, li, td, th, img, p, span, div')) if (fits(el)) return el;
      return null;
    };
    for (const until = Date.now() + 4000; ; await new Promise((r) => setTimeout(r, 200))) {
      const el = look();
      if (el) return { target: ref(el) };
      if (Date.now() > until) return { missing: true };
    }
  },
  'rec:start': () => (isTop && startRecording(), {}),
  'rec:stop': () => (stopRecording(), {}),
  'areaSelect:start': ({ skills }) => (isTop && startAreaSelect(skills), {}),
  'areaSelect:clear': () => (clearAreaSelect(), {}),
  peek: ({ on }) => (setPeek(on), { peeking }),
  reset: () => ({ undone: resetEdits() }),
  status: () => ({
    recording: isRecording(),
    edits: journal.length,
    peeking,
  }),
};

// The script can arrive twice: once with the page, and again when the panel adds it to a
// page that was open before harness203 was installed or reloaded. Only the first one answers.
if (!window.__harness203Loaded) {
  window.__harness203Loaded = true;
  chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
    const fn = msg && HANDLERS[msg.type];
    if (!fn) return;
    (async () => {
      try {
        const r = await fn(msg);
        respond({ ok: true, ...r });
      } catch (e) {
        respond({ ok: false, error: String(e?.message || e) });
      }
    })();
    return true;
  });
}
