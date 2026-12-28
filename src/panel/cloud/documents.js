import { h, download } from '../dom.js';
import { cloudText, documentPlan } from './conversations.js';
import { cloudStatus, resolveCloud } from './sync.js';

export function portableDocument({ title, body, format, labels, source }) {
  return { title, body, format, labels, source };
}

export function documents({ button, label, dialog, confirm, secrets, destination, queue, active, refresh, sync, exportData }) {
  function editor(current, doc) {
    const title = h('input', { maxlength: 300, value: doc?.title ?? '' });
    const format = h('select', {}, h('option', { value: 'text', text: 'Plain text' }),
      h('option', { value: 'markdown', text: 'Markdown' }));
    format.value = doc?.format ?? 'text';
    const body = h('textarea', { rows: 8, 'aria-label': 'Document text', placeholder: 'Paste selected text or write a research note' });
    body.value = doc?.body ?? '';
    const labels = h('input', { value: doc?.labels.join(', ') ?? '', placeholder: 'Separate with commas' });
    const source = h('input', { value: doc?.source ?? '', placeholder: 'Optional link', autocomplete: 'off' });
    const titleText = doc ? 'Edit document' : 'New document';
    confirm(titleText, [h('p', { class: 'hint', text: destination() }), label('Title', title), label('Format', format),
      body, label('Labels', labels), label('Source', source),
      h('p', { class: 'hint', text: 'Use synthetic data only. The service can read this text. Check the source path for private information.' })],
    'Save document', async () => {
      const input = { title: title.value, body: body.value, format: format.value,
        labels: labels.value.split(',').map(s => s.trim()).filter(Boolean), source: source.value.trim() || null };
      const { draft, operations } = documentPlan(input, doc, secrets());
      if (draft.source !== input.source || draft.body !== input.body || draft.title !== input.title ||
          JSON.stringify(draft.labels) !== JSON.stringify(input.labels)) {
        source.value = draft.source ?? '';
        title.value = draft.title;
        body.value = draft.body;
        labels.value = draft.labels.join(', ');
        throw new Error('Private details or formatting were removed. Review the changes before saving.');
      }
      await queue(current, draft.id, operations, draft);
    });
  }

  function append(current, doc) {
    const body = h('textarea', { rows: 6, 'aria-label': 'Document text' });
    const source = h('input', { placeholder: 'Optional link', autocomplete: 'off' });
    confirm('Append to ' + doc.title, [h('p', { class: 'hint', text: destination() }),
      h('p', { text: 'Add a paragraph and optional source at the end. Existing text stays unchanged.' }),
      body, label('Source', source)], 'Append text', async () => {
      const sensitive = secrets();
      const addition = documentPlan({ ...doc, body: body.value, source: source.value.trim() || null }, doc, sensitive).draft;
      if (addition.body !== body.value || (addition.source ?? '') !== source.value.trim()) {
        source.value = addition.source ?? '';
        body.value = addition.body;
        throw new Error('Review the cleaned text and source before appending.');
      }
      const suffix = addition.source ? `\nSource: ${addition.source}` : '';
      const updated = { ...doc, body: `${doc.body}\n\n${addition.body}${suffix}` };
      const { draft, operations } = documentPlan(updated, doc, sensitive);
      if (JSON.stringify(portableDocument(draft)) !== JSON.stringify(portableDocument(updated))) {
        throw new Error('The original needs redaction. Use Edit to review it first.');
      }
      await queue(current, doc.id, operations, draft);
    });
  }

  function read(doc) {
    dialog.setAttribute('aria-label', doc.title);
    const revision = doc.revision ? `Version ${doc.revision} · ${new Date(doc.updatedAt).toLocaleString()}` : 'Pending changes';
    dialog.replaceChildren(h('h3', { text: doc.title }), h('p', { class: 'hint', text: [revision, ...doc.labels].join(' · ') }),
      h('p', { text: doc.body }), h('p', { class: 'hint', text: doc.source ?? '' }),
      h('div', { class: 'historybar' }, button('Close', () => dialog.close())));
    dialog.showModal();
  }

  function review(current, doc, remote, pending) {
    const deleting = pending[0].body.kind === 'document.delete';
    const resolve = async choice => {
      if (!active(current)) return;
      const copy = choice === 'copy' ? documentPlan({ ...doc, title: doc.title.slice(0, 292) + ' (copy)' }, null, secrets()) : null;
      await resolveCloud(current.store, doc.id, pending, remote?.revision, choice, copy);
      if (active(current)) { sync(); await refresh(); }
    };
    const fields = [h('p', { text: remote ? `Saved by ${remote.deviceId} · ${new Date(remote.updatedAt).toLocaleString()}` :
      'There is no saved version. Keep this document under a new name or discard the pending change.' })];
    if (deleting) fields.push(h('p', { text: 'This device requested deletion.' }));
    if (remote) for (const [key, value] of Object.entries(portableDocument(doc))) {
      if (JSON.stringify(value) === JSON.stringify(remote[key])) continue;
      fields.push(h('strong', { text: key === 'body' ? 'Text' : key[0].toUpperCase() + key.slice(1) }),
        h('p', { text: `This device: ${value ?? 'None'}\nSaved: ${remote[key] ?? 'None'}` }));
    }
    const choices = [['Discard pending changes', () => resolve('discard')]];
    if (remote && ['document.update', 'document.delete'].includes(pending[0].body.kind)) {
      choices.push([deleting ? 'Delete latest version' : 'Use my version', () => resolve('local')]);
    }
    confirm('Review document changes', fields, 'Save as copy', () => resolve('copy'), choices);
  }

  function entries(current, cache, q, expanded) {
    const all = new Map(Object.values(cache.records).filter(r => r.kind === 'document').map(r => [r.id, r]));
    for (const draft of Object.values(cache.documents ?? {})) all.set(draft.id, draft);
    const items = [];
    for (const doc of all.values()) {
      const { id, title, labels, body, format } = doc;
      if (q && ![title, ...labels, body, doc.source ?? ''].some(text => text.toLowerCase().includes(q))) continue;
      const pending = cache.pending.filter(op => op.chatId === id);
      const remove = () => confirm('Delete saved document?', [h('p', { text: title })], 'Delete document', () =>
        queue(current, id, [{ kind: 'document.delete', id, expectedRevision: doc.revision }], doc));
      const file = () => download(format === 'markdown' ? 'document.md' : 'document.txt',
        cloudText(body, secrets()), 'text/plain;charset=utf-8');
      items.push(h('div', { class: 'entry cloud-chat cloud-document', 'data-id': id },
        h('div', { class: 'cloud-heading' }, button(title, () => read(doc))),
        h('div', { class: 'cloud-summary', text: [format === 'markdown' ? 'Markdown' : 'Plain text', ...labels].join(' · ') }),
        h('div', { class: 'hint', text: pending[0]?.body.kind === 'document.delete' && !pending[0].problem ?
          'Deleting · Sync pending' : cloudStatus(cache, id) }),
        pending.some(op => op.problem) && button('Review changes', () => review(current, doc, cache.records[id], pending)),
        h('details', { open: expanded.has(id) }, h('summary', { text: 'More', 'aria-label': 'More actions for ' + title }),
          !pending.length && button('Edit', () => editor(current, doc)),
          !pending.length && button('Append', () => append(current, doc)), button('Download text', file),
          button('Export JSON', () => exportData('document.json', portableDocument(doc))),
          !pending.length && button('Delete', remove))));
    }
    return items.length ? [h('h3', { class: 'library-heading', text: 'Documents' }), ...items] : [];
  }
  return { editor, entries };
}
