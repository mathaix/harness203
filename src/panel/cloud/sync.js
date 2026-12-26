const retryable = error => !error.status || error.status >= 500 || error.status === 429;
const deletedError = error => error.status === 410 && error.code === 'id_deleted';
const objectId = body => body.tableId ?? body.conversationId ?? body.id;

async function readRecord(client, id) {
  try {
    const record = await client.record(id);
    if (record.kind === 'table') {
      let page;
      record.rows = [];
      const sources = new Map();
      do {
        page = await client.rows(id, page?.nextOffset ?? 0);
        if (page.revision !== record.revision) throw new Error('Table changed while reading it.');
        record.rows.push(...page.rows);
        for (const source of page.sources) sources.set(source.id, source);
      } while (page.nextOffset !== null);
      record.sources = [...sources.values()];
    }
    return record;
  } catch (error) {
    if (error.status !== 404) throw error;
    return null;
  }
}

function markDeleted(cache, id, kind = cache.records[id]?.kind) {
  delete cache.records[id];
  cache.deleted[id] = kind ?? cache.deleted[id] ?? true;
  for (const op of cache.pending) {
    if (op.chatId === id || objectId(op.body) === id || op.body.sourceId === id) op.problem = 'deleted';
  }
}

async function inventory(client, store) {
  let page = await client.inventory();
  const watermark = page.watermark;
  const records = {};
  for (;;) {
    for (const entry of page.items) {
      const record = await readRecord(client, entry.id);
      if (record) records[entry.id] = record;
    }
    if (!page.next) break;
    page = await client.inventory(page.next, watermark);
  }
  await store.update(cache => {
    for (const id of Object.keys(cache.records)) if (!records[id]) markDeleted(cache, id);
    cache.records = records;
    cache.cursor = watermark;
  });
}

async function pull(client, store) {
  let { cursor } = await store.read();
  if (!cursor) {
    await inventory(client, store);
    ({ cursor } = await store.read());
  }
  for (;;) {
    let page;
    try { page = await client.changes(cursor); }
    catch (error) {
      if (error.status !== 410 || error.code !== 'cursor_expired') throw error;
      await inventory(client, store);
      ({ cursor } = await store.read());
      continue;
    }
    if (!page.changes.length) return;
    const changes = new Map();
    for (const { records } of page.changes) {
      for (const change of records) changes.set(change.id, change);
    }
    const results = new Map();
    for (const change of changes.values()) {
      results.set(change.id, { kind: change.kind, record: change.deleted ? null : await readRecord(client, change.id) });
    }
    await store.update(cache => {
      for (const [id, { kind, record }] of results) {
        if (record && !cache.deleted[id]) cache.records[id] = record;
        else markDeleted(cache, id, kind);
      }
      cache.cursor = page.cursor;
    });
    if (!page.hasMore) return;
    cursor = page.cursor;
  }
}

export async function queueCloud(store, chatId, operations, draft) {
  return store.update(cache => {
    if (cache.deleted[chatId]) throw new Error('This chat was deleted elsewhere.');
    cache.pending.push(...operations.map(body => ({ key: crypto.randomUUID(), chatId, body })));
    if (draft) cache.chats[chatId] = draft;
  });
}

export function syncCloud(client, store) {
  return store.lock(async () => {
    await pull(client, store);
    for (;;) {
      const { pending } = await store.read();
      const blocked = new Set();
      const op = pending.find(item => {
        if (item.problem) blocked.add(item.chatId);
        return !item.problem && !blocked.has(item.chatId);
      });
      if (!op) return;
      try { await client.mutate(op); }
      catch (error) {
        if (retryable(error) || error.status === 401 || error.status === 403) throw error;
        await store.update(cache => {
          const item = cache.pending.find(item => item.key === op.key);
          if (item) item.problem = deletedError(error) ? 'deleted' : 'review';
        });
        await pull(client, store);
        continue;
      }
      await pull(client, store);
      await store.update(cache => {
        cache.pending = cache.pending.filter(item => item.key !== op.key);
        if (!cache.pending.some(item => item.chatId === op.chatId)) delete cache.chats[op.chatId];
      });
    }
  });
}

export function cloudStatus(cache, id) {
  const pending = cache.pending.filter(op => op.chatId === id);
  if (cache.deleted[id] || pending.some(op => op.problem === 'deleted')) return 'Deleted elsewhere';
  if (pending.some(op => op.problem)) return 'Needs review';
  return pending.length ? 'Sync pending' : 'Saved';
}
