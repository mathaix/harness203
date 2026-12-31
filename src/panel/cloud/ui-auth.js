import { $, composing, h } from '../dom.js';
import { state } from '../state.js';
import { cloudClient, endsSession, hosted, hostedSignIn, signIn } from './client.js';
import { claimConnections, forgetConnections } from './connections.js';
import { clearSession, renewalDelay, renewSession, savedSession, saveSession } from './hosted-session.js';
import { accountLogin, accountVault, checkVersion } from './vault.js';
import { vaultDialog } from './vault-dialog.js';
import { usageDialog } from './usage.js';
import { openAccount } from './account-tab.js';
import { syncCoordinator } from './coordinator.js';
import { cloudStore } from './store.js';
import { button } from './ui-saved.js';

// Signing in and staying signed in: the sign-in form, picking a saved session back up, renewing it, and
// what happens when the service refuses it.
export function wireAuth(cloud) {
  Object.assign(cloud, { handleAccessError, connectForm });

  let connecting;
  // Signed in once, signed in everywhere: another panel signing in or renewing reaches this one through storage.
  let resume = () => {}, resumeTried = false, reconnect = false, resumeTimer, resumeFailures = 0;
  chrome.storage.onChanged.addListener(changes => {
    if (!changes.cloudSession?.newValue) return;
    const current = cloud.session;
    if (!current) return void resume();
    // The change holds the bearer encrypted (seal.js), so it is read back through the store.
    if (current.base) savedSession().then(next => {
      if (next && cloud.session === current && next.token !== current.held.token) takeSaved(current, next);
    }).catch(() => {});
  });

  // A newer saved bearer is taken only if it is for this panel's account. If another account signed in from
  // another panel, this panel lets go of its own account first and then joins the new one, so one account's
  // saved work is never sent with another's bearer.
  function takeSaved(current, saved) {
    if (saved.accountId === current.accountId) {
      current.held.token = saved.token;
      keepSignedIn(current, saved.expiresAt, saved.renewedAt);
      return;
    }
    cloud.disconnect(undefined, true);
    cloud.notice.textContent = 'Another account signed in from another panel.';
    resume();
  }

  // Swaps the bearer for a new one a few minutes before it runs out, for as long as the service allows.
  function keepSignedIn(current, expiresAt, renewedAt = Date.now(), failures = 0) {
    clearTimeout(current.expiry);
    current.expiry = setTimeout(async () => {
      if (current !== cloud.session) return;
      try {
        const next = await renewSession(current.held.token, current.accountId);
        if (current !== cloud.session) return;
        current.held.token = next.token;
        keepSignedIn(current, next.expiresAt, next.renewedAt);
      } catch (error) {
        if (current !== cloud.session) return;
        if (endsSession(error)) handleAccessError(current, error);
        else keepSignedIn(current, expiresAt, renewedAt, failures + 1);
      }
    }, renewalDelay(expiresAt, renewedAt, failures));
  }

  function handleAccessError(current, error) {
    if (cloud.session !== current) return true;
    if (error.code === 'signed_out' && !error.status) {
      cloud.disconnect();
      cloud.notice.textContent = 'Signed out in another panel.';
      return true;
    }
    if (!endsSession(error)) return false;
    // Another panel may have renewed the bearer a moment ago, which makes this panel's copy worthless. Then
    // take the new one and carry on, instead of signing the person out.
    if (current.base && error.status === 401 && !error.checked) {
      savedSession().then(saved => {
        if (current !== cloud.session) return;
        if (saved && saved.token !== current.held.token) {
          takeSaved(current, saved);
          if (current === cloud.session) cloud.sync();
        } else handleAccessError(current, Object.assign(error, { checked: true }));
      });
      return true;
    }
    const revoked = error.code === 'device_revoked';
    const deleted = error.code === 'account_deleted';
    if (current.base && (revoked || deleted)) forgetConnections(current.accountId).catch(() => {});
    const clearing = revoked || deleted || error.code === 'signed_out' ? current.store.clear() : null;
    cloud.disconnect(clearing);
    cloud.notice.textContent = deleted ? (current.base ? 'Account deleted.' : 'Test account deleted.') : revoked ? 'Access revoked for this device.' : current.base ? 'Signed out. Sign in again to continue.' : 'Local test session ended.';
    // Say why Google is being asked for again, where the person will look for it.
    if (current.base && error.code !== 'signed_out') cloud.menu.progress(false, deleted ? 'This account was deleted.' :
      revoked ? 'This browser’s access was removed from the account.' : 'You were signed out. Sync is paused.', 'ended');
    return true;
  }

  function connectForm() {
    let token, email, password;
    const localButtons = [];
    function busy(value) {
      connecting = value;
      for (const button of localButtons) button.disabled = value;
    }
    cloud.notice.textContent = '';
    cloud.list.replaceChildren();
    cloud.shared.hidden = import.meta.cloudHosted;
    $('nav-account').hidden = false;
    const submit = mode => cloud.attempt(async () => {
      if (import.meta.cloudHosted && mode !== 'google' && mode !== 'resume') return;
      if (connecting || cloud.switching || !state.settings.termsAccepted) return;
      reconnect = false;
      clearTimeout(resumeTimer);
      busy(true);
      if (mode === 'google') cloud.menu.progress(true, 'Finish in the Google window.');
      let client, store, saved = null;
      // Declared out here because the handler below needs it too when a sign-in fails part-way.
      const base = mode === 'google' || mode === 'resume' ? hosted : undefined;
      try {
        // Only the local test account has an address and password. Google sign-in asks for neither.
        const credentials = !import.meta.cloudHosted && (mode === 'login' || mode === 'register') ? accountLogin(email.value, password.value) : null;
        const fixture = token?.value.trim();
        if (password) password.value = token.value = '';
        const derived = await credentials;
        if (mode === 'resume') saved = await savedSession();
        if (mode === 'resume' && (!saved || cloud.session)) { if (!cloud.session) cloud.menu.progress(false); return; }
        // Shown as signed in from the first moment: nobody already signed in is offered Google while this panel reconnects.
        if (saved) cloud.menu.away(saved.email, 'Reconnecting… Chats started now stay on this device until you choose Save chat.');
        // One Google window for the whole browser. A second panel waits for the first: the session reaches it through storage.
        let websiteFirst = false;
        const value = saved ? saved.token : base ? await navigator.locks.request('harness203-google-sign-in', { ifAvailable: true }, lock => {
          if (!lock) throw Object.assign(new Error('Sign-in is open in another panel. Finish it there.'), { code: 'busy' });
          return hostedSignIn({ redirect: chrome.identity.getRedirectURL(), continued: () => { websiteFirst = true; },
            launch: url => chrome.identity.launchWebAuthFlow({ url, interactive: true }) });
        })
          : derived ? await signIn(derived.email, derived.login, mode === 'register') : fixture;
        const held = { token: value };
        client = cloudClient(base ? () => held.token : value, undefined, base);
        const me = await client.me();
        // Before anything is fetched: connections held for a different account leave this browser.
        if (base) await claimConnections(me.accountId);
        // Known before the first round can start.
        await cloud.pauseKnown;
        store = await cloudStore(me.accountId);
        const current = { client, store, held, get token() { return held.token; }, accountId: me.accountId, base, device: me.deviceId,
          trial: base ? me.trial : null };
        // A resumed session is already saved. Only a fresh sign-in, or one saved before accounts were recorded, is written.
        if (base && (saved?.accountId !== me.accountId || saved.email !== me.email)) await saveSession(held.token, me.expiresAt, me.accountId, me.email);
        if (!import.meta.cloudHosted && derived) {
          current.wrapper = await derived.forAccount(me.accountId);
          const snapshot = await client.vault();
          await store.rememberVault(previous => checkVersion(snapshot, previous));
          if (snapshot.wrapped) await accountVault(me.accountId, snapshot, current.wrapper);
          await store.read();
          watchLogin(current);
        }
        // Made in the same breath as the session, with nothing that can fail in between: whatever goes wrong
        // from here on ends in disconnect, which lets go of the lock. Made earlier, a failed sign-in would
        // hold the lock for as long as the panel lived and no panel could lead.
        current.coordinator = syncCoordinator(me.accountId, { run: () => cloud.syncNow(current), heard: outcome => cloud.heardSync(current, outcome) });
        cloud.session = current;
        cloud.updateSave();
        resumeFailures = 0;
        cloud.shared.hidden = false;
        if (base) {
          cloud.menu.signedIn(me, { interactive: mode === 'google' });
          if (me.trial?.active) current.trialTimer = setTimeout(() => {
            if (cloud.session === current) cloud.endTrial(current);
          }, Math.max(0, me.trial.endsAt - Date.now()));
        }
        else $('nav-account').hidden = true;
        // Someone who has just signed in sees their Cloud account next: what is saved and where to set things up.
        // A panel picking its session back up does not. The page has the way back.
        if (base && mode === 'google' && !websiteFirst) openAccount().catch(() => {});
        state.saveTable = (table, id) => cloud.attempt(() => cloud.library.preview(current, table, state.tables.get(id)?.rowSources));
        document.body.classList.add('cloud-connected');
        if (base) keepSignedIn(current, me.expiresAt, saved?.renewedAt);
        else current.expiry = setTimeout(() => handleAccessError(current, { status: 401 }),
          Math.min(me.expiresAt - Date.now(), 2 ** 31 - 1));
        store.listen(event => {
          if (current !== cloud.session) return;
          if (event.data === 'signed_out') handleAccessError(current, { code: 'signed_out' });
          else cloud.attempt(cloud.refresh);
        });
        cloud.notice.textContent = cloud.destination();
        if (cloud.syncPaused()) cloud.showPaused();
        cloud.actions.replaceChildren(button('New document', () => cloud.notes.editor(current)),
          ...(import.meta.cloudHosted || base ? [] : [button(derived ? 'Connections' : 'Test vault', () => vaultDialog(current, { ...cloud.controls, handleAccessError }))]),
          // Simulated usage belongs to the local test service.
          ...(import.meta.cloudHosted || base ? [] : [button('Test usage', () => cloud.attempt(() => usageDialog(current, { ...cloud.controls, handleAccessError })))]),
          button('Share skill, routine or hook', () => cloud.attempt(() => cloud.definitions.choose(current))),
          button('Refresh saved work', cloud.sync),
          ...(base ? [] : [button('Devices', () => cloud.attempt(cloud.devices)), button('Sign out', () => cloud.attempt(cloud.signOut))]));
        if (cloud.trialEnded()) cloud.endTrial(current);
        await cloud.refresh();
        // A panel that took the lead has already started its first sync. Any other asks the leader for one.
        if (!current.coordinator.leads() && !cloud.syncPaused()) current.coordinator.request();
      } catch (error) {
        // A saved session that the network could not reach is kept for next time. One the service refused is dropped.
        if (client && cloud.session?.client === client) cloud.disconnect(undefined, base && !endsSession(error));
        else {
          store?.close();
          if (mode === 'resume') {
            if (endsSession(error)) {
              // Revoked or deleted while this browser was closed: what the account left here goes, as it would
              // have in an open panel.
              // The account is the one whose bearer was just refused, not whatever is saved by now.
              if (saved.accountId && (error.code === 'device_revoked' || error.code === 'account_deleted')) {
                await forgetConnections(saved.accountId).catch(() => {});
                await cloudStore(saved.accountId).then(cache => cache.clear().finally(() => cache.close())).catch(() => {});
              }
              await clearSession({ token: saved.token }).catch(() => {});
            }
          }
          else if (client && mode !== 'fixture') await client.logout().catch(() => {});
          client?.close();
        }
        if (mode === 'google' || mode === 'resume') {
          if (mode === 'resume' && !endsSession(error)) {
            // Still signed in: local work carries on and this panel keeps trying by itself.
            reconnect = true;
            const token = saved.token;
            cloud.menu.away(saved.email, 'Offline. Queued changes will sync when you reconnect. For new chats, choose Save chat after reconnecting.', {
              retry: () => resume(),
              leave: () => cloud.attempt(async () => { clearTimeout(resumeTimer); reconnect = false; await clearSession({ token, signingOut: true }); connectForm(); }),
            });
            resumeTimer = setTimeout(() => { if (reconnect && !cloud.session) resume(); }, Math.min(60000, 5000 * 2 ** resumeFailures++));
          } else {
            if (mode === 'resume') cloud.menu.signedOut(() => submit(reconnect ? 'resume' : 'google'));
            cloud.menu.progress(false, mode === 'resume' ? 'You were signed out. Sync is paused.' : error.message,
              mode === 'resume' ? 'ended' : error.code);
            // When the other panel's Google window closes without a sign-in, stop pointing at it.
            if (error.code === 'busy') navigator.locks.request('harness203-google-sign-in', () => { if (!cloud.session && !connecting) cloud.menu.progress(false); });
          }
          return;
        }
        throw error;
      } finally { busy(false); }
    });
    cloud.menu.signedOut(() => submit(reconnect ? 'resume' : 'google'));
    resume = () => submit('resume');
    // Once per panel: pick up the session this browser already has.
    if (!resumeTried) { resumeTried = true; resume(); }
    if (import.meta.cloudHosted) { cloud.actions.replaceChildren(); return; }
    token = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Local test token', placeholder: 'Local test token' });
    email = h('input', { type: 'email', autocomplete: 'off', 'aria-label': 'Test email', placeholder: 'you@example.com' });
    password = h('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Test password',
      placeholder: 'Password · 8+ characters', maxlength: 256 });
    const connect = button('Connect', () => submit('fixture'));
    const login = button('Sign in', () => submit('login'));
    const register = button('Create test account', () => submit('register'));
    localButtons.push(connect, login, register);
    password.addEventListener('keydown', event => { if (event.key === 'Enter' && !composing(event)) submit('login'); });
    cloud.actions.replaceChildren(
      h('div', { class: 'cloud-login' },
      h('strong', { text: 'Sign in with email' }),
      h('p', { class: 'hint', text: 'For the account service running on this computer. Signing in also syncs recent history, diagnostic traces and memory notes to that account.' }),
      email, password, h('div', { class: 'historybar' }, login, register)),
    h('details', { class: 'cloud-fixtures' }, h('summary', { text: 'Developer fixtures' }),
      h('div', { class: 'historybar' }, token, connect)));
  }

  function watchLogin(current) {
    const controller = new AbortController();
    const idle = 5 * 60_000;
    let timer, deadline;
    const expire = () => {
      if (cloud.session !== current) return;
      const client = cloudClient(current.token, undefined, current.base);
      cloud.disconnect();
      cloud.notice.textContent = 'Session locked. Sign in again to access your connections.';
      client.logout().catch(() => {}).finally(client.close);
    };
    const touch = () => {
      if (deadline && Date.now() >= deadline) return expire();
      clearTimeout(timer);
      deadline = Date.now() + idle;
      timer = setTimeout(expire, idle);
    };
    current.endLogin = () => {
      current.wrapper = null;
      controller.abort();
      clearTimeout(timer);
    };
    for (const type of ['keydown', 'pointerdown']) {
      window.addEventListener(type, event => { if (event.isTrusted) touch(); }, { capture: true, signal: controller.signal });
    }
    window.addEventListener('pagehide', expire, { signal: controller.signal });
    touch();
  }
  window.addEventListener('online', () => reconnect ? resume() : cloud.sync());
}
