import { download, h, plural } from '../dom.js';
import { delimited } from '../tables.js';
import { cloudText, planTable, savedTable, snapshotTable } from './conversations.js';
import { cloudStatus, resolveCloud } from './sync.js';

export function portableTable({ title, columns, rows }) {
  return { title, columns, rows: rows.map(({ cells, url }) => ({ cells, source: url || undefined })) };
}

// Encode one page of the selected revision at a time, including offline drafts.
export function tableFile({ title, columns, rows }, format, sensitive) {
  const clean = value => typeof value === 'string' ? cloudText(value, sensitive) : value;
  const csv = format === 'csv';
  const header = columns.map(clean);
  const parts = [csv ? '\ufeff' + delimited({ columns: header, rows: [] }, ',') :
    `{"title":${JSON.stringify(clean(title))},"columns":${JSON.stringify(header)},"rows":[`];
  for (let i = 0; i < rows.length; i += 50) {
    const page = rows.slice(i, i + 50);
    if (csv) {
      const [first, ...rest] = page.map(row => row.cells.map(clean));
      parts.push(new Blob(['\r\n', delimited({ columns: first, rows: rest }, ',')]));
    } else {
      const values = page.map(({ cells, url }) => JSON.stringify({ cells: cells.map(clean), source: clean(url) || undefined }));
      parts.push(new Blob([i ? ',' : '', values.join(',')]));
    }
  }
  if (!csv) parts.push(']}');
  return new Blob(parts, { type: csv ? 'text/csv;charset=utf-8' : 'application/json' });
}

const paths = table => [...new Set(table.rows.map(row => row.url).filter(Boolean))];
const visible = table => ({ columns: table.columns, rows: table.rows.map(row => row.cells) });
const published = cache => Object.values(cache.records).filter(r => r.kind === 'table' && r.separatelySaved);

export function tableLibrary({ button, label, confirm, destination, queue, refresh, sync, viewRows, secrets, active, dialog }) {
  async function preview(current, data, rowSources) {
    const table = snapshotTable(data, null, row => rowSources?.get(row), secrets());
    const cache = await current.store.read();
    if (!active(current) || dialog.open) return;
    const matches = published(cache).filter(r => !cache.tables?.[r.id] &&
      JSON.stringify(r.columns) === JSON.stringify(table.columns));
    const title = h('input', { value: table.columns.join(', ').slice(0, 80), maxlength: 300 });
    const target = h('select', { onchange: () => { title.disabled = !!target.value; } },
      h('option', { value: '', text: 'New table' }),
      matches.map(r => h('option', { value: r.id, text: `Append to ${r.title} (${plural(r.rows.length, 'row')})` })));
    const links = paths(table);
    const sources = h('input', { type: 'checkbox', checked: !!links.length });
    confirm('Save table', [
      h('p', { text: destination() }),
      h('p', { text: `${plural(table.rows.length, 'row')} · ${plural(table.columns.length, 'column')}. Only these rows will be saved. The chat and future changes stay separate.` }),
      matches.length > 0 && label('Save to', target), label('Title', title),
      links.length > 0 && label(`Include sources (${links.length})`, sources),
      links.length > 0 && h('details', {}, h('summary', { text: 'Review sources' }), links.map(text => h('p', { text }))),
      h('details', {}, h('summary', { text: 'Review rows' }), h('p', { text: [table.columns, ...table.rows.map(r => r.cells)]
        .map(row => row.join(' · ')).join('\n') })),
    ].filter(Boolean), 'Confirm save', async () => {
      const existing = matches.find(r => r.id === target.value);
      const { draft, operations } = planTable({ title: title.value, table, includeSources: sources.checked,
        secrets: secrets(), target: existing && savedTable(existing) });
      await queue(current, draft.id, operations, draft);
    });
  }

  function edit(current, table, deleting) {
    const title = h('input', { value: table.title, maxlength: 300 });
    confirm(deleting ? 'Delete saved table?' : 'Rename saved table', [
      h('p', { text: destination() }), deleting
        ? h('p', { text: `Delete ${table.title} and its ${plural(table.rows.length, 'row')}? Copies in chats and downloads will remain.` })
        : label('Title', title),
    ], deleting ? 'Delete table' : 'Rename table', async () => {
      const name = cloudText(title.value, secrets()).trim().slice(0, 300);
      if (!deleting && !name) throw new Error('Enter a title.');
      await queue(current, table.id, [{ kind: deleting ? 'table.delete' : 'table.save', id: table.id,
        expectedRevision: table.revision, ...(!deleting && { title: name }) }], { ...table, title: deleting ? table.title : name });
    });
  }

  function review(current, table, remote, pending) {
    const resolve = async choice => {
      if (!active(current)) return;
      let copy;
      if (choice === 'copy') {
        const links = new Map(table.rows.map(row => [row.cells, row.url]));
        copy = planTable({ table: snapshotTable(visible(table), null, row => links.get(row), secrets()),
          title: table.title.slice(0, 292) + ' (copy)', includeSources: true, secrets: secrets() });
      }
      await resolveCloud(current.store, table.id, pending, remote?.revision, choice, copy);
      if (active(current)) { sync(); await refresh(); }
    };
    confirm('Review table changes', [
      h('p', { text: `This device: ${table.title} · ${plural(table.rows.length, 'row')}` }),
      h('p', { text: remote ? `Saved: ${remote.title} · ${plural(remote.rows.length, 'row')}` : 'No saved version available.' }),
      h('p', { text: 'Discard removes only unsynced changes. Saving a copy keeps all rows on this device in a new table.' }),
    ], 'Save as copy', () => resolve('copy'), [['Discard pending changes', () => resolve('discard')]]);
  }

  function entries(current, cache, q, expanded) {
    const tables = new Map(published(cache).map(r => [r.id, r]));
    for (const draft of Object.values(cache.tables ?? {})) tables.set(draft.id, draft);
    if (!tables.size) return [];
    const rows = [h('h3', { class: 'library-heading', text: 'Saved tables' })];
    for (const record of tables.values()) {
      const { id, title, columns } = record;
      if (q && ![title, ...columns].some(s => s.toLowerCase().includes(q))) continue;
      const table = cache.tables?.[id] ?? savedTable(record);
      const links = paths(table);
      const pending = cache.pending.filter(op => op.chatId === id);
      const deleting = pending.some(op => op.body.kind === 'table.delete');
      const conflict = pending.some(op => op.problem);
      const status = cloudStatus(cache, id);
      const file = format => {
        const blob = tableFile(table, format, secrets());
        download('saved-table.' + format, blob, blob.type);
      };
      rows.push(h('div', { class: 'entry cloud-chat cloud-table', 'data-id': id },
        h('div', { class: 'cloud-heading' }, button(title, () => viewRows(visible(table), title, links))),
        h('div', { class: 'cloud-summary', text: [plural(table.rows.length, 'row'), ...columns].join(' · ') }),
        h('div', { class: 'hint', text: deleting && !conflict ? 'Deleting · Sync pending' : status }),
        conflict && button('Review changes', () => review(current, table, cache.records[id], pending)),
        h('details', { open: expanded.has(id) }, h('summary', { text: 'More', 'aria-label': 'More actions for ' + title }),
          !pending.length && button('Rename', () => edit(current, table, false)),
          button('Export CSV', () => file('csv')), button('Export JSON', () => file('json')),
          !pending.length && button('Delete', () => edit(current, table, true)))));
    }
    return rows.length > 1 ? rows : [];
  }

  return { preview, entries };
}
