import { onView, showView } from '../views.js';
import { endsSession } from './client.js';
import { syncConnections } from './connections.js';
import { localMemoryMutations } from './memory.js';
import { localActivityMutations } from './activity.js';
import { discardCreate, knownCreate, queueCloud, queueLocalCreates, syncCloud } from './sync.js';

// When the panel syncs with Harness203 Cloud, and what it says about it. One panel leads for each account
// (coordinator.js); the round itself is in sync.js. Nothing here decides what may be uploaded: activity.js,
// memory.js and the service do.
export function wireSync(cloud) {
  Object.assign(cloud, { sync, syncShared, syncNow, heardSync, queue, discardActivity });

  cloud.failures = 0;
  // A model key added, changed or removed in Settings goes to the account straight away.
  chrome.storage.onChanged.addListener(changes => { if ((changes.providers || changes.servers) && cloud.session?.base) syncShared(); });

  // What a round did, shown the same way in the panel that ran it and in the panels that heard about it.
  function showSync(current, result) {
    cloud.notice.textContent = result.expired ? 'Test subscription ended. Pending saves stay on this device until renewal.' :
      // Said separately, so a failure here is never hidden behind saved work that did sync.
      result.connections === 'failed' ? 'Saved work is in sync. Model keys and tool servers are not yet: trying again.' :
      result.connections === 'other' ? 'Saved work is in sync. Model keys follow the account signed in most recently in this browser.' : cloud.destination();
    if (current.base) {
      if (result.connections === 'synced') cloud.menu.connected();
      const problem = result.expired || result.pending || result.connections !== 'synced';
      const stamp = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      cloud.menu.showStatus(result.pending ? 'Some changes need review in Saved work.' :
        problem ? cloud.notice.textContent : 'Synced at ' + stamp, !!problem);
    }
  }
  function showOffline(current) {
    cloud.notice.textContent = (current.base ? 'Harness203 Cloud staging' : 'Local test service') + ' unavailable. Changes stay on this device until they sync.';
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
    if (!current) return;
    if (current.coordinator.leads()) syncNow(current);
    else current.coordinator.request();
  }

  function syncNow(current) {
    if (cloud.session !== current) return;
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
      outcome = { ok: false };
      if (cloud.session !== current) return;
      if (!cloud.handleAccessError(current, error)) {
        showOffline(current);
        cloud.retryTimer = setTimeout(sync, Math.min(30000, 1000 * 2 ** cloud.failures++) + Math.random() * 500);
      }
    }).finally(() => {
      current.syncing = false;
      if (cloud.session === current) {
        // The agreement travels with the outcome, so a run started in another panel is stamped the same way.
        current.coordinator.tell({ ...outcome, consent: current.consent ?? null });
        cloud.attempt(cloud.refresh);
        if (current.queued) { current.queued = false; sync(); }
      }
    });
  }

  // In a panel that does not lead: what the leading panel's round did.
  function heardSync(current, { ok, result, consent }) {
    if (cloud.session !== current) return;
    current.consent = consent ?? null;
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
    const sensitive = cloud.secrets();
    const owner = current.base ? current.accountId : undefined;
    // What this Google account has agreed to upload from runs, asked again on every round. Anything but a
    // clear yes from the service is a no: an error, an older service, or uploads switched off there.
    const answer = owner ? await current.client.activityConsent().catch(error => {
      if (endsSession(error)) throw error;
      return null;
    }) : null;
    if (current !== cloud.session) return;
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
    const result = await syncCloud(current.client, current.store, owner, grant);
    if (current.base && result) result.pending = (await current.store.read()).pending.length;
    // Model keys sync for Google accounts. A failure here must not hold up saved work; only a lost session matters.
    if (current.base && current === cloud.session) {
      const synced = await syncConnections(current.client, current.accountId).catch(error => {
        if (endsSession(error)) throw error;
        return 'failed';
      });
      if (result) result.connections = synced === 'failed' ? 'failed' : synced ? 'synced' : 'other';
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
