import { state } from '../state.js';
import { fileQueue } from './file-queue.js';
import { fileToSend, filesOn, roomFor, sendFiles } from './files.js';

// Snaps and the files harness203 saves, for an account that turned that on: which of them are kept, when they
// are sent, and the switch in the account menu. The switch is the account's own choice, kept by the service,
// so it is the same one the Cloud account page shows and it holds for every signed-in browser.
export function wireFiles(cloud) {
  Object.assign(cloud, { heardFiles, sendWaiting, filesSettled, setFiles, showWaiting });

  // File uploads finish separately from workspace sync. Keep their count visible even when sync is paused.
  function showWaiting(current = cloud.session) {
    if (!current?.base) return;
    fileQueue.count(current.accountId).then(count => {
      if (current === cloud.session) cloud.menu.showFilesWaiting(count);
    }).catch(() => {});
  }

  // A file made during a run waits for the run to end, because a new chat has no place in the account before
  // then. If the panel is closed first, it goes without its chat after this long.
  const HOLD = 10 * 60_000;
  let turn = { files: [], ended: false };

  // The rules are those of a run: nothing while paused, nothing from a chat kept on this device or begun
  // signed out, and what is not taken now is never picked up later.
  state.cloudFiles = apart => {
    const current = cloud.session, answer = current?.fileConsent;
    if (!current?.base || typeof current.device !== 'string' || !filesOn(answer) || cloud.syncPaused() || !state.cloudMemoryOwner(!apart)) return;
    const run = apart ? null : state.trace, mine = turn, chat = apart ? null : cloud.prior?.id ?? null;
    return file => {
      keep(file, current, answer, run, mine, chat).catch(() => cloud.menu.showFilesNote('The last file could not be kept for your account.'));
    };
  };

  async function keep(file, current, answer, run, mine, chat) {
    const made = await fileToSend(file, { accountId: current.accountId, device: current.device, version: answer.changedAt, since: answer.since,
      run: run?.cloud ? run : null }, cloud.secrets());
    if (cloud.session !== current) return;
    if (made.error) return cloud.menu.showFilesNote(made.error);
    if (!roomFor(await fileQueue.list(current.accountId), made)) {
      return cloud.menu.showFilesNote('Too many files are waiting, so the last one was not kept for your account.');
    }
    const queued = await current.store.protect('shared', async () => {
      // A sign-out in a different panel invalidates this store even before its broadcast arrives.
      await current.store.read();
      if (cloud.session !== current || current.fileConsent?.changedAt !== made.version || !filesOn(current.fileConsent)) return false;
      await fileQueue.put({ ...made, conversationId: chat, ...(run && { after: made.takenAt + HOLD }) });
      return true;
    });
    if (!queued) return;
    // A panel signed out while that was being written: nothing of the account stays behind.
    if (cloud.session !== current) return fileQueue.remove(made.id);
    showWaiting(current);
    if (!run) return cloud.sync();
    mine.files.push(made.id);
    if (mine.ended) await release(mine);
  }

  async function release(done) {
    for (const id of done.files.splice(0)) await fileQueue.change(id, { after: 0, ...(done.chat && { conversationId: done.chat }) });
    cloud.sync();
  }

  // The run is over and its chat, if it is saved, has its id.
  function filesSettled() {
    const done = turn;
    turn = { files: [], ended: false };
    Object.assign(done, { ended: true, chat: cloud.prior?.id });
    if (done.files.length) release(done).catch(() => {});
  }

  // What the service answered in a sync round, here or in the panel that leads. Null means it did not say.
  function heardFiles(current, answer) {
    if (cloud.session !== current) return;
    if (Number.isSafeInteger(answer?.changedAt)) {
      if (answer.changedAt < (current.fileRevision ?? current.fileConsent?.changedAt ?? 0)) return;
      current.fileRevision = answer.changedAt;
    }
    current.fileConsent = answer ?? null;
    showWaiting(current);
    if (answer) cloud.menu.showFiles(answer);
  }

  // Beside the sync round, never inside it, so a large file does not hold up saved work. One panel sends at a time.
  function sendWaiting(current, client) {
    const live = () => cloud.session === current;
    navigator.locks.request('harness203-cloud-files:' + current.accountId, { ifAvailable: true }, async lock => {
      if (!lock) return;
      const { full, dropped } = await sendFiles(fileQueue, client, current, current.fileConsent, live);
      if (live()) showWaiting(current);
      if (dropped && live()) cloud.menu.showFilesNote(dropped === 1 ? 'One file could not be saved to your account.' : dropped + ' files could not be saved to your account.');
      if (full && live()) cloud.menu.showFilesNote('Your account’s file storage is full. Delete some files there to save more.');
    }).catch(error => {
      if (!live()) return;
      if (error.code === 'subscription_ended') {
        cloud.endTrial(current);
        current.coordinator.tell({ ok: true, result: { expired: true } });
        return;
      }
      cloud.handleAccessError(current, error);
    });
  }

  // The switch was pressed. Only what the service confirms is shown.
  async function setFiles(on) {
    const current = cloud.session;
    if (!current) return;
    let note = '';
    try {
      const answer = await current.client.setFileConsent({ files: on, ...(on && { seen: current.fileConsent?.changedAt }) });
      if (cloud.session !== current) return;
      heardFiles(current, { ...answer, available: true });
      if (!on && Number.isSafeInteger(answer.changedAt)) await fileQueue.clear(current.accountId, answer.changedAt);
    } catch (error) {
      if (cloud.session !== current || cloud.handleAccessError(current, error)) return;
      note = error.status === 409 ? 'This was changed somewhere else, so nothing was changed here. Check it and try again.' : 'That could not be changed just now. Try again.';
      if (error.status === 409) heardFiles(current, await current.client.fileConsent().catch(() => current.fileConsent));
    }
    if (cloud.session !== current) return;
    showWaiting(current);
    cloud.menu.showFiles(current.fileConsent);
    cloud.menu.showFilesNote(note);
    cloud.sync();
  }
}
