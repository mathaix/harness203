import { publicLink } from './profiles.js';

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
  card.cells = [card.name, card.market, card.why, card.evidence, label, get('sample'), card.url,
    card.posts.join(' '), contactSource ? get('contact') : '', contactSource, get('reach')];
}
