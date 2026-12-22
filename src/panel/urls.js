// Addresses, cut down to the part that matters.

export const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
};

// Chrome keeps the highlight part of a link (#:~:text=…) in a tab's address but hides it
// from the page. Take it off before comparing the two.
export const pageUrl = (url) => String(url ?? '').replace(/#(.*?):~:.*$/, (_, id) => (id ? '#' + id : ''));

// The website an address belongs to. Notes, conversations and trust belong to websites,
// so only web addresses count.
export const siteOf = (url) => (/^https?:/.test(url ?? '') ? originOf(url) : '');

export const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return url || '';
  }
};

export const shortAddress = (url) => {
  try {
    const u = new URL(url);
    const short = u.host.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname);
    return short.length > 60 ? short.slice(0, 59) + '…' : short;
  } catch {
    return 'the page';
  }
};
