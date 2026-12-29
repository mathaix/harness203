// A fresh, extension-origin channel per card. Page scripts cannot subscribe.
// The address holds only a random rendezvous ID. No table goes into storage.
export function tableWindow(snapshot, pin, saved) {
  let channel, windowId;
  function removed(id) {
    if (id !== windowId) return;
    window.removeEventListener('pagehide', close);
    chrome.windows.onRemoved.removeListener(removed);
    channel?.close();
    channel = windowId = undefined;
  }
  function close() {
    channel?.postMessage('closed');
    removed(windowId);
  }
  const update = () => channel?.postMessage(snapshot());
  async function open() {
    if (windowId) return chrome.windows.update(windowId, { focused: true });
    if (channel) return;
    const key = crypto.randomUUID();
    const pending = new BroadcastChannel(key);
    channel = pending;
    channel.onmessage = ({ data }) => {
      if (data === 'ready') update();
      else if (Array.isArray(data)) pin(data);
      else if (data?.saved) saved(data.saved);
    };
    try {
      const win = await chrome.windows.create({
        type: 'popup', url: chrome.runtime.getURL('table.html#' + key), width: 1120, height: 760,
      });
      if (channel !== pending) return;
      windowId = win.id;
      window.addEventListener('pagehide', close);
      chrome.windows.onRemoved.addListener(removed);
    } catch (error) {
      removed(windowId);
      throw error;
    }
  }
  return { open, update, close };
}
