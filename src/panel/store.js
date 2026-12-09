// The one way into extension storage. Everything harness203 keeps is in chrome.storage.local.

export const store = {
  get: (keys) => chrome.storage.local.get(keys),
  set: (patch) => chrome.storage.local.set(patch),
  remove: (keys) => chrome.storage.local.remove(keys),
};

export const read = async (key, fallback) => (await store.get(key))[key] ?? fallback;

// A list under one key that only grows at the end. The oldest entries make room once it
// passes `limit` entries or `maxChars` characters. Saves run one at a time, across every
// open panel (each tab has its own), so that none is lost.
export function keptList(key, limit, maxChars) {
  const load = () => read(key, []);
  const add = (entry) =>
    navigator.locks
      .request(`harness203:${key}`, async () => {
        const list = await load();
        list.push(entry);
        while (list.length > limit || (list.length > 1 && JSON.stringify(list).length > maxChars)) list.shift();
        await store.set({ [key]: list });
      })
      .catch(() => {});
  return { load, add, clear: () => store.remove(key) };
}
