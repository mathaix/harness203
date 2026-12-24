// Like the full table view, send the data once over an extension-only
// channel. Neither the approved links nor model labels go into the tab URL.
export async function openVideoGrid(plan, windowId, signal) {
  const key = crypto.randomUUID();
  const channel = new BroadcastChannel('videos-' + key);
  const url = chrome.runtime.getURL('video-grid.html#' + key);
  let timer, abort;
  try {
    signal?.throwIfAborted();
    await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => reject(new Error('Video Grid did not open.')), 15000);
      channel.onmessage = ({ data }) => {
        if (data === 'ready') channel.postMessage(plan);
        if (data === 'opened') resolve();
        if (data === 'failed') reject(new Error('Could not prepare the video players. No videos were loaded.'));
      };
      chrome.tabs.create({ windowId, url }).catch(reject);
    });
  } finally {
    signal?.removeEventListener('abort', abort);
    clearTimeout(timer);
    channel.close();
  }
}
