// A style applies to one web origin and a whole path segment (and its children).
// Query strings, fragments and credentials never become part of a saved scope.
import { cssAddresses } from './content/loads.js';

export function stylePath(origin, path = '/') {
  const site = new URL(origin);
  if (!/^https?:$/.test(site.protocol) || site.origin !== origin || origin.includes('*')) throw new Error('Choose a web page on one site.');
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /[?#*\\\s]/.test(path) || new URL(path, origin).pathname !== path) {
    throw new Error('Use a path such as /news without a query, fragment or wildcard.');
  }
  return path.replace(/\/+$/, '') || '/';
}

export function matchesStyle({ origin, path }, href) {
  try {
    const url = new URL(href);
    return /^https?:$/.test(url.protocol) && url.origin === origin && stylePath(origin, path) === path &&
      (path === '/' || url.pathname === path || url.pathname.startsWith(path + '/'));
  } catch {
    return false;
  }
}

// A one-time load approval never transfers to future visits. Reject even
// relative and embedded addresses, including CSS escapes and image-set().
export function checkStyleCss(css) {
  if (typeof css !== 'string' || !css.trim() || css.length > 100_000) throw new Error('Use between 1 and 100,000 characters of CSS.');
  if (cssAddresses(css).length) throw new Error('Remove resource links and imports before saving this style.');
}
