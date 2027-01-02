export const manualPlayback = ({ provider }) => provider === 'Instagram' || provider === 'X';

// Only player IDs cross into the embed URL. Strip playlist, tracking and share
// parameters before showing the destinations, and reject duplicate videos.
export function videoSource(url) {
  if (!/^https:\/\//i.test(url)) return;
  let parsed;
  try { parsed = new URL(url); } catch { return; }
  const { protocol, hostname, port, pathname, searchParams, username, password } = parsed;
  if (protocol !== 'https:' || port || username || password) return;
  const path = pathname.replace(/\/$/, '');
  let id;
  if (hostname === 'youtu.be') id = path.slice(1);
  if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(hostname)) {
    if (path === '/watch' && searchParams.getAll('v').length === 1) id = searchParams.get('v');
    else id = path.match(/^\/(?:shorts|live|embed)\/([\w-]{11})$/)?.[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) {
    return { provider: 'YouTube', id, url: 'https://www.youtube.com/watch?v=' + id };
  }
  if (['instagram.com', 'www.instagram.com'].includes(hostname)) {
    const match = path.match(/^\/(?:[\w.]{1,30}\/)?(reels?|p)\/([\w-]{5,32})$/);
    if (match) {
      const kind = match[1] === 'p' ? 'p' : 'reel';
      return { provider: 'Instagram', id: match[2], url: 'https://www.instagram.com/' + kind + '/' + match[2] + '/' };
    }
  }
  if (['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'].includes(hostname)) {
    const match = path.match(/^\/([a-z\d_]{1,15})\/status\/([1-9]\d{0,19})$/i);
    if (match) return { provider: 'X', id: match[2], url: 'https://x.com/' + match[1].toLowerCase() + '/status/' + match[2] };
  }
  if (['tiktok.com', 'www.tiktok.com'].includes(hostname)) {
    const match = path.match(/^\/@[\w.]{1,32}\/video\/(\d{15,22})$/);
    if (match) return { provider: 'TikTok', id: match[1], url: 'https://www.tiktok.com' + path };
  }
}

export function videoPlan(addresses, labels) {
  if (labels !== undefined && (!Array.isArray(labels) || labels.length !== addresses.length)) {
    throw new Error('Use one label per video or omit labels.');
  }
  const sources = addresses.map((address, index) => {
    const source = videoSource(address);
    if (!source) throw new Error('Video Grid needs supported direct video links. Use tiled windows for other pages.');
    const label = labels?.[index] ?? '';
    if (typeof label !== 'string' || label.length > 60 || /[\p{Cc}\p{Bidi_Control}]/u.test(label)) throw new Error('Use a short video label.');
    return { ...source, label: label.trim() };
  });
  if (new Set(sources.map(s => s.provider + s.id)).size !== sources.length) throw new Error('Choose different videos.');
  return sources;
}
