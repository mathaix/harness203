// Compare evidence, never follower counts. Drop tracking and session
// parameters without losing video IDs.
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

// A model sometimes puts a post in the Profile column. It can support
// a lead, but never verifies the account behind it.
export function isSocialPost(url) {
  return /^https?:\/\/(?:(?:www\.|m\.)?(?:instagram\.com\/(?:p|reel|tv)\/|tiktok\.com\/@[^/]+\/(?:video|photo)\/|youtube\.com\/(?:watch\?v=|shorts\/))|youtu\.be\/).+/.test(url);
}

// A mention can supply a profile link without making the tagged person
// the author. Build only profile paths on the three preview platforms.
function profileFor(handle, source) {
  if (!handle || !source || !/^[\w.-]{1,30}$/.test(handle) || !/\w/.test(handle)) return '';
  const host = new URL(source).hostname.replace(/^(www|m)\./, '');
  if (host === 'youtube.com' || host === 'youtu.be') return 'https://www.youtube.com/@' + handle;
  if (handle.includes('-')) return '';
  if (host === 'tiktok.com') return 'https://www.tiktok.com/@' + handle;
  if (host === 'instagram.com' && !/^(accounts|explore|reels?|popular|p|tv|stories|direct)$/.test(handle))
    return 'https://www.instagram.com/' + handle + '/';
  return '';
}

// When the same handle appears on two networks the row must disambiguate.
// An article may name the network in prose, so accept a matching URL from
// the skill even if the source isn't itself a social platform.
export function inferredProfile(handle, options, supplied) {
  if (!options) return '';
  const candidate = profileFor(handle, supplied);
  const path = supplied && new URL(supplied).pathname.replace(/^\/@?|\/$/g, '').toLowerCase();
  if (candidate && path === handle && (!options.size || options.has(candidate))) return candidate;
  return options.size === 1 ? [...options][0] : '';
}

// Some MCP servers format each result as Title / URL / Content lines.
// With no clear boundary, keep mentions but don't assign them to a post.
function resultRows(body) {
  if (typeof body !== 'string') return body?.results;
  try { return JSON.parse(body)?.results; } catch {
    return body.split(/(?=^Title:\s)/im).map((block) => {
      const urls = [...block.matchAll(/^URL:[ \t]*(https?:\/\/\S+)[ \t]*$/gim)];
      return { url: urls.length === 1 ? urls[0][1] : '', content: block.replace(/^Content:[ \t]*/im, '') };
    });
  }
}

// Tavily often returns the reel and its author, with no profile link.
// Keep this association separate from observed URLs. It supplies a lead
// and a source, never permission to extract a guessed profile or export it.
export function observeAuthors({ authors, handles }, body) {
  const results = resultRows(body);
  if (!Array.isArray(results)) return;
  for (const result of results) {
    const post = publicLink(result?.url);
    const text = [result?.title, result?.content, result?.raw_content].join('\n');
    for (const match of text.matchAll(/(?:^|[\s(\[])@([\w.-]{1,30})(?=\s|$|[),!?:;\]])/g)) {
      const handle = match[1].toLowerCase().replace(/\.$/, '');
      if (!handles.has(handle)) handles.set(handle, new Set());
      const link = profileFor(handle, post);
      if (link) handles.get(handle).add(link);
    }
    let profile;
    if (/^https:\/\/www\.instagram\.com\/(p|reel|tv)\/[\w-]+\/$/.test(post)) {
      const matches = [...String(result.content ?? '').matchAll(/^- Author: @([\w.]{1,30})(?=\s|$)/gm)];
      if (matches.length === 1) profile = publicLink('https://www.instagram.com/' + matches[0][1]);
    } else {
      profile = /^(https:\/\/www\.tiktok\.com\/@[\w.]+)\/(?:video|photo)\/\d+\/?$/.exec(post)?.[1];
    }
    if (!profile) continue;
    const author = new URL(profile).pathname.replace(/^\/@?|\/$/g, '').toLowerCase();
    if (!handles.has(author)) handles.set(author, new Set());
    handles.get(author).add(profile);
    if (!authors.has(profile)) authors.set(profile, new Set());
    authors.get(profile).add(post);
  }
}
