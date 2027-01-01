// The worker never needs a model, provider settings or an open side panel.
import { forgetGrid } from '../src/video-grid/identity.js';
import { styleAllowed, localStyleAllowed } from '../src/panel/grants.js';
import { wireDelivery } from '../src/panel/hook-delivery-journal.js';
import { onHookAlarm, showBadge, syncAlarms, windowOpened } from '../src/panel/schedule.js';
import { openScheduledPage, runnerClosed, runnerMoved } from '../src/panel/scheduled-tabs.js';
import { changedLists, read, sealSaved, store } from '../src/panel/store.js';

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

// Only the top document can request its own styles. Never accept a site or
// tab ID supplied in the message, or return the user's list of other sites.
async function stylesFor(sender, path) {
  const { styleHooks = [], skillHooks = [] } = await store.get(['styleHooks', 'skillHooks']);
  const rules = styleHooks.filter(r => r?.origin === sender.origin);
  const local = skillHooks.filter(r => r?.localStyle && r.origin === sender.origin);
  if (!rules.length && !local.length) return [];
  const data = local.length && await store.get(['agentSkills', 'agentSkillsOff', 'settings']);
  // The page can see a new route before Chrome updates tabs.get. Give
  // Chrome time to catch up without trusting the requested path alone.
  for (const delay of [0, 30, 120, 350]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const tab = await chrome.tabs.get(sender.tab.id);
    const url = new URL(tab.url);
    if (url.origin !== sender.origin) return [];
    if (url.pathname !== path) continue;
    const styles = new Map();
    for (const rule of rules) {
      if (await styleAllowed(rule, tab.url)) styles.set(rule.id, { revision: rule.sha256, css: rule.css, path: rule.path });
    }
    for (const rule of local) {
      if (await localStyleAllowed(rule, tab.url, data)) styles.set(rule.id, { revision: rule.sha256, css: rule.localStyle, path: rule.path });
    }
    return [...styles.values()];
  }
  // Unconfirmed is not the same as "no styles": the page keeps what it has.
  return null;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'styles:get' || sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab?.id) return;
  stylesFor(sender, message.path).then(respond, () => respond(null));
  return true;
});

// Notify open documents on both the old and new sites. Each one requests
// fresh grants, so the notification itself contains no CSS or settings.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  const sites = new Set();
  try {
    if (changes.styleHooks) {
      const lists = await changedLists('styleHooks', changes.styleHooks);
      for (const rule of lists.filter(Array.isArray).flat()) sites.add(rule?.origin);
    }
    if (changes.skillHooks || changes.agentSkills || changes.agentSkillsOff || changes.settings) {
      const lists = changes.skillHooks ? await changedLists('skillHooks', changes.skillHooks) : [await read('skillHooks', [])];
      for (const rule of lists.filter(Array.isArray).flat()) if (rule?.localStyle) sites.add(rule.origin);
    }
  } catch { return; } // An unreadable change cannot tell us which sites to refresh.
  if (!sites.size) return;
  for (const tab of await chrome.tabs.query({})) {
    if (tab.url && sites.has(new URL(tab.url).origin)) {
      chrome.tabs.sendMessage(tab.id, { type: 'styles:refresh' }, { frameId: 0 }).catch(() => {});
    }
  }
});

wireDelivery();
chrome.tabs.onRemoved.addListener(id => forgetGrid(id).catch(() => {}));

// Scheduled hooks. Chrome may drop alarms when it restarts or the extension updates, so set them again then.
chrome.runtime.onMessage.addListener(openScheduledPage);
chrome.tabs.onRemoved.addListener(id => runnerClosed(id).catch(() => {}));
chrome.tabs.onUpdated.addListener((id, info) => runnerMoved(id, info)?.catch(() => {}));
chrome.windows.onCreated.addListener(windowOpened);
chrome.alarms.onAlarm.addListener((alarm) => onHookAlarm(alarm).catch(() => {}));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.skillHooks) changedLists('skillHooks', changes.skillHooks)
    .then(([previous]) => syncAlarms(Date.now(), previous)).catch(() => {});
  if (changes.hookRuns || changes.skillHooks) showBadge().catch(() => {});
});
for (const event of [chrome.runtime.onInstalled, chrome.runtime.onStartup]) {
  event.addListener(() => Promise.all([syncAlarms(), showBadge()]).catch(() => {}));
}

// Startup is the second chance, should the update have been cut short.
for (const event of [chrome.runtime.onInstalled, chrome.runtime.onStartup]) event.addListener(() => sealSaved().catch(() => {}));

// Clean up storage keys left behind by the removed Lenses feature on upgrade.
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const all = await chrome.storage.local.get(null);
    const stale = Object.keys(all).filter((k) => k === 'lenses' || k.startsWith('lensCache:'));
    if (stale.length) await chrome.storage.local.remove(stale);
  } catch {}
});
