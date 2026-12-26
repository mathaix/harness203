const retryable = error => !error.status || error.status >= 500 || error.status === 429;
const deletedError = error => error.status === 410 && error.code === 'id_deleted';
const objectId = body => body.tableId ?? body.conversationId ?? body.id;
const draftsFor = (cache, id) => cache.definitions?.[id] ? cache.definitions :
  cache.memories?.[id] ? cache.memories : cache.documents?.[id] ? cache.documents :
  cache.tables?.[id] ? cache.tables : cache.chats;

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
  // A confirmed tombstone also acknowledges a delete whose reply was lost.
  const drafts = draftsFor(cache, id);
  if (drafts !== cache.chats && drafts[id] && cache.pending.some(op => op.chatId === id && op.body.kind === `${drafts[id].kind}.delete`)) {
    cache.pending = cache.pending.filter(op => op.chatId !== id);
    delete drafts[id];
  }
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
    const library = ['table', 'document', 'memory', 'definition'].includes(draft?.kind);
    const deleted = cache.deleted[chatId];
    if (deleted && !['document.update', 'memory.update', 'definition.update'].includes(operations[0]?.kind)) {
      throw new Error(`This ${library ? draft.kind : 'chat'} was deleted elsewhere.`);
    }
    if (cache.pending.some(item => item.chatId === chatId && (library || item.problem === 'deleted' || item.body.kind === 'conversation.delete'))) {
      throw new Error('Resolve the pending change in History first.');
    }
    cache.pending.push(...operations.map(body => ({ key: crypto.randomUUID(), chatId, body, queuedAt: Date.now(),
      ...(deleted && { problem: 'deleted' }) })));
    if (draft?.kind === 'definition') (cache.definitions ??= {})[chatId] = draft;
    else if (draft?.kind === 'memory') (cache.memories ??= {})[chatId] = draft;
    else if (draft?.kind === 'document') (cache.documents ??= {})[chatId] = draft;
    else if (draft?.kind === 'table') (cache.tables ??= {})[chatId] = draft;
    else if (draft) cache.chats[chatId] = draft;
  });
}

// Bind decisions to the exact queue and confirmed revision shown in the dialog.
export function resolveCloud(store, id, pending, revision, choice, copy) {
  return store.lock(() => store.update(cache => {
    const latest = cache.pending.filter(item => item.chatId === id);
    const conflict = latest.find(item => item.problem);
    if (!conflict || latest.length !== pending.length || latest.some((op, i) => op.key !== pending[i].key || op.problem !== pending[i].problem) ||
        cache.records[id]?.revision !== revision) throw new Error('This item changed. Review it again.');
    const drafts = draftsFor(cache, id);
    if (drafts !== cache.chats && choice === 'discard') {
      cache.pending = cache.pending.filter(item => item.chatId !== id);
      delete drafts[id];
      return;
    }
    if (choice === 'copy' && copy) {
      cache.pending = cache.pending.filter(item => item.chatId !== id);
      delete drafts[id];
      drafts[copy.draft.id] = copy.draft;
      cache.pending.push(...copy.operations.map(body => ({
        key: crypto.randomUUID(), chatId: copy.draft.id, body, queuedAt: Date.now(),
      })));
      return;
    }
    if (!revision || !['conversation.rename', 'conversation.delete', 'document.update', 'document.delete',
      'memory.update', 'memory.delete', 'definition.update', 'definition.delete'].includes(conflict.body.kind)) {
      throw new Error('Save the pending work as a copy instead.');
    }
    if (choice === 'remote') {
      cache.pending = cache.pending.filter(item => item.key !== conflict.key);
      if (latest.length === 1) delete cache.chats[id];
    } else if (choice === 'local') {
      conflict.body.expectedRevision = revision;
      conflict.key = crypto.randomUUID();
      delete conflict.problem;
    }
  }));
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
          if (item) item.problem = deletedError(error) ? 'deleted' : error.code === 'account_limit' ? 'capacity' : 'review';
        });
        await pull(client, store);
        continue;
      }
      await pull(client, store);
      await store.update(cache => {
        cache.pending = cache.pending.filter(item => item.key !== op.key);
        if (!cache.pending.some(item => item.chatId === op.chatId)) {
          delete cache.chats[op.chatId];
          delete cache.tables?.[op.chatId];
          delete cache.documents?.[op.chatId];
          delete cache.memories?.[op.chatId];
          delete cache.definitions?.[op.chatId];
        }
      });
    }
  });
}

export function retryCapacity(store) {
  return store.update(cache => {
    for (const op of cache.pending) if (op.problem === 'capacity') delete op.problem;
  });
}

export function cloudStatus(cache, id) {
  const pending = cache.pending.filter(op => op.chatId === id);
  if (cache.deleted[id] || pending.some(op => op.problem === 'deleted')) return 'Deleted elsewhere';
  if (pending.some(op => op.problem === 'capacity')) return 'Account full · Saved on this device only';
  if (pending.some(op => op.problem)) return 'Needs review';
  return pending.length ? 'Sync pending' : 'Saved';
}
