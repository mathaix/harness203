const UNSPECIFIED = 'https://local-table.invalid/';
const uuid = () => crypto.randomUUID();

// Whether what the open chat makes may go to the signed-in account. Not from a chat kept on this device, or one
// begun signed out or under another account. A panel where no chat has begun yet is the signed-in account's.
export const chatOwned = ({ prior, keptLocal, started, startedFor }, accountId) =>
  !!prior || (!keptLocal && (!started || startedFor === accountId));

export function citationUrl(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    url.username = url.password = url.search = url.hash = '';
    return url.href;
  } catch { return ''; }
}

export function cloudText(value, secrets = []) {
  let text = typeof value === 'string' ? value : '';
  for (const secret of secrets) if (typeof secret === 'string' && secret.trim()) text = text.replaceAll(secret, '[redacted]');
  return text
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\b(authorization(?:\\*["'])?\s*[:=]\s*(?:\\*["'])?[A-Za-z]{2,12})\s+[\w.~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|xox[baprs]-[\w-]{10,}|AIza[\w-]{20,}|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,})\b/g, '[redacted]')
    // The name may be the end of a longer one (client_secret, accessToken) and, in JSON, sits in quotes that may be escaped.
    // A quoted value is taken whole, spaces included.
    .replace(/(?<![A-Za-z0-9])([A-Za-z0-9_-]{0,64}?(?:cookie|api[_-]?key|token|passw(?:or)?d|secret))(\\*["'])?\s*[:=]\s*(\\*["'])(?:(?!\3)[^\n]){6,}?\3/gi, '$1=[redacted]')
    .replace(/(?<![A-Za-z0-9])([A-Za-z0-9_-]{0,64}?(?:authorization|cookie|api[_-]?key|token|passw(?:or)?d|secret))(?:\\*["'])?\s*[:=]\s*(?:\\*["'])?[^\s"'\\,;]{6,}(?:\\*["'])?/gi, '$1=[redacted]')
    .replace(/https?:\/\/[^\s<>"')\]]+/gi, url => citationUrl(url) || '[link removed]');
}

export function visibleTurn(question, replies, secrets) {
  const user = cloudText(question, secrets).trim();
  if (!user) return null;
  const answer = cloudText(replies.join('\n\n'), secrets).trim();
  return {
    id: uuid(), status: answer ? 'complete' : 'interrupted',
    messages: [{ role: 'user', text: user }, ...(answer ? [{ role: 'assistant', text: answer }] : [])],
  };
}

export function documentPlan({ title, body, format, labels, source }, previous, secrets) {
  const clean = value => cloudText(value, secrets);
  const data = { title: clean(title).trim(), body: clean(body), format,
    source: source ? citationUrl(clean(source)) : null,
    labels: [...new Set(labels.map(value => clean(value).trim()).filter(Boolean))] };
  if (!data.title || data.title.length > 300) throw new Error('Use a title of up to 300 characters.');
  if (!data.body.trim() || data.body.includes('\0') || data.body.length > 65536) throw new Error('Use 1–65,536 characters of text.');
  if (data.labels.length > 10 || data.labels.some(label => label.length > 40)) throw new Error('Use up to 10 labels of 40 characters each.');
  if (source && (!data.source || data.source.length > 2048)) throw new Error('Use a shorter HTTP or HTTPS source or remove it.');
  if (!['text', 'markdown'].includes(format)) throw new Error('Choose plain text or Markdown.');
  const id = previous?.id ?? uuid();
  const operation = previous ? { kind: 'document.update', expectedRevision: previous.revision } : { kind: 'document.create' };
  return { draft: { kind: 'document', id, ...data }, operations: [{ ...operation, id, ...data }] };
}

export function snapshotTable(table, prior, sourceFor, secrets) {
  const columns = table.columns.map(column => cloudText(column, secrets).trim().slice(0, 100) || 'Column');
  if (!columns.length || columns.length > 30 || table.rows.length > 10000) throw new Error('This table exceeds the local service limits.');
  if (prior && JSON.stringify(columns) !== JSON.stringify(prior.columns)) throw new Error('Columns changed. Save this chat as a new copy.');
  const rows = table.rows.map((row, i) => {
    const cells = columns.map((_, j) => row[j] === null || typeof row[j] === 'boolean' || Number.isFinite(row[j]) ? row[j] : cloudText(row[j], secrets));
    const existing = prior?.rows[i];
    if (existing && JSON.stringify(existing.cells) !== JSON.stringify(cells)) throw new Error('A saved row changed. Save this chat as a new copy.');
    return existing ?? { id: uuid(), cells, url: citationUrl(cloudText(sourceFor(row), secrets)) };
  });
  if (prior && rows.length < prior.rows.length) throw new Error('Saved rows were removed. Save this chat as a new copy.');
  return { id: prior?.id ?? uuid(), columns, schemaVersion: prior?.schemaVersion ?? 1, rows };
}

function tablePlanner(operations, includeSources, prior) {
  const sources = { ...prior?.sources };
  const linkedSources = new Set();
  function sourceId(url) {
    url = includeSources && url ? url : UNSPECIFIED;
    if (!Object.hasOwn(sources, url)) {
      if (url.length > 2048) throw new Error('Source link too long. Try saving without sources.');
      sources[url] = uuid();
      operations.push({ kind: 'source.create', id: sources[url], url,
        title: url === UNSPECIFIED ? 'Source not shared' : new URL(url).hostname });
    }
    if (url !== UNSPECIFIED) linkedSources.add(sources[url]);
    return sources[url];
  }
  function write(table, title, previous, start = previous?.rows.length ?? 0) {
    if (!previous) operations.push({ kind: 'table.create', id: table.id, title, columns: table.columns, separatelySaved: false });
    let revision = previous?.revision ?? 1;
    const remaining = table.rows.slice(start);
    for (let i = 0; i < remaining.length;) {
      const url = remaining[i].url;
      const source = sourceId(url);
      const rows = [];
      let size = 256;
      while (i < remaining.length && remaining[i].url === url && rows.length < 500) {
        const { id, cells } = remaining[i];
        const row = { id, cells };
        const bytes = new TextEncoder().encode(JSON.stringify(row)).length + 1;
        if (size + bytes > 1024 * 1024) {
          if (!rows.length) throw new Error('A table row is too large to save.');
          break;
        }
        rows.push(row);
        size += bytes;
        i++;
      }
      operations.push({ kind: 'rows.append', tableId: table.id, schemaVersion: table.schemaVersion, sourceId: source, rows });
      revision++;
    }
    return { ...table, revision, rows: table.rows.map(({ id, cells, url }) => ({ id, cells, url: includeSources ? url : '' })) };
  }
  return { write, sources, linkedSources, sourceId };
}

export function planTable({ title, table, includeSources, secrets, target }) {
  const operations = [];
  const { write } = tablePlanner(operations, includeSources);
  if (target) {
    if (JSON.stringify(table.columns) !== JSON.stringify(target.columns)) throw new Error('Columns do not match.');
    if (!table.rows.length || target.rows.length + table.rows.length > 10000) throw new Error('Choose 1–10,000 total rows.');
    const added = write({ ...table, id: target.id, schemaVersion: target.schemaVersion }, target.title, target, 0);
    return { operations, draft: { ...target, rows: [...target.rows, ...added.rows] } };
  }
  const name = cloudText(title, secrets).trim().slice(0, 300);
  if (!name) throw new Error('Enter a title.');
  const snapshot = write(table, name);
  operations.push({ kind: 'table.save', id: table.id, title: name, expectedRevision: snapshot.revision });
  return { operations, draft: { ...snapshot, kind: 'table', title: name } };
}

export function savedTable(record) {
  const urls = new Map(record.sources.map(source => [source.id, source.url]));
  const rows = record.rows.map(({ id, cells, sourceId }) => {
    const url = citationUrl(urls.get(sourceId));
    return { id, cells, url: url === UNSPECIFIED ? '' : url };
  });
  return { kind: 'table', id: record.id, title: record.title, columns: record.columns,
    revision: record.revision, schemaVersion: record.schemaVersion, rows };
}

export function planSave({ title, turns, tables, prior, includeSources, includeTables, secrets, citations = [] }) {
  const id = prior?.id ?? uuid();
  title = cloudText(title, secrets).trim().slice(0, 300);
  if (!title || !turns.length) throw new Error('Enter a title and complete a question first.');
  const operations = prior ? [] : [{ kind: 'conversation.create', id, title, includeTables: !!includeTables, includeSources: !!includeSources }];
  const { write, sources, linkedSources, sourceId } = tablePlanner(operations, includeSources, prior);
  const artifacts = { ...prior?.tables };
  const refs = [];
  if (includeSources) for (const citation of citations) {
    const url = citationUrl(cloudText(citation, secrets));
    if (url && url !== UNSPECIFIED) sourceId(url);
  }
  if (includeTables) for (const [alias, table] of tables) {
    artifacts[alias] = write(table, 'Table ' + alias, artifacts[alias]);
    refs.push({ id: table.id, revision: artifacts[alias].revision });
  }
  if (refs.length > 100 || linkedSources.size > 100) throw new Error('Too many tables or sources for one saved turn.');
  const sent = new Set(prior?.turns.map(turn => turn.id));
  let parentTurnId = prior?.turns.at(-1)?.id ?? null;
  const added = turns.filter(turn => !sent.has(turn.id));
  for (const [index, turn] of added.entries()) {
    if (turn.messages.some(message => message.text.length > 65536)) {
      throw new Error('Message exceeds 65,536 characters. Export this chat to keep the full text.');
    }
    const last = index === added.length - 1;
    operations.push({ kind: 'turn.append', id: turn.id, conversationId: id, parentTurnId,
      status: turn.status, messages: turn.messages.map(({ role, text }) => ({ role, text: cloudText(text, secrets) })),
      artifactRefs: last ? refs : [], sourceIds: last ? [...linkedSources] : [] });
    parentTurnId = turn.id;
  }
  if (!added.length) throw new Error('There are no new turns to save.');
  return { operations, draft: { id, title, turns: [...turns], tables: artifacts, sources, includeTables, includeSources, updatedAt: Date.now() } };
}

export function confirmedChat(cache, id) {
  const chat = cache.records[id];
  if (chat?.kind !== 'conversation') return null;
  const tables = {}, sources = {};
  for (const turn of chat.turns) for (const sourceId of turn.sourceIds ?? []) {
    const url = citationUrl(cache.records[sourceId]?.url);
    if (url && url !== UNSPECIFIED) sources[url] = sourceId;
  }
  const ids = new Set(chat.turns.flatMap(turn => turn.artifacts.filter(ref => !ref.deleted).map(ref => ref.id)));
  for (const id of ids) {
    const record = cache.records[id];
    if (!record) continue;
    const alias = 't' + (Object.keys(tables).length + 1);
    tables[alias] = { ...record, rows: record.rows.map(row => {
      const url = cache.records[row.sourceId]?.url;
      if (url && url !== UNSPECIFIED) sources[url] = row.sourceId;
      return { id: row.id, cells: row.cells, url: url === UNSPECIFIED ? '' : citationUrl(url) };
    }) };
    for (const source of record.sources) if (source.url !== UNSPECIFIED) sources[source.url] = source.id;
  }
  return { id, title: chat.title, updatedAt: chat.updatedAt, turns: chat.turns, tables, sources,
    includeTables: chat.includeTables ?? Object.keys(tables).length > 0,
    includeSources: chat.includeSources ?? Object.keys(sources).some(url => url !== UNSPECIFIED) };
}

export function copyChat(chat, title, secrets) {
  const tables = Object.entries(chat.tables).map(([alias, table]) => {
    const rows = table.rows.map(row => row.cells);
    const sources = new Map(table.rows.map(row => [row.cells, row.url]));
    return [alias, snapshotTable({ columns: table.columns, rows }, null, row => sources.get(row), secrets)];
  });
  return planSave({ title, turns: chat.turns.map(turn => ({ ...turn, id: uuid() })), tables,
    includeTables: chat.includeTables, includeSources: chat.includeSources, citations: Object.keys(chat.sources), secrets });
}

export function clearResumeState(state) {
  state.runApproved = false;
  state.runOrigins.clear();
  state.skillServers.clear();
  state.loadedSkills.clear();
  state.pickedSkills.clear();
  state.cards.clear();
  state.bubble = null;
  state.lastTrace = '';
}
