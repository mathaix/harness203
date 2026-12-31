// The one way into extension storage. Private content and credentials are encrypted on the way in and opened on the
// way out. ChatGPT credentials live separately in macOS Keychain.
import { contentKeys, plainItems, seal, unseal, UnreadableContent } from './seal.js';

// Encrypting takes a moment, so calls wait their turn: a later one never overtakes an earlier one.
let last = Promise.resolve();
const inTurn = (job) => (last = last.catch(() => {}).then(job));
// Writes also take a lock shared by every panel and the worker, or converting old credentials in
// the worker could write back one the user has just removed in a panel.
const write = (job) => inTurn(() => navigator.locks.request('harness203:storage', job));

export const store = {
  get: (keys) => inTurn(async () => unseal(await chrome.storage.local.get(keys))),
  set: (patch) => {
    const now = structuredClone(patch); // the caller may go on changing its own copy
    return write(async () => chrome.storage.local.set(await seal(now)));
  },
  remove: (keys) => write(() => chrome.storage.local.remove(keys)),
};

// Temporary tab ownership must not survive a browser restart and tab ID reuse.
export const session = {
  read: async key => (await chrome.storage.session.get(key))[key],
  all: () => chrome.storage.session.get(null),
  set: items => chrome.storage.session.set(items),
  remove: key => chrome.storage.session.remove(key),
};

// Rewriting a list gives its saved credentials new ciphertext even when they are unchanged.
export const changedLists = async (key, { oldValue, newValue }) => Promise.all([oldValue, newValue].map(async list =>
  (await unseal({ [key]: list ?? [] }))[key]));

// Encrypt what an earlier version saved as plain text. Runs in the worker, before a panel is open.
export const sealSaved = () => write(async () => {
  const names = await plainItems(await chrome.storage.local.get(null));
  // Convert one key at a time so a quota failure leaves the original intact
  // and does not prevent the remaining items from being protected.
  let failure;
  for (const name of names) {
    try { await chrome.storage.local.set(await seal(await chrome.storage.local.get(name), { migrate: true })); }
    catch (error) { failure = error; }
  }
  if (failure) throw failure;
});

export const read = async (key, fallback) => (await store.get(key))[key] ?? fallback;

// Offer recovery only for content that failed authenticated decryption.
// Keep the original ciphertext in this profile, outside the active lists.
export async function prepareRecovery(error) {
  if (!(error instanceof UnreadableContent)) return;
  const records = await inTurn(() => chrome.storage.local.get(contentKeys));
  const archive = {}, fresh = {};
  for (const [name, value] of Object.entries(records)) {
    try { await unseal({ [name]: value }); }
    catch (err) {
      if (!(err instanceof UnreadableContent)) throw err;
      archive[name] = value;
      fresh[name] = name === 'memory' || name === 'hookRuns' ? {} : [];
    }
  }
  const names = Object.keys(archive);
  if (!names.length) return;
  return {
    names,
    setAside: () => write(async () => {
      const current = await chrome.storage.local.get(names);
      if (names.some(name => current[name] !== archive[name])) return false;
      // One write, so a quota failure cannot leave just the empty lists.
      await chrome.storage.local.set({ ['recovery:' + crypto.randomUUID()]: archive, ...await seal(fresh) });
      return true;
    }),
  };
}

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
