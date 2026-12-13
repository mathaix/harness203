import { inferredProfile, isSocialPost, observeLinks, publicLink } from './profiles.js';
import { assess } from './score-creators.js';

export { observeAuthors, observeLinks, publicLink } from './profiles.js';
export const CREATOR_LIMIT = 20;
const columns = ['Creator', 'Market', 'Why they fit', 'Audience response', 'Evidence', 'Posts reviewed', 'Profile', 'Supporting posts', 'Public contact', 'Contact source', 'Reach'];

const identity = (url) => url.replace(/\/$/, '');
const handleOf = (name) => /^@([\w.-]{1,30})(?=\s|$)/.exec(name)?.[1].toLowerCase();

// Keep the first card's key and position when a profile arrives later.
// A shared name alone, or a tag on someone else's post, isn't a match.
function previousLead(records, url, name, posts, authored) {
  const profile = identity(url);
  const account = new URL(url).pathname.replace(/^\/@?|\/$/g, '').toLowerCase();
  const leads = [...records.values()].filter((card) => !card.url || identity(card.url) === profile);
  return leads.find((card) => card.url) ?? leads.find((card) => {
    const handle = handleOf(card.name);
    if (handle && handle !== account) return false;
    if (handle && card.key === '@' + handle && handleOf(name) === handle) return true;
    return card.posts.some((post) => authored?.has(post) || (posts.has(post) && card.name === name));
  });
}

// An initial lead and a later assessment refer to the same public profile.
// Keep the caller's map scoped to this run. Names alone never join identities.
export function creatorResults({ columns: names, rows }, links, records = new Map(), { authors = new Map(), handles = new Map() } = {}) {
  const headers = names.map((s) => s.trim().toLowerCase());
  for (const row of rows.slice(0, 200)) {
    const get = (field) => String(row[headers.indexOf(field)] ?? '').trim().slice(0, 500);
    const type = get('type').toLowerCase() || 'creator';
    const name = get('creator') || get('name');
    const market = get('market') || get('towns') || get('town');
    const why = get('why');
    let supplied = publicLink(get('profile'));
    if (!['creator', 'partner', 'excluded'].includes(type) || !name || !why) continue;
    const posts = new Set();
    observeLinks(posts, get('posts'));
    if (isSocialPost(supplied)) {
      posts.add(supplied);
      supplied = '';
    }
    const handle = handleOf(name);
    const url = links.has(supplied) || authors.has(supplied) ? supplied : inferredProfile(handle, handles.get(handle), supplied);
    const authored = authors.get(url);
    const observed = !!url && links.has(url);
    const source = [...posts].find((post) => links.has(post));
    if (!url && !source && !handles.has(handle)) continue;
    const key = url ? previousLead(records, url, name, posts, authored)?.key ?? identity(url)
      : handle && handles.has(handle) ? '@' + handle : 'post:' + source;
    const previous = records.get(key);
    if (previous?.url && !url) continue;
    // Partners and exclusions never consume a creator slot. A correction
    // must still remove a previously exported creator even at capacity.
    if (previous?.type !== type) {
      const creators = [...records.values()].filter((r) => r.type === 'creator').length;
      if (type === 'creator' && creators >= CREATOR_LIMIT) continue;
      if (type !== 'creator' && records.size - creators >= 15 && (!previous || previous.type === 'creator')) {
        records.delete(key);
        continue;
      }
    }
    const prior = previous?.type === type ? previous : null;
    const card = { key, name, type, market, why, url, next: get('next step') || prior?.next,
      pitch: type !== 'excluded' && (get('pitch') || prior?.pitch), score: -1, recommend: false };
    const usable = (u) => links.has(u) && identity(u) !== identity(url) &&
      !/^https?:\/\/(?:www\.)?(?:instagram\.com\/(?:popular|explore)|tiktok\.com\/discover)\//.test(u);
    const cited = [...posts].filter(usable);
    // The model must explicitly cite the sample it assessed. Discovery posts
    // can illustrate an incomplete card but never fill a missing export slot.
    card.posts = [...new Set([...cited, ...(authored ?? []), ...(prior?.posts ?? [])])].filter(usable).slice(0, 3);
    if (!observed) card.gap = authored ? 'Post author found. Profile still needs checking.' :
      url ? `Link built from @${handle}. Check the profile.` : 'Profile link unconfirmed.';
    else if (type === 'creator') {
      const sample = get('sample');
      const counts = /^(\d+)\s*\/\s*(\d+)\b/.exec(sample);
      const poorFit = /^[012]{4}$/.test(get('ratings')) && get('ratings').slice(0, 3).includes('0');
      if (!market) card.gap = 'Customer market needs checking.';
      else if (poorFit) card.gap = 'Weak fit for the customer brief.';
      else if (new Set(cited.map((u) => u.replace(/\/$/, ''))).size < 2) card.gap = 'Needs two relevant posts with source links.';
      else if (!counts || +counts[1] < 2 || +counts[1] > +counts[2] || +counts[2] > 20) card.gap = 'The post sample is incomplete.';
      else {
        card.posts = cited.slice(0, 3);
        assess(card, get, +counts[1], links);
      }
      // A repeated preview must not erase an assessment. Reclassification
      // as a partner or exclusion always removes the row from the export.
      if (prior?.cells && !card.cells && !poorFit) continue;
    }
    records.set(key, card);
  }
  const all = [...records.values()];
  const ranked = all.filter((r) => r.cells).sort((a, b) => Number(b.recommend) - Number(a.recommend) ||
    b.score - a.score || b.marketFit - a.marketFit);
  const picks = ranked.filter((r) => r.recommend).slice(0, 3).map((r) => r.cells);
  const cards = [...ranked.map((r) => ({ ...r, recommend: picks.includes(r.cells) })),
    ...all.filter((r) => r.type === 'creator' && r.gap), ...all.filter((r) => r.type === 'partner'), ...all.filter((r) => r.type === 'excluded')];
  return { columns, rows: ranked.map((r) => r.cells), cards, picks };
}
