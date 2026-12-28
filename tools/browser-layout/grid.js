// Like the full table view, send the data once over an extension-only
// channel. Neither the approved links nor model labels go into the tab URL.
export async function openVideoGrid(plan, windowId, signal) {
  const key = crypto.randomUUID();
  const channel = new BroadcastChannel('videos-' + key);
  const url = chrome.runtime.getURL('video-grid.html#' + key);
  let timer, abort, opening;
  try {
    signal?.throwIfAborted();
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => reject(new Error('Video Grid did not open.')), 15000);
      channel.onmessage = ({ data }) => {
        if (data === 'ready') channel.postMessage(plan);
        if (data === 'opened') resolve();
        if (data?.opened && plan.layout === 'video_grid') resolve(data);
        if (data === 'failed') reject(new Error('Could not prepare the video players. No videos were loaded.'));
      };
      opening = chrome.tabs.create({ windowId, url });
      opening.catch(reject);
    });
  } finally {
    signal?.removeEventListener('abort', abort);
    clearTimeout(timer);
    channel.close();
    // Stop can arrive before Chrome returns the tab. Leave it alone if
    // the user has moved it or started navigating to a different page.
    if (signal?.aborted && opening) {
      const created = await opening.catch(() => null);
      const tab = created && await chrome.tabs.get(created.id).catch(() => null);
      if (tab && tab.windowId === created.windowId && (tab.pendingUrl || tab.url) === url) {
        await chrome.tabs.remove(tab.id).catch(() => {});
      }
    }
  }
}
