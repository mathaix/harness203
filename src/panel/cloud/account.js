import { download, h } from '../dom.js';
import { cloudText } from './conversations.js';

export async function accountFile(client, sensitive) {
  const parts = ['{"version":1,"pages":['];
  let cursor = {};
  do {
    const { section, rows, next } = await client.exportPage(cursor);
    const page = JSON.stringify({ section, rows }, (_, value) =>
      typeof value === 'string' ? cloudText(value, sensitive) : value);
    parts.push(new Blob([parts.length > 1 ? ',' : '', page]));
    cursor = next;
  } while (cursor);
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}

export function accountActions(current, { button, label, confirm, active, secrets, canDelete, deleted }) {
  const { accountId, client, store } = current;
  const exportWork = () => confirm('Export saved work', [
    h('p', { text: `Download a JSON copy of synced work for ${accountId}, including unfinished uploads. Local drafts and credentials are not included.` }),
  ], 'Download JSON', async () => {
    const file = await accountFile(client, secrets());
    if (active(current)) download('saved-work.json', file, file.type);
  });
  const remove = () => {
    const input = h('input', { autocomplete: 'off', spellcheck: 'false' });
    const key = crypto.randomUUID();
    let request;
    confirm('Delete local test account?', [
      h('p', { text: `Permanently delete all synced work for ${accountId} and disconnect every device. Unsynced changes on other devices will be lost when they reconnect. Local History and downloads remain.` }),
      label(`Type ${accountId}`, input),
    ], 'Delete account', () => store.lock(() => store.protect('exclusive', async () => {
      if (!active(current)) return;
      if (input.value !== accountId) throw new Error('Enter the exact account name.');
      const cache = await store.read();
      if (!active(current)) return;
      if (cache.pending.length || !cache.cursor || !canDelete()) {
        throw new Error('Finish saving or resolve pending changes first.');
      }
      request ??= { confirmAccount: accountId, watermark: cache.cursor };
      let receipt;
      try { receipt = await client.purge(key, request); }
      catch (error) {
        if (error.status || !active(current)) throw error;
        // A lost response can mean the account is already gone. Only retry this exact request.
        receipt = await client.purge(key, request);
      }
      if (active(current)) deleted(receipt);
    })));
  };
  return h('details', {}, h('summary', { text: 'Account data' }), h('p', { text: accountId }),
    button('Export saved work', exportWork), button('Delete test account', remove));
}
