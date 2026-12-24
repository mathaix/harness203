const engines = {
  youtube_channels: ['YouTube channels', 'https://www.youtube.com/results', 'search_query'],
  youtube: ['YouTube videos', 'https://www.youtube.com/results', 'search_query'],
  google: ['Google', 'https://www.google.com/search', 'q'],
  bing: ['Bing', 'https://www.bing.com/search', 'q'],
};

export function searchPlan({ engine, query }) {
  if (typeof engine !== 'string' || !Object.hasOwn(engines, engine)) throw new Error('Choose YouTube, Google or Bing.');
  const terms = typeof query === 'string' ? query.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim() : '';
  if (!terms || terms.length > 300) throw new Error('Use 1 to 300 characters for the search.');
  const [label, base, key] = engines[engine];
  const url = new URL(base);
  url.searchParams.set(key, terms);
  // YouTube's Channels filter. Only channel result cards are eligible below.
  if (engine === 'youtube_channels') url.searchParams.set('sp', 'EgIQAg==');
  return { engine, terms, label, address: url.href };
}

// Search engines can add tracking parameters. Never follow a redirect into
// a different site, query, or document such as a sign-in or consent form.
export function matchesSearch(address, current) {
  if (!current) return false;
  const expected = new URL(address);
  const actual = new URL(current);
  // YouTube rewrites the padding on the Channels filter after hydration.
  if (expected.searchParams.has('sp') && actual.searchParams.getAll('sp').length === 1 &&
      actual.searchParams.get('sp') === 'EgIQAg%3D%3D') actual.searchParams.set('sp', 'EgIQAg==');
  return actual.origin === expected.origin && actual.pathname === expected.pathname &&
    [...expected.searchParams].every(([key, value]) => actual.searchParams.getAll(key).length === 1 && actual.searchParams.get(key) === value);
}

export function resultLink(engine, href) {
  try {
    let url = new URL(href);
    if (engine.startsWith('youtube')) {
      if (url.origin !== 'https://www.youtube.com') return;
      if (engine === 'youtube_channels') {
        if (!/^\/(?:@[^/]+|channel\/[\w-]+)\/?$/.test(url.pathname)) return;
        return url.origin + url.pathname.replace(/\/$/, '');
      }
      const video = url.searchParams.get('v');
      if (url.pathname !== '/watch' || !/^[\w-]{11}$/.test(video ?? '')) return;
      return url.origin + '/watch?v=' + video;
    }
    if (engine === 'google' && url.origin === 'https://www.google.com' && url.pathname === '/url') {
      url = new URL(url.searchParams.get('url') || url.searchParams.get('q'));
    }
    if (engine === 'bing' && url.origin === 'https://www.bing.com' && url.pathname === '/ck/a') {
      const encoded = url.searchParams.get('u');
      if (!encoded?.startsWith('a1')) return;
      url = new URL(atob(encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/')));
    }
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password && url.href.length <= 600) return url.href;
  } catch { /* Skip malformed result links. */ }
}
