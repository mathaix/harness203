import { serviceName, site } from './target.js';
import { $, download, h, plural } from '../dom.js';
import { state } from '../state.js';
import { cloudText, confirmedChat } from './conversations.js';
import { accountMenu } from './menu.js';
import { tableLibrary } from './library.js';
import { documents } from './documents.js';
import { sharedMemory } from './memory.js';
import { sharedDefinitions } from './definitions.js';
import { sharedActivity } from './activity.js';
import { savePause } from './pause.js';
import { cloudStatus, retryCapacity } from './sync.js';

// The Saved work section of History: its list, search, dialogs and messages, and the helpers the other
// Cloud files use to show something or ask the person a question.
export const button = (text, onclick) => h('button', { type: 'button', class: 'ghost', text, onclick });
export const label = (text, input) => h('label', {}, text, input);

export function wireSaved(cloud) {
  Object.assign(cloud, { secrets, attempt, refresh, recent, confirm, exportData, viewRows });

  let refreshId = 0;
  // Every card that saves or shows saved work names where it goes, read when the card opens.
  const destination = () => cloud.session?.base ? serviceName + ' · ' + new URL(site).host : 'Local test service · This computer';
  const notice = h('p', { role: 'status', class: 'hint' });
  const list = h('div');
  const actions = h('div', { class: 'historybar' });
  const dialog = h('dialog', { class: 'cloud-dialog' });
  const controls = { button, label, confirm, destination, queue: cloud.queue, refresh, sync: cloud.sync, exportData, secrets,
    active: current => current === cloud.session, dialog };
  const library = tableLibrary({ ...controls, viewRows });
  const notes = documents(controls);
  const memory = sharedMemory(controls);
  const definitions = sharedDefinitions({ ...controls, attempt });
  const activity = sharedActivity({ ...controls, attempt });
  document.body.append(dialog);
  const menu = accountMenu({ signOut: () => attempt(cloud.signOut), devices: () => attempt(cloud.devices), retry: cloud.sync,
    // The switch shows what was saved, so it goes back if saving failed.
    pause: on => attempt(() => savePause(on).catch(error => { menu.showPaused(cloud.syncPaused()); throw error; })),
    files: on => attempt(() => cloud.setFiles(on)), showWaiting: () => cloud.showWaiting() });
  const search = $('history-search');
  search.placeholder = 'Search saved work and history';
  search.addEventListener('input', () => attempt(refresh));
  search.after(
    h('section', { class: 'cloud-history' }, h('h3', { text: 'Saved work' }), actions, notice, list),
    h('h3', { text: 'On this device' }),
  );
  const shared = actions.closest('.cloud-history');
  Object.assign(cloud, { destination, notice, list, actions, dialog, controls, library, notes, definitions, menu, search, shared });
  $('history-view').querySelector('.fineprint').textContent = import.meta.cloudHosted ?
    'Up to 500 entries stay on this device. Turn off local history in Settings.' :
    'Up to 500 entries are kept on this device. Recent history syncs automatically while you are signed in. You can switch off local history in Settings.';

  function secrets() {
    return [
      cloud.session?.token, ...state.providers.map(p => p.apiKey),
      ...state.servers.flatMap(s => [s.url, s.token, ...Object.values(s.headers ?? {})]),
      ...state.destinations.flatMap(d => [d.url, ...String(d.headers ?? '').split('\n').map(line => line.slice(line.indexOf(':') + 1).trim())]),
    ];
  }

  function attempt(fn) {
    const current = cloud.session;
    Promise.resolve().then(fn).catch(error => {
      if (cloud.session !== current) return;
      if (current && cloud.handleAccessError(current, error)) return;
      notice.textContent = error.message || (cloud.session?.base ? serviceName + ' is unavailable.' : 'The local test service is unavailable.');
      cloud.chatStatus.textContent = notice.textContent;
      if (!current) menu.progress(false, notice.textContent, error.code);
    });
  }

  async function refresh() {
    const current = cloud.session;
    if (!current) return;
    const ticket = ++refreshId;
    const cache = await current.store.read();
    if (current !== cloud.session || ticket !== refreshId) return;
    cloud.refreshActive(cache);
    const q = search.value.trim().toLowerCase();
    const chats = new Map(Object.values(cache.records).filter(r => r.kind === 'conversation').map(r => [r.id, r]));
    for (const draft of Object.values(cache.chats)) chats.set(draft.id, draft);
    const shown = [...chats.values()].filter(chat => !q || chat.title.toLowerCase().includes(q) ||
      chat.turns.some(turn => turn.messages.some(m => m.text.toLowerCase().includes(q))));
    shown.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    const focus = document.activeElement;
    const active = focus.closest('.cloud-chat')?.dataset.id;
    const expanded = new Set([...list.querySelectorAll('details[open]')].map(el => el.closest('.cloud-chat').dataset.id));
    const rows = shown.map(({ id }) => {
      const chat = cache.chats[id] ?? confirmedChat(cache, id);
      const pending = cache.pending.filter(op => op.chatId === id);
      const status = cloudStatus(cache, id);
      const remote = cache.records[id];
      const deleted = status === 'Deleted elsewhere';
      const conflict = pending.find(op => op.problem);
      const deleting = pending.some(op => op.body.kind === 'conversation.delete');
      const count = Object.values(chat.tables).reduce((n, t) => n + t.rows.length, 0);
      const sources = Object.keys(chat.sources).filter(url => url !== 'https://local-table.invalid/').length;
      const summary = [count && plural(count, 'row'), sources && plural(sources, 'source'),
        chat.turns.at(-1)?.messages[0].text].filter(Boolean).join(' · ');
      const title = pending.findLast(op => op.body.kind === 'conversation.rename')?.body.title ?? chat.title;
      const select = button(title, () => attempt(() => cloud.open(current, id)));
      select.disabled = deleted || deleting || !chat.turns.length;
      const row = h('div', { class: 'entry cloud-chat', 'data-id': id },
        h('div', { class: 'cloud-heading' }, select, h('time', { text: recent(chat.updatedAt) })),
        h('div', { class: 'cloud-summary', text: summary }),
        h('div', { class: 'hint', text: deleted ? 'This chat was deleted on another device' :
          conflict?.problem === 'capacity' ? status : conflict ? 'Two versions of ' + title : deleting ? 'Deleting · Sync pending' :
          (cloud.failures || cloud.syncPaused()) && pending.length ? 'Saved on this device. Waiting to sync.' : status }),
        conflict && conflict.problem !== 'capacity' && button(deleted ? 'Save as copy' : 'Review changes', () => cloud.review(current, chat, remote, pending, conflict)),
        h('details', { open: expanded.has(id) }, h('summary', { text: 'More', 'aria-label': 'More actions for ' + title }),
          status === 'Saved' && button('Rename', () => cloud.edit(current, remote, false, chat)),
          button('Export chat', () => cloud.exportChat({ ...chat, title })),
          status === 'Saved' && button('Delete', () => cloud.edit(current, remote, true, chat))));
      return row;
    });
    if (rows.length) rows.unshift(h('h3', { class: 'library-heading', text: 'Saved chats' }));
    rows.push(...library.entries(current, cache, q, expanded));
    rows.push(...notes.entries(current, cache, q, expanded));
    rows.push(...memory.entries(current, cache, q, expanded));
    rows.push(...definitions.entries(current, cache, q, expanded));
    rows.push(...activity.entries(current, cache, q, expanded, cloud.queue, cloud.discardActivity));
    if (!rows.length) rows.push(h('p', { class: 'hint', text: q ? 'No matching saved work.' : 'Save a chat to continue it in another tab.' }));
    if (cache.pending.some(op => op.problem === 'capacity')) {
      rows.unshift(h('div', { class: 'historybar' },
        h('p', { class: 'hint', text: 'Account full. Export pending work or delete saved items to free space, then retry.' }),
        button('Retry pending saves', () => attempt(async () => {
          await retryCapacity(current.store);
          if (cloud.session !== current) return;
          cloud.sync();
        }))));
    }
    if (cloud.paused) {
      const local = button('Return to local draft', () => attempt(() => cloud.open(current, 'local')));
      local.dataset.draft = 'local';
      rows.push(local);
    }
    for (const [id, text] of cloud.drafts) {
      if (!cache.deleted[id] || id === cloud.prior?.id) continue;
      const recover = button('View unsent draft', () => {
        const input = h('textarea', { readonly: true, rows: 5, 'aria-label': 'Unsent text' });
        input.value = text;
        dialog.setAttribute('aria-label', 'Unsent draft');
        dialog.replaceChildren(h('h3', { text: 'Unsent draft' }),
          h('p', { text: 'The chat was deleted. Copy this text before closing the panel.' }), input,
          button('Close', () => dialog.close()));
        dialog.showModal();
        input.select();
      });
      recover.dataset.draft = id;
      rows.push(recover);
    }
    list.replaceChildren(...rows);
    if (focus.dataset.draft) {
      const replacement = rows.find(row => row.dataset.draft === focus.dataset.draft);
      (replacement ?? search).focus({ preventScroll: true });
    } else if (active) {
      const row = rows.find(row => row.dataset.id === active);
      const replacement = row && [...row.querySelectorAll('button, summary')].find(el => el.textContent === focus.textContent);
      (replacement ?? row?.querySelector('button') ?? search).focus({ preventScroll: true });
    }
  }

  function recent(time) {
    if (!time) return '';
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return 'Now';
    if (minutes < 60) return minutes + ' min ago';
    return new Date(time).toLocaleDateString();
  }

  function confirm(title, fields, verb, action, alternatives = []) {
    const current = cloud.session;
    if (dialog.open) dialog.close();
    const cancel = button('Cancel', () => dialog.close());
    const error = h('p', { class: 'hint', role: 'alert' });
    const choices = [...alternatives, [verb, action]].map(([name, run]) => button(name, async () => {
      for (const choice of choices) choice.disabled = true;
      error.textContent = '';
      try { await run(); if (dialog.contains(error)) dialog.close(); }
      catch (err) {
        if (!current || !cloud.handleAccessError(current, err)) error.textContent = err.message;
      }
      finally { for (const choice of choices) choice.disabled = false; }
    }));
    dialog.setAttribute('aria-label', title);
    dialog.replaceChildren(h('h3', { text: title }), ...fields, error, h('div', { class: 'historybar' }, cancel, choices));
    dialog.showModal();
  }

  function exportData(file, data) {
    const sensitive = secrets();
    const text = JSON.stringify(data, (_, value) => typeof value === 'string' ? cloudText(value, sensitive) : value, 2);
    download(file, text, 'application/json');
  }

  function viewRows(table, title = 'All rows', links = []) {
    let offset = 0;
    const contents = h('div', { class: 'data cloud-rows' });
    const range = h('span', { role: 'status' });
    const back = button('Previous', () => { offset -= 50; draw(); });
    const next = button('Next', () => { offset += 50; draw(); });
    function draw() {
      const page = table.rows.slice(offset, offset + 50);
      range.textContent = `${page.length ? offset + 1 : 0}–${offset + page.length} of ${table.rows.length}`;
      back.disabled = offset === 0;
      next.disabled = offset + page.length >= table.rows.length;
      contents.replaceChildren(h('table', {},
        h('thead', {}, h('tr', {}, table.columns.map(text => h('th', { text, scope: 'col' })))),
        h('tbody', {}, page.map(row => h('tr', {}, row.map(cell => h('td', { text: String(cell ?? '') })))))));
      contents.scrollTop = 0;
    }
    draw();
    dialog.setAttribute('aria-label', title);
    dialog.replaceChildren(h('h3', { text: title }), contents,
      ...(links.length ? [h('details', {}, h('summary', { text: plural(links.length, 'source') }),
        links.map(text => h('p', { text })))] : []),
      h('div', { class: 'historybar' }, range, back, next, button('Close', () => dialog.close())));
    dialog.showModal();
  }
}
