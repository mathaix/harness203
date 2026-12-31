// A disposable extension profile. Use the real startup listener for upgrades
// and the same storage modules as the panel to read the results.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { launch } from './hook-app.mjs';
import { saved } from './saved.mjs';

const profile = await mkdtemp(join(tmpdir(), 'h203-storage-'));
const legacy = {
  agentSkills: [{ body: 'Private skill' }], styleHooks: [{ origin: 'https://example.test', css: 'h1{}' }], skillHooks: [],
  history: [{ id: 'one', text: 'Example history 🧭' }], memory: { sites: { 'https://example.test': [{ text: 'My note' }] } },
  traces: [{ prompt: 'A long trace'.repeat(30000) }], feedback: [{ text: 'Example feedback' }],
  routines: [{ steps: [{ value: 'Sample entry' }] }], hookRuns: { one: [{ said: 'A saved result' }] },
};
const keys = Object.keys(legacy);
const module = (await build({ stdin: { resolveDir: process.cwd(), contents: `
  export { cloudStore } from './src/panel/cloud/store.js';
  export { fileQueue } from './src/panel/cloud/file-queue.js';
  export { store } from './src/panel/store.js';
` }, format: 'iife', globalName: 'stores', bundle: true, write: false })).outputFiles[0].text;
let ctx;
async function start() {
  ctx = await launch(profile);
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  await worker.evaluate(module);
  return worker;
}
try {
  let worker = await start();
  await worker.evaluate(async items => {
    await chrome.storage.local.set(items);
    chrome.runtime.onStartup.dispatch();
  }, legacy);
  const raw = () => worker.evaluate(names => chrome.storage.local.get(names), keys);
  for (let i = 0; i < 100 && Object.values(await raw()).some(v => typeof v !== 'string'); i++)
    await new Promise(resolve => setTimeout(resolve, 50));
  const first = await raw();
  for (const name of keys) assert.match(first[name], /^data1:/);
  assert.deepEqual(await saved(worker, keys), legacy);
  // A damaged style change must not leave an unhandled rejection in the worker.
  const errors = await worker.evaluate(async () => {
    const errors = [];
    const capture = event => errors.push(event.reason.message);
    self.addEventListener('unhandledrejection', capture);
    try {
      chrome.storage.onChanged.dispatch({ styleHooks: { newValue: 'unreadable' } }, 'local');
      await chrome.storage.local.get('styleHooks');
      return errors;
    } finally {
      self.removeEventListener('unhandledrejection', capture);
    }
  });
  assert.deepEqual(errors, []);
  await worker.evaluate(() => stores.store.set({ history: undefined }));
  assert.equal((await raw()).history, first.history, 'an undefined patch must preserve saved history');
  await worker.evaluate(items => stores.store.set(items), legacy);
  for (const [key, value] of Object.entries(await raw())) assert.notEqual(value, first[key]);
  await worker.evaluate(async () => {
    const a = await stores.cloudStore('test'), b = await stores.cloudStore('test');
    await Promise.all([a.update(c => c.pending.push('first entry')), b.update(c => c.pending.push('second entry'))]);
    await stores.fileQueue.put({ accountId: 'test', id: 'one', name: 'private.png', version: 4,
      type: 'image/png', blob: new Blob(['synthetic picture'], { type: 'image/png' }) });
    await stores.fileQueue.change('one', { tries: 1 });
    // Older Cloud builds wrote structured clones directly, including Blobs.
    async function seed(dbName, table, value, id) {
      const request = indexedDB.open(dbName);
      const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
      const tx = db.transaction(table, 'readwrite');
      tx.objectStore(table).put(value, id);
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
      db.close();
    }
    await seed('harness203-cloud-local', 'accounts', { pending: ['old edit'] }, 'old');
    await seed('harness203-cloud-files', 'files', { accountId: 'old', id: 'two', version: 2,
      name: 'note.txt', type: 'text/plain', blob: new Blob(['old file'], { type: 'text/plain' }) });
    const old = await stores.cloudStore('old');
    await old.read();
    await stores.fileQueue.list('old');
    old.close();
    a.close();
    b.close();
  });
  await ctx.close();
  worker = await start();
  assert.deepEqual(await saved(worker, keys), legacy);
  const result = await worker.evaluate(async () => {
    async function read(dbName, table, id) {
      const req = indexedDB.open(dbName);
      const db = await new Promise(resolve => { req.onsuccess = () => resolve(req.result); });
      const record = db.transaction(table).objectStore(table).get(id);
      return new Promise(resolve => { record.onsuccess = () => { db.close(); resolve(record.result); }; });
    }
    const migrated = await read('harness203-cloud-local', 'accounts', 'old');
    const migratedFile = await read('harness203-cloud-files', 'files', 'two');
    const old = await stores.cloudStore('old');
    const oldEdit = (await old.read()).pending[0];
    const oldText = await (await stores.fileQueue.list('old'))[0].blob.text();
    old.close();
    const cache = await read('harness203-cloud-local', 'accounts', 'test');
    const file = await read('harness203-cloud-files', 'files', 'one');
    const a = await stores.cloudStore('test'), b = await stores.cloudStore('test');
    const { pending } = await a.read();
    const [restored] = await stores.fileQueue.list('test');
    await b.clear();
    let stale;
    try { await a.update(c => c.pending.push('late')); } catch (err) { stale = err.code; }
    a.close();
    b.close();
    return { oldEdit, oldText, migrated: !!migrated.protectedCache && !migrated.pending &&
        !!migratedFile.content && !migratedFile.blob && !migratedFile.name,
      pending: pending.sort(), stale, count: await stores.fileQueue.count('test'),
      encrypted: cache.protectedCache?.body instanceof ArrayBuffer && !cache.pending &&
        file.content?.body instanceof ArrayBuffer && file.info?.body instanceof ArrayBuffer && !file.blob && !file.name,
      restored: [restored.name, await restored.blob.text(), restored.blob.type, restored.tries] };
  });
  assert.deepEqual(result, { oldEdit: 'old edit', oldText: 'old file', migrated: true, pending: ['first entry', 'second entry'], stale: 'signed_out', count: 0, encrypted: true,
    restored: ['private.png', 'synthetic picture', 'image/png', 1] });
  // A misplaced encrypted record must never appear as empty history.
  await worker.evaluate(async () => {
    const { traces } = await chrome.storage.local.get('traces');
    await chrome.storage.local.set({ history: traces });
  });
  await assert.rejects(saved(worker, 'history'), /OperationError/);
  assert.equal((await raw()).history, (await raw()).traces);
  console.log('PASS encrypted storage, migration, restart, concurrent edits and sign-out');

  // Restore real encrypted records into a different disposable profile, without their key.
  await ctx.close();
  const other = await mkdtemp(join(tmpdir(), 'h203-no-key-'));
  try {
    ctx = await launch(other);
    worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
    await worker.evaluate(module);
    await worker.evaluate(async records => {
      await stores.store.set({ memory: { everywhere: [{ text: 'Readable' }] } });
      await chrome.storage.local.set(records);
    }, { routines: first.routines, history: first.history });
    const url = new URL('/panel.html', worker.url()).href;
    const ui = await ctx.newPage();
    ui.setDefaultTimeout(5000);
    const errors = [];
    ui.on('pageerror', error => errors.push(error.name));
    const screen = ui.locator('#storage-recovery');
    const retry = ui.getByRole('button', { name: 'Try again' });
    const recover = ui.getByRole('button', { name: 'Set aside and reopen' });
    const reloadBy = button => Promise.all([ui.waitForEvent('framenavigated'), button.click()]);
    const archives = () => worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null))
      .filter(([key]) => key.startsWith('recovery:')).map(([, records]) => records));
    const original = await raw();
    const runner = await ctx.newPage();
    const closed = runner.waitForEvent('close', { timeout: 5000 });
    await runner.goto(url + '?hook=test', { waitUntil: 'commit' });
    await closed;
    assert.deepEqual(await raw(), original);
    await ui.goto(url);
    await recover.waitFor();
    assert.match(await screen.innerText(), /routines/);
    assert.equal(await ui.locator('#composer').count(), 0);
    await reloadBy(retry);
    await recover.waitFor();
    assert.deepEqual(await raw(), original);
    assert.deepEqual(await archives(), []);
    // Another panel repaired a record while this prompt was open.
    await worker.evaluate(() => stores.store.set({ history: [{ text: 'Recovered elsewhere' }] }));
    await recover.click();
    await screen.getByRole('alert').waitFor();
    assert.match(await screen.getByRole('alert').innerText(), /changed/);
    assert.deepEqual(await archives(), []);
    assert.equal((await raw()).routines, first.routines);
    await reloadBy(retry);
    await recover.waitFor();
    assert.doesNotMatch(await screen.innerText(), /history/);
    await reloadBy(recover);
    await ui.locator('#terms-view').waitFor();
    assert.deepEqual(await archives(), [{ routines: first.routines }]);
    assert.deepEqual(await saved(worker, ['routines', 'history', 'memory']), {
      routines: [], history: [{ text: 'Recovered elsewhere' }], memory: { everywhere: [{ text: 'Readable' }] },
    });
    await ctx.close();
    ctx = await launch(other);
    worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
    const reopened = await ctx.newPage();
    await reopened.goto(url);
    await reopened.locator('#terms-view').waitFor({ timeout: 5000 });
    assert.deepEqual(await archives(), [{ routines: first.routines }]);
    await reopened.close();
    // A newer format must never trigger the missing-key action.
    await worker.evaluate(() => chrome.storage.local.set({ routines: 'future-format' }));
    const future = await ctx.newPage();
    await future.goto(url);
    await future.locator('#storage-recovery').waitFor({ timeout: 5000 });
    assert.equal(await future.getByRole('button', { name: 'Set aside and reopen' }).count(), 0);
    assert.equal((await raw()).routines, 'future-format');
    assert.deepEqual(errors, []);
    console.log('PASS missing profile key, retry, concurrent repair, recovery and restart');
  } finally {
    await ctx.close();
    await rm(other, { recursive: true, force: true });
  }
} finally {
  await ctx?.close();
  await rm(profile, { recursive: true, force: true });
}
