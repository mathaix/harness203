// What a piece of model-written HTML or CSS would make the page fetch, and from where.
// A page that steers the model could have it add an image or a style whose address carries
// what is on the page to another server, so anything that loads from another website is
// found here and held back until the user allows it. Kept free of the DOM so it can be
// checked without a browser.

// CSS lets any character be written as an escape (\75rl is url), so escapes are undone first.
const unescapeCss = (s) =>
  String(s).replace(/\\([0-9a-f]{1,6})\s?|\\([^\n])/gi, (_, hex, ch) => {
    if (!hex) return ch;
    const code = parseInt(hex, 16);
    return code && code <= 0x10ffff ? String.fromCodePoint(code) : '�';
  });

// Stands for embedded content that is never let through unasked.
const UNREAD = 'data:text/css,';

const quoted = (s) => [...s.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]);

// Every address the CSS could fetch: url(…), @import, and the bare strings image-set takes.
// It errs towards finding too much: a stray match only costs the user a question.
export function cssAddresses(css) {
  const text = unescapeCss(css);
  const out = [];
  for (const m of text.matchAll(/(?:url|src)\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))/gi)) out.push((m[1] ?? m[2] ?? m[3]).trim());
  for (const m of text.matchAll(/@import\b([^;]*)/gi)) {
    const address = (quoted(m[1])[0] ?? m[1].replace(/^\s*url\(\s*/i, '').replace(/\).*$/, '')).trim();
    // A stylesheet written into a data: address would bring its own addresses in unread.
    out.push(/data:/i.test(m[1]) ? UNREAD : address);
  }
  // image-set("a.png" 1x) needs no url(), and its string can arrive through a variable.
  if (/image-set\s*\(/i.test(text)) out.push(...quoted(text));
  return out;
}

const FETCHED = new Set(['src', 'srcset', 'poster', 'background', 'data', 'href', 'xlink:href']);

// Every address an attribute could fetch once it is on the page. A link (a, area) fetches
// nothing until the user follows it, so its href does not count.
export function attributeAddresses(tag, name, value) {
  const n = String(name).toLowerCase();
  const v = String(value ?? '');
  if (!FETCHED.has(n)) return cssAddresses(v); // style, and SVG attributes that take url(…)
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
