import { describePlan } from './describe.js';
import { openVideoGrid } from './grid.js';
import { checkLayoutFields, planViews, tiles } from './plan.js';

// Tell the model where misplaced fields belong before Pi rejects them.
openViews.prepareArguments = checkLayoutFields;

// A popup's initial about:blank can finish after windows.create resolves
// and replace a navigation started too early. Chrome may omit its URL.
export async function waitForBlank(readTab, windowId, signal) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    const tab = await readTab();
    signal?.throwIfAborted();
    if (tab.windowId !== windowId || (tab.url && tab.url !== 'about:blank') ||
        (tab.pendingUrl && tab.pendingUrl !== 'about:blank')) {
      throw new Error('The view changed before it opened.');
    }
    if (tab.status === 'complete' && !tab.pendingUrl) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('The view did not finish opening.');
}

export default async function openViews(args, { approve, signal, incognito, windowId, manageViews, onCanvas }, fields) {
  const plan = planViews(args, fields);
  const { addresses, layout, audio } = plan;
  if (layout === 'video_grid' && incognito) throw new Error('Video Grid needs a regular Chrome tab. You can use tiled windows in Incognito.');
  const { ask, detail, preview, subject, playback, controls } = describePlan(plan);
  await approve(ask, { addresses, detail, preview });
  if (layout === 'video_grid') {
    const { opened, receipt } = await openVideoGrid(plan, windowId, signal);
    onCanvas?.(opened);
    return {
      summary: `Opened Video Grid with ${subject}`,
      result: ['Opened one Video Grid tab.', receipt, playback, controls, 'Player availability and playback are unverified.'].filter(Boolean).join(' '),
    };
  }
  const bounds = tiles(addresses.length, layout, screen);
  const views = new Map();
  try {
    for (const [i, url] of addresses.entries()) {
      signal?.throwIfAborted();
      // Mute before navigating so a playing page cannot briefly start at full volume.
      const win = await chrome.windows.create({ type: 'popup', url: 'about:blank', focused: true, incognito, ...bounds[i] });
      const id = win.tabs[0].id;
      try {
        if (audio === 'mute' || (audio === 'focus' && i > 0)) await chrome.tabs.update(id, { muted: true });
        await waitForBlank(() => chrome.tabs.get(id), win.id, signal);
        await chrome.tabs.update(id, { url });
        views.set(id, win.id);
      } catch (error) {
        const tab = await chrome.tabs.get(id).catch(() => null);
        if (tab?.windowId === win.id && tab.url === 'about:blank' && !tab.pendingUrl) await chrome.tabs.remove(id).catch(() => {});
        throw error;
      }
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (!views.size) throw new Error('Chrome could not open the views.');
    return { summary: `Opened ${views.size} of ${addresses.length} views`, result: `Chrome opened only the first ${views.size} views. Do not retry automatically.` };
  } finally {
    if (views.size) await manageViews(views, audio, addresses);
  }
  // Bring the first tile forward after creation, leaving the source window untouched.
  await chrome.windows.update(views.values().next().value, { focused: true }).catch(() => {});
  return {
    summary: `Opened ${views.size} views`,
    result: `Opened ${views.size} windows in order (${layout}). ${detail} Show views brings them forward. Gather tabs returns them to this window. Page loads and playback are unverified.`,
  };
}
