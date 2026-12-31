import { download, h, plural } from '../dom.js';
import { state } from '../state.js';
import { cloudClient } from './client.js';
import { fileSize } from './files.js';
import { fileQueue } from './file-queue.js';
import { clearSession } from './hosted-session.js';
import { accountActions } from './account.js';
import { clearResumeState } from './conversations.js';
import { manage } from './menu.js';
import { portableTable } from './library.js';
import { portableDocument } from './documents.js';
import { portableMemory } from './memory.js';
import { isActivityMutation } from './activity.js';
import { button } from './ui-saved.js';

// Leaving an account, and the devices signed in to it: sign-out, letting go of a session, and revoking a
// device.
export function wireAccount(cloud) {
  Object.assign(cloud, { devices, signOut, disconnect });

  async function devices() {
    const current = cloud.session;
    const { devices } = await current.client.devices();
    if (cloud.session !== current || cloud.dialog.open) return;
    const rows = devices.map(device => {
      const { deviceId, lastSeen } = device;
      const name = device.label || (device.current ? 'This browser' : 'Sign-in ' + deviceId.slice(-6));
      const revoke = () => cloud.confirm(`Revoke ${name}?`, [
        h('p', { text: 'This blocks future requests. It cannot erase copies the device already received.' }),
      ], 'Revoke access', async () => {
        if (cloud.session !== current) return;
        await current.client.revoke(deviceId);
        if (cloud.session === current) cloud.notice.textContent = `Revoked access for ${name}.`;
      });
      return h('div', { class: 'cloud-device' },
        h('div', {}, h('strong', { text: name }),
          h('div', { class: 'hint', text: device.current ? (device.label ? 'This browser' : 'Current session') : 'Last seen · ' + cloud.recent(lastSeen) })),
        !device.current && button('Revoke', revoke));
    });
    cloud.dialog.setAttribute('aria-label', 'Connected devices');
    cloud.dialog.replaceChildren(h('h3', { text: 'Connected devices' }), h('p', { class: 'hint', text: cloud.destination() }),
      ...rows, current.base ? manage() : accountActions(current, { ...cloud.controls,
        canDelete: () => !cloud.running() && !cloud.saving && !cloud.errorText,
        deleted: receipt => {
          disconnect(current.store.clear());
          cloud.notice.textContent = `Test account deleted. Receipt: ${receipt.receiptId}`;
          download('purge-receipt.json', JSON.stringify(receipt), 'application/json');
        },
      }), h('div', { class: 'historybar' }, button('Close', () => cloud.dialog.close())));
    cloud.dialog.showModal();
  }

  async function signOut() {
    const current = cloud.session;
    const { pending, chats, tables, documents, memories, definitions: draftsById } = await current.store.read();
    const files = await fileQueue.list(current.accountId);
    if (current !== cloud.session) return;
    if (cloud.errorText && !cloud.exported) throw new Error('Export or retry your unsaved work before signing out.');
    const fields = [h('p', { text: 'Synced chats stay in your account and are removed from this browser.' })];
    if (current.base) fields.push(h('p', { text: 'Model keys and tool connections on this browser stay here and keep working for anyone who uses it. Any that synced also stay in your account.' }));
    const ids = [...new Set(pending.map(op => op.chatId))];
    if (ids.length) {
      const activityById = new Map(pending.filter(op => isActivityMutation(op.body.kind)).map(op => [op.chatId, op.body]));
      const mixed = activityById.size || ids.some(id => tables?.[id] || documents?.[id] || memories?.[id] || draftsById?.[id]);
      fields.push(h('p', { text: `${plural(ids.length, mixed ? 'item' : 'chat')} with unsynced changes will be discarded.` }),
        button(mixed ? 'Export pending work' : 'Export pending chats', () => cloud.exportData(mixed ? 'pending-work.json' : 'pending-chats.json',
          ids.map(id => activityById.get(id) ?? draftsById?.[id] ?? (memories?.[id] ? portableMemory(memories[id]) : documents?.[id] ? portableDocument(documents[id]) :
            tables?.[id] ? portableTable(tables[id]) : cloud.portableChat(chats[id]))))));
    }
    const reviewed = new Set(files.map(file => file.id));
    if (files.length) {
      const size = files.reduce((total, file) => total + file.blob.size, 0);
      fields.push(h('p', { text: plural(files.length, 'unsynced file') + ' (' + fileSize(size) + ') will be discarded.' }),
        h('details', {}, h('summary', { text: 'Download waiting files' }),
          files.map(({ name, blob }) => button('Download ' + name, () => download(name, blob, blob.type)))));
    }
    cloud.confirm('Sign out of this profile?', fields, ids.length || files.length ? 'Discard changes and sign out' : 'Sign out', async () => {
      if (cloud.session !== current) return;
      await current.store.protect('exclusive', async () => {
        const waiting = await fileQueue.list(current.accountId);
        if (waiting.some(file => !reviewed.has(file.id))) throw new Error('More files are waiting. Cancel and review them again.');
        await current.store.clear(cache => {
          if (pending.length !== cache.pending.length || pending.some((op, i) => cache.pending[i].key !== op.key)) {
            throw new Error('Pending changes have changed. Cancel and review them again.');
          }
        });
      });
      if (cloud.session !== current) return;
      // Another panel may have renewed a moment ago: end the newest bearer, not this panel's older copy.
      const newest = current.base ? await clearSession({ accountId: current.accountId, signingOut: true }).catch(() => null) : null;
      const logoutClient = cloudClient(newest ?? current.token, undefined, current.base);
      disconnect();
      cloud.notice.textContent = 'Signed out of this profile.';
      try { await logoutClient.logout(); }
      catch (error) {
        if (!cloud.session && error.status !== 401 && error.code !== 'device_revoked') {
          cloud.notice.textContent = 'Signed out locally. Revoke this device from another browser or wait for the session to expire.';
        }
      } finally { logoutClient.close(); }
    });
  }

  function disconnect(clearing, keepSaved) {
    const current = cloud.session;
    // A chat that outlives its session no longer saves by itself, even if the same account signs in again:
    // what was typed while signed out goes up only when Save chat is pressed.
    cloud.startedFor = null;
    if (current?.base && !keepSaved) clearSession({ accountId: current.accountId }).catch(() => {});
    current?.lockVault?.();
    current?.endLogin?.();
    cloud.session = null;
    delete state.saveTable;
    document.body.classList.remove('cloud-connected');
    current?.client.close();
    current?.coordinator.close();
    clearTimeout(current?.expiry);
    clearTimeout(current?.trialTimer);
    if (clearing) {
      clearing.catch(err => {
        if (!cloud.session && err.code !== 'signed_out') cloud.notice.textContent += ' Couldn’t clear the local cache.';
      }).finally(() => current.store.close());
    } else current?.store.close();
    clearTimeout(cloud.retryTimer);
    cloud.failures = 0;
    if (cloud.dialog.open) cloud.dialog.close();
    cloud.dialog.replaceChildren();
    cloud.search.value = '';
    cloud.drafts.clear();
    cloud.paused = null;
    if (cloud.prior || cloud.resumed) {
      cloud.switching = true;
      cloud.attempt(async () => {
        try { await cloud.clear(clearResumeState); }
        finally { cloud.switching = false; cloud.updateSave(); }
      });
    }
    cloud.updateSave();
    cloud.connectForm();
  }
}
