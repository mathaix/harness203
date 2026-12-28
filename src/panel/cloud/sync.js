const retryable = error => !error.status || error.status >= 500 || error.status === 429;
const deletedError = error => error.status === 410 && error.code === 'id_deleted';
const objectId = body => body.tableId ?? body.conversationId ?? body.id;
const draftsFor = (cache, id) => cache.definitions?.[id] ? cache.definitions :
  cache.memories?.[id] ? cache.memories : cache.documents?.[id] ? cache.documents :
  cache.tables?.[id] ? cache.tables : cache.chats;

// The same run asks for its id on every round, so answers are kept for the life of the panel.
const recordIds = new Map();
export async function localRecordId(kind, localId, at) {
  const key = JSON.stringify([kind, localId, at]);
  if (!recordIds.has(key)) {
    if (recordIds.size > 5000) recordIds.clear();
    recordIds.set(key, await hashedId(kind, localId, at));
  }
  return recordIds.get(key);
}
async function hashedId(kind, localId, at) {
  const data = new TextEncoder().encode(JSON.stringify(['harness203-activity', kind, localId, at]));
  const hash = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(hash, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
}

// `grant` records what a Google account had agreed to when a run was queued: the sign-in and the agreement's version.
// A record this browser's cache already accounts for: saved, deleted, set aside or waiting to be sent.
export const knownCreate = (cache, id) => !!(cache.records[id] || cache.deleted[id] || cache.skippedCreates?.[id] ||
  cache.pending.some(op => op.chatId === id));

export async function queueLocalCreates(store, bodies, owner, grant) {
  const known = knownCreate;
  const snapshot = await store.read();
  if (!bodies.some(body => !known(snapshot, body.id))) return;
  await store.update(cache => {
    for (const body of bodies) {
      const { id } = body;
      if (known(cache, id)) continue;
      cache.pending.push({ key: crypto.randomUUID(), chatId: id, body, queuedAt: Date.now(), automatic: true, ...(owner && { owner }),
        ...(owner && grant && /^(history|trace)\.create$/.test(body.kind) && { grant: { device: grant.device, version: grant.version } }) });
      if (body.kind === 'memory.create') (cache.memories ??= {})[id] = { ...body, kind: 'memory' };
    }
  });
}

function skipAutomatic(cache, op) {
  (cache.skippedCreates ??= {})[op.chatId] = true;
}

function acknowledge(cache, op) {
  cache.pending = cache.pending.filter(item => item.key !== op.key);
  if (!cache.pending.some(item => item.chatId === op.chatId)) {
    delete cache.chats[op.chatId];
    delete cache.tables?.[op.chatId];
    delete cache.documents?.[op.chatId];
    delete cache.memories?.[op.chatId];
    delete cache.definitions?.[op.chatId];
  }
}

export function discardCreate(store, pending) {
  return store.lock(() => store.update(cache => {
    const op = cache.pending.find(op => op.key === pending.key && op.problem === pending.problem);
    if (!op) throw new Error('This item changed. Review it again.');
    if (op.automatic) skipAutomatic(cache, op);
    acknowledge(cache, op);
  }));
}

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
  if (kind === 'history' || kind === 'trace') {
    cache.pending = cache.pending.filter(op => op.chatId !== id || op.body.kind !== `${kind}.delete`);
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
      if (conflict.automatic) skipAutomatic(cache, conflict);
      cache.pending = cache.pending.filter(item => item.chatId !== id);
      delete drafts[id];
      return;
    }
    if (choice === 'copy' && copy) {
      if (conflict.automatic) skipAutomatic(cache, conflict);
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

// A queued run from a Google account is sent only while the agreement it was queued under still stands:
// the same sign-in, the same version of the agreement, and full details only while those are still agreed.
// Anything else is dropped before it is sent. The original stays in this browser.
const agreed = (op, grant) => !!grant && /^(history|trace)\.create$/.test(op.body.kind) && op.grant?.device === grant.device &&
  op.grant.version === grant.version && (op.body.detail === undefined || grant.detail === true);

export function syncCloud(client, store, owner, grant) {
  return store.lock(async () => {
    await pull(client, store);
    let expired = false;
    for (;;) {
      const { pending, records, deleted } = await store.read();
      // Older builds queued unowned notes, history and traces. Retire those
      // uploads before replay. The originals remain in local profile storage.
      const settled = pending.filter(op => op.automatic && (records[op.chatId] || deleted[op.chatId] ||
        op.owner !== owner || (owner && op.body.kind !== 'memory.create' && !agreed(op, grant))));
      if (settled.length) {
        await store.update(cache => {
          for (const op of settled) acknowledge(cache, op);
        });
        continue;
      }
      const blocked = new Set();
      const op = pending.find(item => {
        if (item.problem || (expired && !item.body.kind.endsWith('.delete'))) blocked.add(item.chatId);
        return !item.problem && !blocked.has(item.chatId);
      });
      if (!op) return { expired };
      try { await client.mutate(op); }
      catch (error) {
        if (error.code === 'subscription_ended' && !op.body.kind.endsWith('.delete')) {
          expired = true;
          continue;
        }
        // The account withdrew its agreement between queueing and sending. Drop the upload; nothing else changes.
        if (['activity_consent_required', 'trace_detail_off'].includes(error.code)) {
          await store.update(cache => { const item = cache.pending.find(item => item.key === op.key); if (item) acknowledge(cache, item); });
          continue;
        }
        if (retryable(error) || error.status === 401 || error.status === 403) throw error;
        await store.update(cache => {
          const item = cache.pending.find(item => item.key === op.key);
          if (!item) return;
          if (item.automatic && deletedError(error)) {
            markDeleted(cache, op.chatId, op.body.kind.split('.')[0]);
            acknowledge(cache, op);
          } else item.problem = deletedError(error) ? 'deleted' : error.code === 'account_limit' ? 'capacity' : 'review';
        });
        await pull(client, store);
        continue;
      }
      await pull(client, store);
      await store.update(cache => acknowledge(cache, op));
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
