import { publicLink } from './profiles.js';

// A profile may show a rounded count such as 12.5K. Reject ranges, mixed
// units and labels so a view count cannot become a follower count.
function count(raw) {
  const match = /^(\d{1,3}(?:,\d{3})+|\d+|\d+\.\d{1,3}(?=[KM]))([KM]?)$/i.exec(raw);
  if (!match) return;
  const value = Number(match[1].replaceAll(',', '')) * ({ K: 1000, M: 1000000 }[match[2].toUpperCase()] ?? 1);
  if (Number.isSafeInteger(Math.round(value))) return Math.round(value);
}

// Views are positional. Filtering out an unobserved link or collapsing a
// duplicate could pair a number with the wrong post, so skip the whole set.
export function profileStats(card, get, cited, reported) {
  const followers = reported ?? get('followers');
  card.followers = count(followers);
  if (card.followers != null) card.followerLabel = /[KM]$/i.test(followers) ? followers : card.followers.toLocaleString('en-US');
  card.format = get('format');
  card.language = get('language');
  const urls = get('posts').split(/\s+/).map(publicLink);
  const views = get('views').split(/\s+/).map(count);
  if (urls.length < 2 || urls.length > 3 || views.length !== urls.length ||
      views.includes(undefined) || urls.some((url, i) => url !== cited[i])) return;
  const hosts = urls.map(url => new URL(url).hostname.replace(/^(www|m)\./, '').replace(/^youtu\.be$/, 'youtube.com'));
  if (new Set(hosts).size !== 1) return;
  views.sort((a, b) => a - b);
  card.medianViews = views.length === 3 ? views[1] : (views[0] + views[1]) / 2;
  card.viewSample = views.length;
}

function engagement(responses, signals, threads) {
  const parts = /^(\d)\/(\d)$/.exec(threads);
  if (!parts || !/^\d+$/.test(responses) || !/^\d+$/.test(signals)) return null;
  const [, readable, interested] = parts.map(Number);
  if (readable < 2 || readable > 3 || interested > readable || +responses < readable ||
      +responses > readable * 20 || +signals > +responses || +signals < interested ||
      +signals > interested * 20 || +responses - +signals < readable - interested) return null;
  return { interested, summary: `${signals} of ${responses} comments showed interest across ${readable} posts` };
}

export function assess(card, get, relevant, links) {
  const threads = get('threads');
  const response = +threads.split('/')[0] <= Math.min(relevant, card.posts.length)
    ? engagement(get('responses'), get('signals'), threads) : null;
  const ratings = get('ratings');
  if (response) {
    card.interestedPosts = response.interested;
    card.interest = get('signals') + ' of ' + get('responses') + ' comments';
  }
  const assessed = !!response && /^[012]{4}$/.test(ratings);
  const [content, fit, bio, recent] = ratings.split('').map(Number);
  if (assessed) {
    card.score = (30 * Math.min(2, response.interested) + 25 * content + 25 * fit + 10 * bio + 10 * recent) / 2;
    card.recommend = response.interested >= 2;
  }
  card.marketFit = fit || 0;
  const label = !assessed ? 'Content fit · audience unconfirmed' : response.interested ? 'Audience interest observed' : 'No customer interest observed';
  card.evidence = assessed ? response.summary : 'Audience interest unconfirmed';
  const source = publicLink(get('contact source'));
  const contactSource = get('contact') && links.has(source) ? source : '';
  const reach = [
    card.followerLabel && card.followerLabel + ' followers',
    card.medianViews != null && card.medianViews.toLocaleString('en-US') + ' median views across ' + card.viewSample + ' posts',
  ].filter(Boolean).join(' · ');
  card.cells = [card.name, card.market, card.why, card.evidence, label, get('sample'), card.url,
    card.posts.join(' '), contactSource ? get('contact') : '', contactSource, reach || get('reach')];
}
