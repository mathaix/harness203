import { decryptBytes, encryptBytes } from '../seal.js';
import { fileQueue } from './file-queue.js';

export const emptyCache = () => ({ records: {}, pending: [], deleted: {}, cursor: null, chats: {} });

function finished(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}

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
  // Web Crypto cannot run inside a live IDB transaction. Serialize the whole
  // read/edit/write across panels with a lock distinct from sync and purge.
  const slot = 'cloud-cache:' + accountId;
  const transaction = (edit, clear = false) => navigator.locks.request(slot, async () => {
    const tx = db.transaction('accounts');
    const store = tx.objectStore('accounts');
    const version = store.get(epochKey);
    const request = store.get(accountId);
    await finished(tx);
    epoch ??= version.result ?? 0;
    if (epoch !== (version.result ?? 0)) {
      throw Object.assign(new Error('Signed out in another panel.'), { code: 'signed_out' });
    }
    // Revocation and account deletion must still erase an unreadable cache.
    const saved = clear && !edit ? undefined : request.result;
    const cache = saved?.protectedCache
      ? JSON.parse(new TextDecoder().decode(await decryptBytes(slot, saved.protectedCache)))
      : saved ?? emptyCache();
    edit?.(cache);
    // Rewrite a legacy cache on first use, including a read before going offline.
    if (clear || edit || (saved && !saved.protectedCache)) {
      const protectedCache = clear ? null : await encryptBytes(slot, new TextEncoder().encode(JSON.stringify(cache)));
      const write = db.transaction('accounts', 'readwrite');
      const records = write.objectStore('accounts');
      if (clear) {
        records.delete(accountId);
        records.put(epoch + 1, epochKey);
      } else records.put({ protectedCache }, accountId);
      await finished(write);
    }
    if (!closed && (clear || edit)) channel.postMessage(clear ? 'signed_out' : 'changed');
    return cache;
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
