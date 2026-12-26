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
  const transaction = edit => new Promise((resolve, reject) => {
    const tx = db.transaction('accounts', edit ? 'readwrite' : 'readonly');
    const store = tx.objectStore('accounts');
    const request = store.get(accountId);
    let cache, error;
    request.onsuccess = () => {
      cache = request.result ?? emptyCache();
      if (!edit) return;
      try { edit(cache); store.put(cache, accountId); }
      catch (err) { error = err; tx.abort(); }
    };
    tx.onabort = () => reject(error ?? tx.error);
    tx.oncomplete = () => {
      if (edit && !closed) channel.postMessage('changed');
      resolve(cache);
    };
  });
  return {
    read: () => transaction(),
    update: transaction,
    lock: run => navigator.locks.request('harness203-cloud:' + accountId, run),
    listen: listener => channel.addEventListener('message', listener),
    close: () => { closed = true; channel.close(); db.close(); },
  };
}
