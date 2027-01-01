import { checkStyleCss } from '../style-hooks.js';
import { PIXEL_FILTER, PIXEL_SVG } from '../pixel-filter.js';

// A proposal for the style editor, never a grant. Only copy a single CSS block.
// Do not run Markdown, insert skill HTML, or infer arbitrary instructions.
export function styleFromSkill(body) {
  const blocks = [...body.matchAll(/^`{3}(css|html)[ \t]*\r?\n([\s\S]*?)^`{3}[ \t]*\r?$/gim)];
  const styles = blocks.filter(b => b[1].toLowerCase() === 'css');
  if (styles.length !== 1 || blocks.length > 2) return;
  let css = styles[0][2].trim();
  let info = 'Only this CSS will run on visits, even with the panel closed. No model or other skill steps.';
  const html = blocks.find(b => b[1].toLowerCase() === 'html')?.[2];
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
    info = 'Applies to pages with articles in main, even with the panel closed. Uses the built-in photo filter. No model, marker or other skill steps.';
  } else if (/\[data-[\w-]+=on\]/.test(css)) return;
  try { checkStyleCss(css); } catch { return; }
  return { css, info };
}
