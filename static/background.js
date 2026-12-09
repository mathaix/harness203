// Harness203 background worker. Deliberately small and stateless: it opens a
// side panel for each tab and locks extension storage away from web pages.

// Each tab gets a side panel of its own, pinned to that tab by its address. Chrome keeps
// one panel page alive per tab and shows the right one as tabs change, so every tab has an
// independent conversation, and a run in one tab carries on while another is in front.
// There is no window-wide panel: that one would act on whichever tab happened to be showing.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
chrome.sidePanel.setOptions({ enabled: false }).catch(() => {});
chrome.action.onClicked.addListener((tab) => {
  // Both calls are made at once: opening must happen while the click still counts.
  chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel.html?tab=${tab.id}`, enabled: true }).catch(() => {});
  chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
});

// Model keys live in storage.local. Content scripts run inside web pages, so
// they are never allowed to read extension storage.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});

// Clean up storage keys left behind by the removed Lenses feature on upgrade.
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const all = await chrome.storage.local.get(null);
    const stale = Object.keys(all).filter((k) => k === 'lenses' || k.startsWith('lensCache:'));
    if (stale.length) await chrome.storage.local.remove(stale);
  } catch {}
});
