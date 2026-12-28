import { fileQueue } from './file-queue.js';

export const emptyCache = () => ({ records: {}, pending: [], deleted: {}, cursor: null, chats: {} });

export async function cloudStore(accountId) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('harness203-cloud-local', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('accounts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const channel = new BroadcastChannel('harness203-cloud:' + accountId);
  let closed = false;
  // A suspended panel may miss the broadcast. Never let it refill a signed-out cache.
  const epochKey = ['epoch', accountId];
  let epoch;
  const transaction = (edit, clear = false) => new Promise((resolve, reject) => {
    const tx = db.transaction('accounts', edit || clear ? 'readwrite' : 'readonly');
    const store = tx.objectStore('accounts');
    const version = store.get(epochKey);
    const request = store.get(accountId);
    let cache, error;
    request.onsuccess = () => {
      try {
        epoch ??= version.result ?? 0;
        if (epoch !== (version.result ?? 0)) {
          throw Object.assign(new Error('Signed out in another panel.'), { code: 'signed_out' });
        }
        cache = request.result ?? emptyCache();
        edit?.(cache);
        if (clear) {
          store.delete(accountId);
          store.put(epoch + 1, epochKey);
        } else if (edit) store.put(cache, accountId);
      }
      catch (err) { error = err; tx.abort(); }
    };
    tx.onabort = () => reject(error ?? tx.error);
    tx.oncomplete = () => {
      if (clear && !closed) channel.postMessage('signed_out');
      else if (edit && !closed) channel.postMessage('changed');
      resolve(cache);
    };
  });
  return {
    rememberVault: check => new Promise((resolve, reject) => {
      const tx = db.transaction('accounts', 'readwrite');
      const store = tx.objectStore('accounts');
      const key = ['vault-version', accountId];
      const request = store.get(key);
      let error;
      request.onsuccess = () => {
        try { store.put(check(request.result), key); }
        catch (err) { error = err; tx.abort(); }
      };
      tx.onabort = () => reject(error ?? tx.error);
      tx.oncomplete = () => resolve();
    }),
    read: () => transaction(),
    update: edit => transaction(edit),
    // Leaving the account takes its waiting files too.
    clear: async check => {
      const cache = await transaction(check, true);
      await fileQueue.clear(accountId);
      return cache;
    },
    lock: run => navigator.locks.request('harness203-cloud:' + accountId, run),
    // A purge must not race a new offline draft between checking the queue and clearing it.
    protect: (mode, run) => navigator.locks.request('harness203-purge:' + accountId, { mode }, run),
    listen: listener => channel.addEventListener('message', listener),
    close: () => { closed = true; channel.close(); db.close(); },
  };
}
