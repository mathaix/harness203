// Chrome omits the extension origin from the Referer. Identify this client
// to YouTube only for the approved embed navigations in this grid.
let activeTab;
export async function identifyGrid(sources) {
  const ids = [...new Set(sources.filter(s => s.provider === 'YouTube').map(s => s.id))];
  if (!ids.length) {
    if (activeTab) await forgetGrid(activeTab);
    return;
  }
  const { id } = await chrome.tabs.getCurrent();
  const name = chrome.runtime.getManifest().name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'extension';
  const value = 'https://' + name + '.' + chrome.runtime.id + '/';
  const rules = chrome.declarativeNetRequest;
  // videoSource permits only letters, digits, underscores and hyphens in IDs.
  await rules.updateSessionRules({ removeRuleIds: [id], addRules: [{
    id,
    action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'set', value }] },
    condition: {
      tabIds: [id], initiatorDomains: [chrome.runtime.id], resourceTypes: ['sub_frame'],
      regexFilter: '^https://www[.]youtube[.]com/embed/(' + ids.join('|') + ')[?]',
      isUrlFilterCaseSensitive: true,
    },
  }] });
  if (!activeTab) {
    activeTab = id;
    window.addEventListener('pagehide', () => rules.updateSessionRules({ removeRuleIds: [id] }), { once: true });
  }
}

// A tab can close before its page handles pagehide. Session rule IDs are
// the grid tab IDs, so closing one grid leaves every other grid alone.
export async function forgetGrid(id) {
  const rules = chrome.declarativeNetRequest;
  if ((await rules.getSessionRules({ ruleIds: [id] })).length) await rules.updateSessionRules({ removeRuleIds: [id] });
}
