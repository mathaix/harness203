// Matching the page: with the setting on, the panel takes its colours and typeface from
// the page in view. Only numbers from the page reach the stylesheet, and colours that
// would be hard to read here are replaced with ones that are not.
import { state } from './state.js';
import { page } from './tab.js';

// ponytail: only rgb()/rgba() colours are understood; a page styled in oklch or color() keeps the panel's own look.
function rgba(s) {
  if (!/^rgba?\(/.test(s ?? '')) return null;
  const nums = [...s.matchAll(/[\d.]+%?/g)].map((m) => m[0]);
  if (nums.length < 3) return null;
  const rgb = nums.slice(0, 3).map((v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : Number(v)));
  if (!rgb.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)) return null;
  const aRaw = nums[3];
  const a = aRaw == null ? 1 : aRaw.endsWith('%') ? parseFloat(aRaw) / 100 : Number(aRaw);
  if (!Number.isFinite(a) || a < 0 || a > 1) return null;
  return [...rgb, a];
}
const over = ([r, g, b, a], under) => [r, g, b].map((v, i) => Math.round(v * a + under[i] * (1 - a)));
const light = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ')})`;

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
// Some colour in it, and not the blue or purple a browser gives a link nobody styled.
const colourful = (c) => Math.max(...c) - Math.min(...c) > 40 && !['0,0,238', '85,26,139'].includes(c.join());

// The variables for a page's colours, or null when its background cannot be read.
export function themeFrom(seen) {
  const rawBg = rgba(seen?.bg);
  if (!rawBg) return null;
  // Semi-transparent page backgrounds sit over the browser's white canvas, not black.
  const bg = over(rawBg, WHITE);
  const dark = light(bg) < 0.3;
  const all = (list) => (list ?? []).map(rgba).filter((c) => c && c[3] >= 0.15).map((c) => over(c, bg));
  // The page's own text colour where it reads well on its background; plain black or white where none does.
  const text = all(seen.texts).sort((a, b) => contrast(b, bg) - contrast(a, bg)).find((c) => contrast(c, bg) >= 4.5) ?? (dark ? WHITE : BLACK);
  // The site's own colour: the first with some colour in it that is not the background itself.
  const own = all(seen.accents).find((c) => colourful(c) && contrast(c, bg) >= 1.3);
  const brand = own ?? text;
  const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const raised = blend(bg, text, 0.09);
  // The accent is also used for words, so it is moved towards the text colour until it can be read.
  let accent = brand;
  for (let t = 0.1; contrast(accent, bg) < 3 && t <= 1; t += 0.1) accent = brand.map((v, i) => v + (text[i] - v) * t);
  let muted = blend(text, bg, 0.3);
  for (let t = 0.25; contrast(muted, raised) < 4.5 && t >= 0; t -= 0.05) muted = blend(text, bg, t);
  if (contrast(muted, raised) < 4.5) {
    const pole = dark ? WHITE : BLACK;
    for (let t = 0.1; contrast(muted, raised) < 4.5 && t <= 1.001; t += 0.1) muted = blend(text, pole, Math.min(1, t));
  }
  const accentInk = contrast(bg, accent) >= 4.5 ? bg : contrast(WHITE, accent) >= contrast(BLACK, accent) ? WHITE : BLACK;
  let borderControl = blend(bg, text, 0.42);
  for (let t = 0.45; contrast(borderControl, bg) < 3 && t <= 1; t += 0.05) borderControl = blend(bg, text, t);
  const font = String(seen.font ?? '').replace(/[^\w ,'"-]/g, '').slice(0, 200);
  return {
    'color-scheme': dark ? 'dark' : 'light',
    '--bg': mix(bg, text, 0),
    '--panel': mix(bg, text, 0.04),
    '--raised': mix(bg, text, 0.09),
    '--line': mix(bg, text, 0.18),
    '--line-strong': mix(bg, text, 0.28),
    '--border-control': mix(borderControl, bg, 0),
    '--text': mix(text, bg, 0),
    '--muted': mix(muted, bg, 0),
    '--accent': mix(accent, bg, 0),
    '--accent-ink': mix(accentInk, bg, 0),
    '--cta': mix(accent, bg, 0),
    '--cta-ink': mix(accentInk, bg, 0),
    '--bevel': dark ? 'inset 0 1px 0 color-mix(in oklab, #ffffff 7%, transparent)' : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    '--shadow-sm': dark ? '0 1px 2px rgba(0, 0, 0, 0.36), var(--bevel)' : '0 1px 2px rgba(28, 25, 23, 0.06), 0 1px 1px rgba(28, 25, 23, 0.04), var(--bevel)',
    '--shadow-md': dark ? '0 10px 28px rgba(0, 0, 0, 0.44), 0 2px 6px rgba(0, 0, 0, 0.28), var(--bevel)' : '0 10px 28px rgba(28, 25, 23, 0.11), 0 2px 6px rgba(28, 25, 23, 0.06), var(--bevel)',
    ...(own ? { '--head': mix(bg, own, 0.14) } : {}),
    '--good': dark ? '#34d399' : '#166534',
    '--bad': dark ? '#f87171' : '#b91c1c',
    ...(font ? { '--sans': `${font}, ui-sans-serif, system-ui, sans-serif` } : {}),
  };
}

let turn = 0;
export async function applyTheme() {
  const mine = ++turn;
  const theme = state.settings.adapt ? themeFrom(await page({ type: 'theme' }).catch(() => null)) : null;
  if (mine !== turn) return;
  const style = document.documentElement.style;
  for (const name of [...style]) style.removeProperty(name);
  for (const [name, value] of Object.entries(theme ?? {})) style.setProperty(name, value);
}
