import { h } from '../dom.js';
import {
  accountVault, beginVault, checkVersion, connection, editVault, fixtures, sameSnapshot, testConnection, unlockVault,
} from './vault.js';

const hint = text => h('p', { class: 'hint', text });
const password = () => h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', maxlength: 64 });
const idle = 5 * 60_000;

export function vaultDialog(current, { button, label, active, handleAccessError }) {
  const { accountId, client, store } = current;
  const signedIn = !!current.wrapper;
  const title = signedIn ? 'Connections' : 'Test vault';
  const dialog = h('dialog', { class: 'cloud-dialog cloud-vault', 'aria-label': title });
  const controller = new AbortController();
  const { signal } = controller;
  let snapshot, unlocked, timeout, deadline, busy = false;
  const lock = () => {
    controller.abort();
    clearTimeout(timeout);
    unlocked = null;
    current.lockVault = null;
    dialog.replaceChildren();
    dialog.remove();
  };
  const resetTimer = () => {
    clearTimeout(timeout);
    deadline = Date.now() + idle;
    timeout = setTimeout(lock, idle);
  };
  const live = () => {
    if (!active(current) || signal.aborted || Date.now() >= deadline) throw new Error('Vault locked.');
  };
  current.lockVault = lock;
  dialog.oncancel = lock;
  window.addEventListener('pagehide', lock, { signal });
  for (const name of ['keydown', 'pointerdown']) dialog.addEventListener(name, () => {
    if (Date.now() >= deadline) lock();
    else resetTimer();
  }, { capture: true, signal });
  resetTimer();
  document.body.append(dialog);
  dialog.showModal();
  const body = h('div');
  const error = h('p', { role: 'alert' });
  dialog.append(h('h3', { text: title }), hint(signedIn ?
    'Test connections follow your account. Closing the panel or five minutes of inactivity signs you out.' :
    'Synthetic connections only. Closing this window or five minutes of inactivity locks the vault.'),
    body, error, button(signedIn ? 'Close' : 'Lock and close', lock));

  async function run(action) {
    if (busy) return;
    busy = true;
    error.textContent = '';
    try { live(); await action(); }
    catch (err) {
      if (signal.aborted || handleAccessError(current, err)) return;
      if (err.code === 'vault_changed' || !snapshot || !unlocked && signedIn) {
        unlocked = null;
        body.replaceChildren(control('Reload vault', load));
      }
      error.textContent = err.code === 'vault_changed' ? 'Vault changed. Reload before continuing.' :
        err.code === 'fresh_session_required' ? 'Sign in again before rotating keys.' :
        signedIn ? 'Could not verify this connection. Reload and try again.' :
        'Could not verify the vault or connection. Check your recovery key and local services.';
    } finally { busy = false; }
  }
  const control = (text, action) => button(text, () => run(action));
  const row = (...children) => h('div', { class: 'historybar' }, ...children);
  const remember = data => store.rememberVault(previous => checkVersion(data, previous));

  async function load() {
    unlocked = null;
    snapshot = null;
    const data = await client.vault();
    live();
    await remember(data);
    live();
    snapshot = data;
    if (signedIn) {
      const vault = await accountVault(accountId, data, current.wrapper);
      live();
      unlocked = vault;
      list();
      return;
    }
    if (!data.wrapped) {
      body.replaceChildren(h('p', { text: 'Set up once, then unlock in another browser with your recovery key.' }),
        control('Set up test vault', setup));
      return;
    }
    const input = password();
    body.replaceChildren(label('Recovery key', input), row(control('Unlock', async () => {
      const pending = unlockVault(accountId, snapshot, input.value.trim());
      input.value = '';
      const vault = await pending;
      await verifyCurrent();
      unlocked = vault;
      list();
    }), control('Lost key?', reset)));
  }

  async function verifyCurrent() {
    const latest = await client.vault();
    live();
    if (!sameSnapshot(latest, snapshot)) throw Object.assign(new Error(), { code: 'vault_changed' });
    await remember(latest);
    live();
  }

  async function commit(request) {
    live();
    let result;
    try { result = await client.writeVault(request); }
    catch (err) {
      if (err.status) throw err;
      // If the write committed but the reply was lost, never generate another key on retry.
      live();
      result = await client.vault();
    }
    live();
    if (!sameSnapshot(result, request)) throw Object.assign(new Error(), { code: 'vault_changed' });
    await remember(result);
    live();
    snapshot = result;
  }

  async function save(staged) {
    await commit(staged.snapshot);
    live();
    unlocked = staged;
    list();
  }

  function setup() {
    const setup = beginVault(accountId, snapshot, unlocked);
    const input = password();
    body.replaceChildren(h('p', { text: 'Save this key offline now. It won’t be shown again. Account recovery cannot restore it.' }),
      h('code', { text: setup.recovery }), label('Repeat recovery key', input),
      control(unlocked ? 'Confirm rotation' : 'Create test vault', async () => {
        const repeated = input.value.trim();
        input.value = '';
        if (repeated !== setup.recovery) {
          error.textContent = 'Enter the exact recovery key shown here.';
          return;
        }
        const staged = await setup.confirm(repeated);
        live();
        body.replaceChildren(control('Reload vault', load));
        await save(staged);
      }));
  }

  function reset() {
    const input = h('input', { autocomplete: 'off' });
    body.replaceChildren(h('p', { text: 'Delete every encrypted connection for this account? This cannot be undone.' }),
      label('Type RESET', input), control('Erase vault', async () => {
        if (input.value !== 'RESET') { error.textContent = 'Type RESET to confirm.'; return; }
        await commit({ generation: snapshot.generation + 1, revision: snapshot.revision + 1,
          wrapped: null, sealed: null });
        live();
        await load();
      }));
  }

  function list(message = '') {
    const entries = Object.keys(fixtures).map(kind => {
      const item = unlocked.items.find(i => i.kind === kind);
      const { label, endpoint } = connection(kind);
      return h('section', { class: 'entry cloud-chat' }, h('strong', { text: label }), hint(endpoint),
        row(control(item ? 'Replace' : 'Add', () => review(kind, item ? 'Replace' : 'Add')),
          item && control('Remove', () => review(kind, 'Remove')),
          item && control('Test', () => review(kind, 'Test'))));
    });
    body.replaceChildren(h('p', { text: message || (signedIn ? 'Signed in' : `Unlocked · Revision ${snapshot.revision}`) }), ...entries);
    if (!signedIn) body.append(control('Rotate recovery key', setup));
    else if (snapshot.wrapped) body.append(control('Rotate encryption key', async () => {
      await verifyCurrent();
      await save(await accountVault(accountId, snapshot, current.wrapper, true));
    }));
  }

  function review(kind, verb) {
    const { label, endpoint } = connection(kind);
    const test = verb === 'Test';
    body.replaceChildren(h('p', { text: `${verb} · ${label}` }), h('p', { text: endpoint }),
      hint(test ? 'Send a synthetic credential directly to this local test endpoint.' : verb === 'Remove' ?
        'Remove this connection for all browsers. This does not revoke a key at its issuer.' :
        'Generate a synthetic credential. Only encrypted connection details and a wrapped key go to the local service.'),
      row(control('Back', () => list()), control(`Confirm ${verb.toLowerCase()}`, async () => {
        await verifyCurrent();
        if (!test) {
          if (signedIn && !snapshot.wrapped) await commit(unlocked.snapshot);
          return save(await editVault(accountId, unlocked, kind, verb === 'Remove'));
        }
        await testConnection(unlocked.items.find(i => i.kind === kind), signal);
        live();
        list('Connection verified.');
      })));
  }
  run(load);
}
