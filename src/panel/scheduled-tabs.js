// The worker owns opening and closing the site. If the runner closes during
// tabs.create, its cleanup waits for the returned tab ID. Session storage
// survives a worker restart but never carries tab IDs across browser sessions.
import { recordRun } from './hook-activity.js';
import { read, session } from './store.js';

const key = id => 'scheduledTab:' + id;
const inTurn = (id, job) => navigator.locks.request(key(id), () => job(key(id)));

export async function withScheduledTabs(id, revision, job) {
  const runner = await chrome.tabs.getCurrent();
  const run = crypto.randomUUID();
  await session.set({ [key(runner.id)]: { id, revision, run } });
  try {
    return await job(run, async () => {
      const page = await chrome.runtime.sendMessage({ type: 'schedule:open', run });
      if (!page) throw new Error('The check could not open the page.');
      return page;
    }, () => inTurn(runner.id, async name => {
      const check = await session.read(name);
      if (check) await session.set({ [name]: { ...check, taken: true } }); // the worker may be the one that cleans up
    }));
  } finally {
    await cleanUp(runner.id, false);
  }
}

// The runner has already checked its grant. Never accept an address or tab ID
// from a message. Only its own top-level extension page can use this run once.
export function openScheduledPage(message, sender, respond) {
  if (message?.type !== 'schedule:open' || sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      !sender.tab?.id || !sender.url?.startsWith(chrome.runtime.getURL('panel.html?'))) return;
  inTurn(sender.tab.id, async name => {
    const check = await session.read(name);
    if (!check || check.run !== message.run || check.page) return null;
    const rules = await read('skillHooks', []);
    const rule = rules.find(r => r.id === check.id && r.sha256 === check.revision);
    if (!rule?.enabled || rule.event !== 'schedule') return null;
    const tab = await chrome.tabs.create({ url: rule.page, active: false, windowId: sender.tab.windowId });
    try {
      await session.set({ [name]: { ...check, page: tab.id } });
    } catch (error) {
      await closePage(tab.id);
      throw error;
    }
    return tab.id;
  }).then(respond, () => respond(null));
  return true;
}

async function closePage(id) {
  const tab = await chrome.tabs.get(id).catch(() => null);
  if (tab && !tab.active && !tab.pinned) await chrome.tabs.remove(id).catch(() => {});
}

const cleanUp = (id, interrupted) => inTurn(id, async name => {
  const check = await session.read(name);
  if (!check) return;
  if (check.page && !check.taken) await closePage(check.page);
  if (interrupted) await recordRun(check.id, { run: check.run, outcome: 'stopped', reason: 'you' });
  await session.remove(name);
});

// Hook ID to the tab checking for it now. Closing that tab stops the check: the worker notes it and closes the page.
export const checksRunning = async () => new Map(Object.entries(await session.all())
  .filter(([name]) => name.startsWith('scheduledTab:')).map(([name, check]) => [check.id, Number(name.slice('scheduledTab:'.length))]));
// Someone may have gone to another page in that tab. It is theirs then, and only the check ends.
const isRunner = url => url.startsWith(chrome.runtime.getURL('panel.html?hook='));
export async function stopCheck(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab && isRunner(tab.pendingUrl || tab.url || '')) await chrome.tabs.remove(tabId);
  else await runnerClosed(tabId);
}

export const runnerClosed = id => cleanUp(id, true);
export const runnerMoved = (id, { url }) => url && !isRunner(url) ? runnerClosed(id) : undefined;
