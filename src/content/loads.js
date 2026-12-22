// What a piece of model-written HTML or CSS would make the page fetch, and from where.
// A page that steers the model could have it add an image or a style whose address carries
// what is on the page to another server, so anything that loads from another website is
// found here and held back until the user allows it. Kept free of the DOM so it can be
// checked without a browser.

import { cssAddresses } from './css-resources.js';
export { cssAddresses };

// Stands for embedded content that is never let through unasked.
const UNREAD = 'data:text/css,';

// Presentation attributes that can reference an SVG resource or image.
// Ordinary text such as alt and title is never CSS.
const SVG_RESOURCES = new Set([
  'clip-path', 'color-profile', 'cursor', 'fill', 'filter', 'marker', 'marker-start', 'marker-mid', 'marker-end',
  'mask', 'mask-image', 'offset-path', 'shape-inside', 'shape-subtract', 'stroke',
]);

const FETCHED = new Set(['src', 'srcset', 'poster', 'background', 'data', 'href', 'xlink:href']);

const ANIMATION = /^(set|animate.*)$/i;
const STEPS = new Set(['values', 'from', 'to', 'by']);

// Every address an attribute could fetch once it is on the page. A link (a, area) fetches
// nothing until the user follows it, so its href does not count.
export function attributeAddresses(tag, name, value, svg = true) {
  const n = String(name).toLowerCase();
  const v = String(value ?? '');
  // Chrome splits an animation's values at every semicolon, even inside quotes, and reads each
  // step as CSS or as a plain address, depending on what is animated. Check each step both ways.
  if (svg && ANIMATION.test(tag) && STEPS.has(n)) {
    return (n === 'values' ? v.split(';') : [v]).flatMap((step) => [step, ...cssAddresses(step)]);
  }
  if (!FETCHED.has(n)) return n === 'style' || (svg && SVG_RESOURCES.has(n)) ? cssAddresses(v) : [];
  if (n.endsWith('href') && ['a', 'area'].includes(String(tag).toLowerCase())) return [];
  if (n === 'srcset') return v.split(',').map((part) => part.trim().split(/\s+/)[0]).filter(Boolean);
  // An SVG picture is inert in an image, but as a document in a frame it can fetch on its own.
  if (['iframe', 'frame', 'object', 'embed'].includes(String(tag).toLowerCase()) && /^\s*data:/i.test(v)) return [UNREAD];
  return [v];
}

// '' when an address stays on the page's own website or is an embedded picture or font;
// otherwise where it leads. Other embedded content (a stylesheet, a document) can hold
// addresses of its own that nothing here has read, so it is never let through unasked. `base` is what relative addresses are read against.
export function leadsTo(address, base, origin) {
  let url;
  try {
    url = new URL(address, base);
  } catch {
    return 'an address that could not be read';
  }
  if (url.protocol === 'data:') return /^(image|font)\/|^application\/(x-)?font/i.test(url.pathname) ? '' : 'embedded content that cannot be checked';
  if (url.origin === origin) return '';
  return url.origin === 'null' ? url.protocol : url.origin;
}
