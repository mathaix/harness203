import { h } from '../dom.js';
import { loadMemory, saveNote } from '../memory.js';
import { saveSettings, state } from '../state.js';
import { tameTabText } from '../tame.js';
import { siteOf } from '../urls.js';
import { cloudText } from './conversations.js';
import { cloudStatus, resolveCloud } from './sync.js';

export function portableMemory({ category, origin, value }) {
  return { category, origin, value };
}

export function memoryPlan(item, previous, secrets) {
  const { category, origin, value } = portableMemory(item);
  if (category === 'note') {
    if (origin !== null && (!origin || siteOf(origin) !== origin || origin.includes('*') ||
        secrets?.some(secret => secret && origin.includes(secret)))) throw new Error('Select a note with a valid site.');
    if (typeof value !== 'string' || !value.trim() || value.length > 300 || /[\x00-\x1f]/.test(value)) {
      throw new Error('Use a single line of up to 300 characters.');
    }
    if (tameTabText(cloudText(value, secrets)) !== value) throw new Error('Remove private details or chat markers first.');
  } else if (category !== 'adapt' || origin !== null || typeof value !== 'boolean') {
    throw new Error('Only the Match the page preference can be shared.');
  }
  const id = previous?.id ?? crypto.randomUUID();
  const draft = { kind: 'memory', id, category, origin, value };
  return { draft, operations: [{ ...draft, kind: previous ? 'memory.update' : 'memory.create',
    ...(previous && { expectedRevision: previous.revision }) }] };
}

const name = item => item.category === 'note' ? item.origin ?? 'Every site' : 'Match the page';
const describe = item => item.category === 'note' ? item.value : item.value ? 'On' : 'Off';

export function sharedMemory({ button, label, dialog, confirm, secrets, queue, active, refresh, sync }) {
  async function choose(current) {
    const [local, cache] = await Promise.all([loadMemory(), current.store.read()]);
    if (!active(current) || dialog.open) return;
    const notes = (list, origin) => list.map(({ text }) => ({ category: 'note', origin, value: text }));
    const choices = [...notes(local.everywhere, null), ...Object.entries(local.sites).flatMap(([site, list]) => notes(list, site))];
    const existing = Object.values(cache.records).find(r => r.kind === 'memory' && r.category === 'adapt');
    if (!existing) choices.push({ category: 'adapt', origin: null, value: !!state.settings.adapt });
    const select = h('select', {}, h('option', { value: '', text: 'Choose one' }),
      choices.map((item, i) => h('option', { value: String(i), text: `${name(item)} · ${describe(item)}` })));
    const preview = h('p');
    select.onchange = () => {
      const item = choices[select.value];
      preview.textContent = item ? `${name(item)}\n${describe(item)}` : '';
    };
    confirm('Share memory', [h('p', { text: 'Share one copy with this test account. Other browsers must review it before use. Local notes stay independent.' }),
      label('Item', select), preview, h('p', { class: 'hint', text: 'Add notes in Settings. Use synthetic data only. The service can read this item.' })],
    'Share selected item', async () => {
      if (!select.value) throw new Error('Choose an item first.');
      const { draft, operations } = memoryPlan(choices[select.value], null, secrets());
      await queue(current, draft.id, operations, draft);
    });
  }

  function edit(current, item) {
    const note = item.category === 'note';
    const input = note ? h('input', { value: item.value, maxlength: 300 }) : h('input', { type: 'checkbox', checked: item.value });
    confirm('Edit shared memory', [h('p', { text: name(item) }), label(note ? 'Note' : 'Match the page', input)],
      'Save changes', async () => {
        const { draft, operations } = memoryPlan({ ...item, value: note ? input.value.trim() : input.checked }, item, secrets());
        await queue(current, item.id, operations, draft);
      });
  }

  function apply(current, item) {
    const note = item.category === 'note';
    confirm('Use on this device?', [h('p', { text: `${name(item)}\n${describe(item)}` }),
      h('p', { text: note ? 'Save a separate local note for the model. It stays after sign-out or deletion. Remove it in Settings.' :
        'Change the local appearance setting. It stays after sign-out.' })], 'Use on this device', async () => {
      const cache = await current.store.read();
      if (!active(current) || cache.records[item.id]?.revision !== item.revision || cache.memories?.[item.id]) {
        throw new Error('This item changed. Review it again.');
      }
      memoryPlan(item, item, secrets());
      if (note) await saveNote({ text: item.value, origin: item.origin, preserveExisting: true });
      else await saveSettings({ adapt: item.value });
    });
  }

  function review(current, item, remote, pending) {
    const resolve = async choice => {
      if (!active(current)) return;
      const copy = choice === 'copy' ? memoryPlan(item, null, secrets()) : null;
      await resolveCloud(current.store, item.id, pending, remote?.revision, choice, copy);
      if (active(current)) { sync(); await refresh(); }
    };
    const deleting = pending[0].body.kind === 'memory.delete';
    const alternatives = [];
    if (item.category === 'note' || !remote && pending[0].problem === 'deleted') {
      alternatives.push(['Save as copy', () => resolve('copy')]);
    }
    if (remote) alternatives.push([deleting ? 'Delete latest version' : 'Use my version', () => resolve('local')]);
    confirm('Review shared memory', [h('p', { text: name(item) }),
      h('p', { text: `This device: ${deleting ? 'Delete' : describe(item)}\nSaved: ${remote ? describe(remote) : 'Not available'}` })],
    'Discard pending change', () => resolve('discard'), alternatives);
  }

  function entries(current, cache, q, expanded) {
    const items = new Map(Object.values(cache.records).filter(r => r.kind === 'memory').map(r => [r.id, r]));
    for (const draft of Object.values(cache.memories ?? {})) items.set(draft.id, draft);
    const rows = [];
    for (const [id, item] of items) {
      if (q && ![name(item), describe(item)].some(s => s.toLowerCase().includes(q))) continue;
      const pending = cache.pending.filter(op => op.chatId === id);
      const remove = () => confirm('Stop sharing this item?', [h('p', { text: `${name(item)}\n${describe(item)}` }),
        h('p', { text: 'Delete the shared copy for all devices. Independent local copies stay in Settings.' })],
      'Delete shared copy', () => queue(current, id, [{ kind: 'memory.delete', id, expectedRevision: item.revision }], item));
      rows.push(h('div', { class: 'entry cloud-chat cloud-memory', 'data-id': id },
        h('strong', { text: name(item) }), h('p', { text: describe(item) }),
        h('div', { class: 'hint', text: cloudStatus(cache, id) }),
        pending.some(op => op.problem) && button('Review changes', () => review(current, item, cache.records[id], pending)),
        !pending.length && h('details', { open: expanded.has(id) }, h('summary', { text: 'More' }),
          button('Use on this device', () => apply(current, item)), button('Edit', () => edit(current, item)),
          button('Stop sharing', remove))));
    }
    return rows.length ? [h('h3', { class: 'library-heading', text: 'Shared memory' }), ...rows] : [];
  }
  return { choose, entries };
}
