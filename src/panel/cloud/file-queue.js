// Files waiting to go to the account, kept in this browser so that closing the panel loses nothing. A database
// of its own: the saved-work queue is one value read whole, which would load every waiting picture each time.
let opened;
const database = () => opened ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('harness203-cloud-files', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'id' }).createIndex('account', 'accountId');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opened = null; reject(request.error); };
});

async function run(mode, work) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const request = work(tx.objectStore('files'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const fileQueue = {
  list: accountId => run('readonly', files => files.index('account').getAll(accountId)),
  put: file => run('readwrite', files => files.put(file)),
  // Only a file still waiting is changed: one sent or dropped meanwhile must not come back.
  change: (id, patch) => run('readwrite', files => {
    const request = files.get(id);
    request.onsuccess = () => { if (request.result) files.put({ ...request.result, ...patch }); };
  }),
  remove: id => run('readwrite', files => files.delete(id)),
  clear: accountId => run('readwrite', files => {
    const request = files.index('account').openKeyCursor(accountId);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      files.delete(cursor.primaryKey);
      cursor.continue();
    };
  }),
};
