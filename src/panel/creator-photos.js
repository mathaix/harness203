import { h } from '../lib.js';

// The approved skill loads previews automatically. Only derive requests
// from public profile and post links already accepted by creator-results.
// A search image or an arbitrary model-supplied URL cannot stand in for a face.
export function photoSource(href, post = false) {
  let url;
  try { url = new URL(href); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  // Public profile links often omit www. Request the canonical host directly
  // rather than following a redirect chosen by a response.
  if (host !== 'youtu.be') url.hostname = 'www.' + host;
  url.hash = '';
  const path = url.pathname.replace(/\/$/, '');
  if (url.search && !(post && host === 'youtube.com' && path === '/watch')) return null;
  if (host === 'youtube.com' || host === 'youtu.be') {
    if (post) {
      const id = host === 'youtu.be' ? path.slice(1) : path === '/watch' ? url.searchParams.get('v') : path.match(/^\/shorts\/([\w-]+)$/)?.[1];
      if (id && /^[\w-]{11}$/.test(id)) return { platform: 'YouTube', thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` };
    } else if (host === 'youtube.com' && /^\/(?:@|channel\/|user\/|c\/)[\w.-]+$/.test(path)) {
      return { platform: 'YouTube', page: url.href, cdn: 'yt3.googleusercontent.com' };
    }
  }
  if (host === 'instagram.com' && (post ? /^\/(p|reel|tv)\/[\w-]+$/ : /^\/(?!explore$|accounts$|reels$|popular$)[\w.]{1,30}$/).test(path)) {
    return { platform: 'Instagram', page: url.href, cdn: 'cdninstagram.com' };
  }
  if (host === 'tiktok.com' && (post ? /^\/@[\w.]+\/(video|photo)\/\d+$/ : /^\/@[\w.]+$/).test(path)) {
    return { platform: 'TikTok', page: url.href, cdn: 'tiktokcdn.com' };
  }
  return null;
}

// No cookies, redirects, referrer or persistent cache. Bound the decoded
// response stream even when the server omits Content-Length.
async function read(url, signal, html) {
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const valid = html ? mime === 'text/html' : /^image\/(png|jpeg|webp|avif)$/.test(mime);
  if (!response.ok || !valid || !response.body) {
    await response.body?.cancel();
    throw new Error('Photo unavailable');
  }
  const reader = response.body.getReader();
  const parts = [];
  let remaining = 2 * 1024 * 1024;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.length > remaining) {
        if (!html) throw new Error('Photo too large');
        parts.push(value.subarray(0, remaining));
        break;
      }
      parts.push(value);
      remaining -= value.length;
    }
    return new Blob(parts, { type: mime });
  } finally { await reader.cancel(); }
}

// Only the platform's own preview of the requested account or post qualifies.
// The detached document is never displayed. Ignore login walls and other accounts.
async function preview({ page, cdn, platform }, signal) {
  const html = await (await read(page, signal, true)).text();
  // YouTube puts metadata in the body, and a handle can appear only as
  // an alternate mobile URL alongside the channel ID.
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href');
  const previewUrl = doc.querySelector('meta[property="og:url"]')?.content || canonical;
  const identity = (s) => s?.replace(/^https:\/\/www\./, 'https://').replace(/\/$/, '');
  let src = doc.querySelector('meta[property="og:image"]')?.content;
  if (platform === 'TikTok' && !previewUrl) {
    // Some public profiles have no Open Graph tags. Read only the account's
    // JSON entry and require the exact handle. Never execute page scripts.
    const data = doc.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
    if (data?.type !== 'application/json') return null;
    const user = JSON.parse(data.textContent)?.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo?.user;
    if (!user?.uniqueId || new URL(page).pathname.replace(/\/$/, '') !== '/@' + user.uniqueId) return null;
    src = user.avatarMedium;
  } else if (identity(previewUrl) !== identity(page)) {
    if (platform === 'Instagram') {
      // A reel's preview URL can insert the author before the post path.
      // Require both the exact canonical page and the same case-sensitive ID.
      const path = /^https:\/\/(?:www\.)?instagram\.com\/[\w.]{1,30}(\/(?:reel|p|tv)\/[\w-]+)\/?$/.exec(previewUrl)?.[1];
      if (!path || identity(canonical) !== identity(page) || path !== new URL(page).pathname.replace(/\/$/, '')) return null;
    } else if (platform === 'YouTube') {
      const alternate = page.replace('https://www.youtube.com/', 'https://m.youtube.com/');
      if (![...doc.querySelectorAll('link[rel="alternate"]')].some((link) => link.getAttribute('href') === alternate)) return null;
    } else return null;
  }
  if (!src) return null;
  const image = new URL(src);
  const hosts = platform === 'TikTok' ? [cdn, 'tiktokcdn-us.com'] : [cdn];
  if (image.protocol !== 'https:' || image.port || image.username || image.password ||
      !hosts.some((host) => image.hostname === host || image.hostname.endsWith('.' + host))) return null;
  return image.href;
}

// The UI keeps only a small local raster, never the CDN URL or raw response.
export async function loadPhoto(source, signal) {
  try {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
    const url = source.thumbnail || await preview(source, timeout);
    if (!url || timeout.aborted) return null;
    const bitmap = await createImageBitmap(await read(url, timeout, false), { resizeWidth: 192 });
    try {
      if (!bitmap.height || bitmap.height > 768) return null;
      const canvas = h('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      return canvas.toDataURL('image/png');
    } finally { bitmap.close(); }
  } catch { return null; }
}
