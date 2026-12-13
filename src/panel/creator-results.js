// Compare evidence, never follower counts. Only keep public links seen in
// this run. Drop tracking and session parameters without losing video IDs.
export function publicLink(raw) {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || u.password || u.username || u.hostname === 'localhost' ||
        /^(?:\d+\.|\[)/.test(u.hostname)) return '';
    const video = u.searchParams.get('v');
    u.hash = '';
    u.search = '';
    if (/(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch') {
      if (!video || !/^[\w-]+$/.test(video)) return '';
      u.searchParams.set('v', video);
    }
    // A result like /handle?hl=en and a row like /handle/ name the same
    // Instagram account. Keep case-sensitive post IDs intact.
    if (/^(www\.)?instagram\.com$/.test(u.host)) {
      u.hostname = 'www.instagram.com';
      const handle = /^\/([\w.]{1,30})\/?$/.exec(u.pathname);
      if (handle) u.pathname = '/' + handle[1].toLowerCase() + '/';
      else if (/^\/(p|reel|tv)\/[\w-]+$/.test(u.pathname)) u.pathname += '/';
    }
    if (u.href.length > 240) return '';
    return u.href;
  } catch { return ''; }
}

export function observeLinks(links, text) {
  for (const match of String(text).matchAll(/https?:\/\/[^\s<>"'\\]+/gi)) {
    const url = publicLink(match[0].replace(/[),.;\]]+$/, ''));
    if (url) links.add(url);
  }
}

// Tavily often returns the reel and its author, with no profile link.
// Keep this association separate from observed URLs. It supplies a lead
// and a source, never permission to extract a guessed profile or export it.
export function observeAuthors({ authors, handles }, body) {
  let results;
  try { results = JSON.parse(body)?.results; } catch { return; }
  if (!Array.isArray(results)) return;
  for (const result of results) {
    const post = publicLink(result?.url);
    for (const match of String(result?.content ?? '').matchAll(/(?:^|[\s(])@([\w.]{1,30})(?=\s|$|[),])/g)) {
      handles.add(match[1].toLowerCase());
    }
    let profile;
    if (/^https:\/\/www\.instagram\.com\/(p|reel|tv)\/[\w-]+\/$/.test(post)) {
      const matches = [...String(result.content ?? '').matchAll(/^- Author: @([\w.]{1,30})(?=\s|$)/gm)];
      if (matches.length === 1) profile = publicLink('https://www.instagram.com/' + matches[0][1]);
    } else {
      profile = /^(https:\/\/www\.tiktok\.com\/@[\w.]+)\/(?:video|photo)\/\d+\/?$/.exec(post)?.[1];
    }
    if (!profile) continue;
    if (!authors.has(profile)) authors.set(profile, new Set());
    authors.get(profile).add(post);
  }
}

const columns = ['Creator', 'Towns covered', 'Why they fit', 'Audience response', 'Evidence', 'Posts reviewed', 'Profile', 'Local evidence', 'Public contact', 'Contact source', 'Reach'];

function engagement(responses, signals, threads) {
  const parts = /^(\d)\/(\d)$/.exec(threads);
  if (!parts || !/^\d+$/.test(responses) || !/^\d+$/.test(signals)) return null;
  const [, readable, interested] = parts.map(Number);
  if (readable < 2 || readable > 3 || interested > readable || +responses < readable ||
      +responses > readable * 20 || +signals > +responses || +signals < interested ||
      +signals > interested * 20 || +responses - +signals < readable - interested) return null;
  return { interested, summary: `${signals} of ${responses} comments showed interest across ${readable} posts` };
}

// An initial lead and a later assessment refer to the same public profile.
// Keep the caller's map scoped to this run. Names alone never join identities.
export function creatorResults({ columns: names, rows }, links, records = new Map(), { authors = new Map(), handles = new Set() } = {}) {
  const headers = names.map((s) => s.trim().toLowerCase());
  for (const row of rows.slice(0, 15)) {
    const get = (field) => String(row[headers.indexOf(field)] ?? '').trim().slice(0, 500);
    const type = get('type').toLowerCase() || 'creator';
    const name = get('creator') || get('name');
    const towns = get('towns') || get('town');
    const why = get('why');
    const profile = publicLink(get('profile'));
    if (!['creator', 'partner', 'excluded'].includes(type) || !name || !why) continue;
    const posts = new Set();
    observeLinks(posts, get('posts'));
    const authored = authors.get(profile);
    const observed = !!profile && links.has(profile);
    const url = observed || authored ? profile : '';
    const handle = /^@([\w.]{1,30})(?=\s|$)/.exec(name)?.[1].toLowerCase();
    const source = [...posts].find((post) => links.has(post));
    if (!url && !source && !handles.has(handle)) continue;
    const key = profile.replace(/\/$/, '') || (handle && handles.has(handle) ? '@' + handle : source);
    const previous = records.get(key);
    // A mention can become a sourced account later in the same run.
    if (url && handle && new URL(url).pathname.replace(/^\/@?|\/$/g, '').toLowerCase() === handle) {
      records.delete('@' + handle);
    }
    if (!previous && records.size >= 15) continue;
    const prior = previous?.type === type ? previous : null;
    const card = { key, name, type, towns, why, url, next: get('next step') || prior?.next,
      pitch: type !== 'excluded' && (get('pitch') || prior?.pitch), score: -1, recommend: false };
    const usable = (u) => links.has(u) && u.replace(/\/$/, '') !== key &&
      !/^https?:\/\/(?:www\.)?(?:instagram\.com\/(?:popular|explore)|tiktok\.com\/discover)\//.test(u);
    const cited = [...posts].filter(usable);
    // The model must explicitly cite the sample it assessed. Discovery posts
    // can illustrate an incomplete card but never fill a missing export slot.
    card.posts = [...new Set([...cited, ...(authored ?? []), ...(prior?.posts ?? [])])].filter(usable).slice(0, 3);
    if (!observed) card.gap = authored ? 'Post author found. Profile still needs checking.' : 'Profile link unconfirmed.';
    else if (type === 'creator') {
      const sample = get('sample');
      const counts = /^(\d+)\s*\/\s*(\d+)\b/.exec(sample);
      if (!towns) card.gap = 'Local coverage is missing.';
      else if (new Set(cited.map((u) => u.replace(/\/$/, ''))).size < 2) card.gap = 'Needs two local posts with source links.';
      else if (!counts || +counts[1] < 2 || +counts[1] > +counts[2] || +counts[2] > 20) card.gap = 'The post sample is incomplete.';
      else {
        card.posts = cited.slice(0, 3);
        assess(card, get, +counts[1], links);
      }
      // A repeated preview must not erase an assessment. Reclassification
      // as a partner or exclusion always removes the row from the export.
      if (prior?.cells && !card.cells) continue;
    }
    records.set(key, card);
  }
  const all = [...records.values()];
  const ranked = all.filter((r) => r.cells).sort((a, b) => Number(b.recommend) - Number(a.recommend) ||
    b.score - a.score || b.local - a.local);
  const picks = ranked.filter((r) => r.recommend).slice(0, 3).map((r) => r.cells);
  const cards = [...ranked.map((r) => ({ ...r, recommend: picks.includes(r.cells) })),
    ...all.filter((r) => r.type === 'creator' && r.gap), ...all.filter((r) => r.type === 'partner'), ...all.filter((r) => r.type === 'excluded')];
  return { columns, rows: ranked.slice(0, 8).map((r) => r.cells), cards, picks };
}

function assess(card, get, relevant, links) {
  const threads = get('threads');
  const response = +threads.split('/')[0] <= Math.min(relevant, card.posts.length)
    ? engagement(get('responses'), get('signals'), threads) : null;
  const ratings = get('ratings');
  const assessed = !!response && /^[012]{4}$/.test(ratings);
  const [content, local, bio, recent] = ratings.split('').map(Number);
  if (assessed) {
    card.score = (30 * Math.min(2, response.interested) + 25 * content + 25 * local + 10 * bio + 10 * recent) / 2;
    card.recommend = response.interested >= 2;
  }
  card.local = local || 0;
  const label = !assessed ? 'Content fit · audience unconfirmed' : response.interested ? 'Audience interest observed' : 'No customer interest observed';
  card.evidence = assessed ? response.summary : 'Audience interest unconfirmed';
  const source = publicLink(get('contact source'));
  const contactSource = get('contact') && links.has(source) ? source : '';
  card.cells = [card.name, card.towns, card.why, card.evidence, label, get('sample'), card.url,
    card.posts.join(' '), contactSource ? get('contact') : '', contactSource, get('reach')];
}
