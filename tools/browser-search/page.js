import { matchesSearch, resultLink } from './search.js';

const selectors = {
  youtube_channels: 'ytd-channel-renderer',
  youtube: 'ytd-video-renderer',
  google: '#search a[href] h3',
  bing: '#b_results li.b_algo h2 a[href]',
};

// Only return search cards. Avoid account menus, sponsored blocks, and
// surrounding personalized page text in the user's signed-in browser.
export default function ({ engine, address }, { shown, norm, clip }) {
  if (!matchesSearch(address, location.href)) return { moved: true };
  if (document.querySelector('#captcha-form, #b_captcha, form[action*="/sorry/"]')) return { blocked: true };
  const rows = new Map();
  for (const el of document.querySelectorAll(selectors[engine])) {
    if (!shown(el) || el.closest('#tads, [data-text-ad], .b_ad')) continue;
    const youtube = engine.startsWith('youtube');
    const link = youtube ? el.querySelector(engine === 'youtube' ? 'a#video-title[href]' : 'a[href]') : el.closest('a[href]');
    const url = resultLink(engine, link?.href);
    if (!url || rows.has(url)) continue;
    const text = clip(norm(el.innerText), youtube ? 200 : 120);
    if (text) rows.set(url, text);
    if (rows.size >= (engine === 'youtube_channels' ? 20 : 12)) break;
  }
  return { rows: [...rows].map(([url, text]) => ({ url, text })) };
}
