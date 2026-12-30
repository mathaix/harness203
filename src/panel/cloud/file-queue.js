import { decryptBytes, encryptBytes } from '../seal.js';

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

// Keep just the index, consent version and retry fields available to the
// transaction. A retry can change without rewriting a multi-megabyte image.
const slot = file => JSON.stringify(['cloud-file', file.accountId, file.id, file.version]);
async function pack(file) {
  const { id, accountId, version, after, tries, conversationId, blob, ...meta } = file;
  const name = slot(file);
  const info = await encryptBytes(name + ':info', new TextEncoder().encode(JSON.stringify(meta)));
  const content = await encryptBytes(name + ':blob', await blob.arrayBuffer());
  return { id, accountId, version, after, tries, conversationId, info, content };
}

async function unpack(file) {
  const { info, content, ...fields } = file;
  const name = slot(file);
  const meta = JSON.parse(new TextDecoder().decode(await decryptBytes(name + ':info', info)));
  const blob = new Blob([await decryptBytes(name + ':blob', content)], { type: meta.type ?? '' });
  return { ...fields, ...meta, blob };
}

async function list(accountId) {
  const rows = await run('readonly', files => files.index('account').getAll(accountId));
  const result = [];
  for (const row of rows) {
    if (row.blob) {
      // A concurrent send or sign-out can remove the legacy file while we encrypt it.
      const sealed = await pack(row);
      await run('readwrite', files => {
        const request = files.get(row.id);
        request.onsuccess = () => {
          const current = request.result;
          if (current?.blob) files.put({ ...sealed, after: current.after, tries: current.tries, conversationId: current.conversationId });
        };
      });
      result.push(row);
    } else result.push(await unpack(row));
  }
  return result;
}

export const fileQueue = {
  count: accountId => run('readonly', files => files.index('account').count(accountId)),
  list,
  put: async file => {
    const sealed = await pack(file);
    return run('readwrite', files => files.put(sealed));
  },
  // Only a file still waiting is changed: one sent or dropped meanwhile must not come back.
  change: (id, patch) => run('readwrite', files => {
    const request = files.get(id);
    request.onsuccess = () => { if (request.result) files.put({ ...request.result, ...patch }); };
  }),
  remove: id => run('readwrite', files => files.delete(id)),
  clear: (accountId, through = Infinity) => run('readwrite', files => {
    const request = files.index('account').openCursor(accountId);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (through === Infinity || cursor.value.version <= through) cursor.delete();
      cursor.continue();
    };
  }),
};
