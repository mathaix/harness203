import { serviceName } from './target.js';
import { state } from '../state.js';
import { onView, showView } from '../views.js';
import { endsSession } from './client.js';
import { connectionsAllowed, syncConnections } from './connections.js';
import { localMemoryMutations } from './memory.js';
import { localActivityMutations } from './activity.js';
import { pausable, savedPause } from './pause.js';
import { discardCreate, knownCreate, queueCloud, queueLocalCreates, syncCloud } from './sync.js';

// When the panel syncs with Harness203 Cloud, and what it says about it. One panel leads for each account
// (coordinator.js); the round itself is in sync.js. Nothing here decides what may be uploaded: activity.js,
// memory.js and the service do.
export function wireSync(cloud) {
  Object.assign(cloud, { sync, syncShared, syncNow, heardSync, queue, discardActivity, syncPaused, showPaused, trialEnded, endTrial });

  cloud.failures = 0;
  // A model key added, changed or removed in Settings goes to the account straight away.
  chrome.storage.onChanged.addListener(changes => { if ((changes.providers || changes.servers) && cloud.session?.base) syncShared(); });

  // The pause switch is in the menu of a Google account and holds for every panel of this browser profile. Each
  // panel follows the saved switch itself: whichever panel leads starts no round, and the others do not ask.
  let paused;
  // A change heard while the first read is under way is the newer answer, so it stands.
  cloud.pauseKnown = savedPause().then(on => { paused ??= on; });
  chrome.storage.onChanged.addListener(changes => {
    if (!changes.cloudPaused) return;
    paused = changes.cloudPaused.newValue === true;
    if (!cloud.session?.base) return;
    if (trialEnded()) return endTrial(cloud.session);
    if (paused) showPaused();
    // A sign-out lifts the pause in the same change as the session. That is no reason to sync.
    else if (!changes.cloudSession) {
      cloud.menu.showPaused(false);
      cloud.menu.showStatus('Syncing…');
      cloud.notice.textContent = cloud.destination();
      syncShared();
    }
    cloud.attempt(cloud.refresh);
  });
  function trialEnded() {
    const trial = cloud.session?.trial;
    return !!trial && (!trial.active || trial.endsAt <= Date.now());
  }
  function endTrial(current) {
    if (!current || current !== cloud.session) return;
    clearTimeout(cloud.retryTimer);
    clearTimeout(current.trialTimer);
    current.trial = { ...current.trial, active: false };
    current.consent = null;
    delete state.saveTable;
    cloud.notice.textContent = 'Cloud saves have stopped. New chats stay on this device.';
    cloud.menu.endTrial(cloud.notice.textContent, !!current.trial.endsAt);
    cloud.actions.replaceChildren();
    cloud.updateSave();
  }
  function syncPaused() { return trialEnded() || (paused === true && !!cloud.session?.base); }
  function showPaused() {
    if (trialEnded()) return endTrial(cloud.session);
    clearTimeout(cloud.retryTimer);
    cloud.notice.textContent = 'Sync is paused on this browser. Changes stay on this device until you turn it back on.';
    cloud.menu.showPaused(true);
  }

  // What a round did, shown the same way in the panel that ran it and in the panels that heard about it.
  function showSync(current, result) {
    if (current.base && result.expired) return endTrial(current);
    if (syncPaused()) return showPaused();
    cloud.notice.textContent = result.expired ? 'Cloud saves are paused. Pending changes stay on this device.' :
      // Said separately, so a failure here is never hidden behind saved work that did sync.
      result.connections === 'failed' ? 'Saved work is in sync. Model keys and tool servers are not yet: trying again.' :
      result.connections === 'other' ? 'Saved work is in sync. Model keys follow the account signed in most recently in this browser.' : cloud.destination();
    if (current.base) {
      // 'off' is the account's own choice, not something that went wrong.
      const settled = result.connections === 'synced' || result.connections === 'off';
      cloud.menu.showKeys(result.connections !== 'off');
      const problem = result.expired || result.pending || !settled;
      const stamp = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      cloud.menu.showStatus(result.pending ? 'Some changes need review in Saved work.' :
        problem ? cloud.notice.textContent : 'Synced at ' + stamp, !!problem);
    }
  }
  function showOffline(current) {
    if (syncPaused()) return showPaused();
    cloud.notice.textContent = (current.base ? serviceName : 'Local test service') + ' unavailable. Changes stay on this device until they sync.';
    if (current.base) cloud.menu.showStatus('Offline or unavailable. Changes stay on this device until sync resumes.', true);
  }

  // For something every open panel notices at the same moment (the timer, a change to what is saved in
  // this browser): only the leading panel acts, so one event is one sync however many panels are open.
  function syncShared() {
    if (cloud.session?.coordinator.leads()) syncNow(cloud.session);
  }

  // For something that happened in this panel (a save, a press, coming back to it). Only the panel that
  // leads for this account runs a sync; the others ask it to, so several open panels do not each poll the
  // service and re-send the same queue.
  function sync() {
    const current = cloud.session;
    if (!current || syncPaused()) return;
    if (current.coordinator.leads()) syncNow(current);
    else current.coordinator.request();
  }

  function syncNow(current) {
    // Every round starts here: the leader's, one asked for by another panel, and the one a panel runs by itself
    // when the leader is silent. So this one check is what keeps a paused browser from syncing.
    if (cloud.session !== current || syncPaused()) return;
    if (current.syncing) { current.queued = true; return; }
    clearTimeout(cloud.retryTimer);
    current.syncing = true;
    let outcome = { ok: true };
    syncLocal(current).then(result => {
      if (cloud.session !== current || !result) return;
      cloud.failures = 0;
      outcome.result = result;
      showSync(current, result);
    }, error => {
      // Paused part-way: nothing failed, and there is nothing to tell the other panels, which paused too.
      outcome = error.code === 'sync_paused' ? null : { ok: false };
      if (cloud.session !== current || !outcome) return;
      if (current.base && error.code === 'subscription_ended') {
        outcome = { ok: true, result: { expired: true } };
        return endTrial(current);
      }
      if (!cloud.handleAccessError(current, error)) {
        showOffline(current);
        cloud.retryTimer = setTimeout(sync, Math.min(30000, 1000 * 2 ** cloud.failures++) + Math.random() * 500);
      }
    }).finally(() => {
      current.syncing = false;
      if (cloud.session === current) {
        // The agreement travels with the outcome, so a run started in another panel is stamped the same way.
        if (outcome) current.coordinator.tell({ ...outcome, consent: current.consent ?? null, files: current.fileConsent ?? null });
        cloud.attempt(cloud.refresh);
        if (current.queued) { current.queued = false; sync(); }
      }
    });
  }

  // In a panel that does not lead: what the leading panel's round did.
  function heardSync(current, { ok, result, consent, files }) {
    if (cloud.session !== current) return;
    if (current.base && (result?.expired || trialEnded())) return endTrial(current);
    current.consent = consent ?? null;
    cloud.heardFiles(current, files);
    // The same count the leader keeps, so this panel words pending work the same way.
    cloud.failures = ok ? 0 : cloud.failures + 1;
    if (!ok) showOffline(current);
    else if (result) showSync(current, result);
  }

  function queue(current, id, ops, draft) {
    if (current !== cloud.session) throw new Error('Sign in first.');
    return current.store.protect('shared', () => queueCloud(current.store, id, ops, draft)).then(() => {
      if (current !== cloud.session) return;
      if (ops.some(op => ['document.create', 'document.update', 'memory.create', 'memory.update', 'definition.create', 'definition.update'].includes(op.kind)) ||
          draft?.kind === 'table' && ops.some(op => op.kind === 'table.create' || op.kind === 'rows.append')) {
        cloud.search.value = '';
        cloud.search.dispatchEvent(new Event('input'));
        showView('history');
      }
      sync();
      cloud.attempt(cloud.refresh);
    });
  }

  async function syncLocal(current) {
    const client = pausable(current.client, syncPaused);
    const sensitive = cloud.secrets();
    const owner = current.base ? current.accountId : undefined;
    // What this Google account has agreed to upload from runs, asked again on every round. Anything but a
    // clear yes from the service is a no: an error, an older service, or uploads switched off there.
    // Asked beside it: whether the account syncs model keys and tool servers (the rule is in connections.js), and
    // whether it keeps snaps and files (ui-files.js).
    const [answer, keys, files] = owner ? await Promise.all([client.activityConsent().catch(error => {
      if (endsSession(error) || error.code === 'sync_paused' || error.code === 'subscription_ended') throw error;
      return null;
    }), connectionsAllowed(client), client.fileConsent().catch(error => {
      if (endsSession(error) || error.code === 'sync_paused' || error.code === 'subscription_ended') throw error;
      // A service from before there were files does not have the choice.
      return error.status === 404 ? { available: false } : null;
    })]) : [null, false, null];
    if (current !== cloud.session) return;
    cloud.heardFiles(current, files);
    current.consent = answer?.available === true && answer.activity === true && typeof current.device === 'string' ? answer : null;
    const grant = current.consent && { device: current.device, version: current.consent.changedAt, detail: current.consent.detail === true };
    // One read of the cache says which runs are already accounted for, so they are not prepared again.
    const cache = await current.store.read();
    const known = id => knownCreate(cache, id);
    const [activity, notes] = await Promise.all([
      !owner ? localActivityMutations(sensitive, undefined, undefined, known) : current.consent ?
        localActivityMutations(sensitive, { accountId: owner, device: current.device, consent: current.consent }, undefined, known) : [],
      localMemoryMutations(sensitive, owner),
    ]);
    if (current !== cloud.session) return;
    await current.store.protect('shared', () => {
      if (current === cloud.session) return queueLocalCreates(current.store, [...activity, ...notes], owner, grant);
    });
    if (current !== cloud.session) return;
    const result = await syncCloud(client, current.store, owner, grant);
    if (owner && result?.expired) return result;
    if (owner && current === cloud.session) cloud.sendWaiting(current, client);
    if (current.base && result) result.pending = (await current.store.read()).pending.length;
    // Model keys sync for Google accounts. A failure here must not hold up saved work; only a lost session matters.
    if (current.base && current === cloud.session) {
      // Switched off, syncConnections must not run at all: it could take the service's answer for a removal.
      // Not known (the question failed): it does not run either, and the round says keys are not in sync yet.
      const synced = keys === null ? 'failed' : !keys ? 'off' : await syncConnections(client, current.accountId).catch(error => {
        if (endsSession(error) || error.code === 'sync_paused' || error.code === 'subscription_ended') throw error;
        // Switched off in the account since this round asked.
        return error.code === 'connections_sync_off' ? 'off' : 'failed';
      });
      if (result) result.connections = typeof synced === 'string' ? synced : synced ? 'synced' : 'other';
      if (synced === 'failed' && current === cloud.session) cloud.retryTimer = setTimeout(sync, 30000);
    }
    return result;
  }

  async function discardActivity(current, pending) {
    if (current !== cloud.session) return;
    await current.store.protect('shared', () => {
      if (current === cloud.session) return discardCreate(current.store, pending);
    });
    if (current === cloud.session) await cloud.refresh();
  }
  onView('history', () => { cloud.attempt(cloud.refresh); sync(); });
  window.addEventListener('focus', () => { cloud.attempt(cloud.refresh); sync(); });
  setInterval(syncShared, 30000);
}
