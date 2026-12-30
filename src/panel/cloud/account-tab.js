// The Cloud account page in a tab of its own. After a sign-in it opens beside the page the person was on, and
// its "Back to Harness203" button brings that page, and this panel with it, to the front again.
// The page signals by changing its own address to end in #back. That can do one thing only: show the tab the
// person came from. Nothing is read from the page and it is sent nothing.
import { currentTab } from '../tab.js';

import { site } from './target.js';

export const accountUrl = site + '/account/';

// `section` names the part of the page to open on, such as 'sync' for "Sync & privacy".
export async function openAccount(afterSignIn = false, section) {
  const from = afterSignIn ? await currentTab().catch(() => null) : null;
  const tab = await chrome.tabs.create({ url: accountUrl + (afterSignIn ? '?signin&from=extension' : section ? '?section=' + section : ''),
    ...(from?.id && { openerTabId: from.id, index: from.index + 1 }) });
  if (!from?.id) return;
  const back = (id, change) => {
    // Whatever else the address carries, only our own account page ending in #back counts.
    if (id !== tab.id || !change.url?.endsWith('#back') || change.url.split(/[?#]/)[0] !== accountUrl) return;
    chrome.tabs.update(from.id, { active: true }).catch(() => {});
    // The account tab may have been dragged to another window; bring the page's own window forward too.
    chrome.windows.update(from.windowId, { focused: true }).catch(() => {});
  };
  const closed = id => {
    if (id !== tab.id && id !== from.id) return;
    chrome.tabs.onUpdated.removeListener(back);
    chrome.tabs.onRemoved.removeListener(closed);
  };
  chrome.tabs.onUpdated.addListener(back);
  chrome.tabs.onRemoved.addListener(closed);
}
