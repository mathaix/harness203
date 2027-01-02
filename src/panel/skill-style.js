import { checkStyleCss } from '../style-hooks.js';
import { PIXEL_FILTER, PIXEL_SVG } from '../pixel-filter.js';

// Only optimize complete, declarative themes. A CSS example embedded in a
// larger task must not swallow a condition, a report or another action.
const simple = /^(?:(?:apply|use|insert_css)(?: this| the)?(?: css| style| stylesheet)?|(?:only )?(?:on|inside) main(?: use this)?)?[:.]?$/i;

// With prose, only a test can decide whether the sheet is the entire task.
// The model can refer to it by name without copying it back token by token.
export function styleFromSkill(body, forTest = false) {
  const fence = /^(`{3}|~{3})(css|html)[ \t]*\r?\n([\s\S]*?)^\1[ \t]*\r?$/gim;
  const blocks = [...body.matchAll(fence)];
  if (!forTest && !simple.test(body.replace(fence, ' ').replace(/\s+/g, ' ').trim())) return;
  const styles = blocks.filter(b => b[2].toLowerCase() === 'css');
  if (styles.length !== 1 || blocks.length > 2) return;
  let css = styles[0][3].trim();
  const html = blocks.find(b => b[2].toLowerCase() === 'html')?.[3];
  if (html) {
    // Recognize the bundled three-pixel effect. A different SVG must never be
    // silently substituted, interpreted as a program, or installed in the page.
    const id = html.match(/<filter id="([a-zA-Z][\w-]*)"/)?.[1];
    const compact = s => s.trim().replace(/>\s+</g, '><');
    if (!id || compact(html.replace('id="' + id + '"', 'id="pixelate3"')) !== compact(PIXEL_SVG)) return;
    const marker = css.match(/(\[data-[\w-]+=on\]):has\(#([\w-]+)\)/);
    if (!marker || marker[2] !== id || !css.includes('url(#' + id + ')') || !/\bmain\b/.test(body)) return;
    // The main element may arrive late or be replaced. CSS follows it without
    // a marker, a DOM watcher or a second model call. Avoid nesting :has().
    css = css.replaceAll(marker[0], marker[1])
      .replaceAll('body:has(' + marker[1] + ')', 'body:has(main article)')
      .replaceAll(marker[1], 'main:has(article)')
      .replaceAll('url(#' + id + ')', PIXEL_FILTER);
  } else if (/\[data-[\w-]+=on\]/.test(css)) return;
  try { checkStyleCss(css); } catch { return; }
  return { css };
}

// A tested one-step style is also a complete local plan. Never promote a
// subset of a script, or expand a load-only trigger to path changes.
export function localStyle(rule, skill) {
  if (rule.version !== 3 || rule.event !== 'both' || rule.action !== 'run' || rule.tool ||
      rule.destination !== undefined || rule.source || skill?.builtin || (rule.skills.length && !skill)) return;
  if (rule.script) {
    const { steps, finish, show } = JSON.parse(rule.script);
    if (finish || show || steps.length !== 1 || steps[0].tool !== 'insert_css') return;
    const { css } = steps[0].args;
    try { checkStyleCss(css); } catch { return; }
    return css;
  }
  if (skill && rule.instructions) return;
  return styleFromSkill(skill?.body ?? rule.instructions ?? '')?.css;
}
