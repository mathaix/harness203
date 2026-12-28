// "Pause sync on this browser": one switch for the whole browser profile. It is kept in extension storage
// beside the session, so it survives a restart and every open panel hears a change to it at the same moment.
import { store } from '../store.js';

export const savedPause = async () => (await store.get('cloudPaused')).cloudPaused === true;
export const savePause = on => on ? store.set({ cloudPaused: true }) : store.remove('cloudPaused');

// The client a sync round uses. Once sync is paused it refuses before anything is sent, so a round already
// under way stops at its next request and what was waiting stays in the queue. Signing in and out, renewing
// the session and listing devices use the plain client and keep working.
export const pausable = (client, paused) => new Proxy(client, { get: (target, name) => (...args) => {
  if (paused()) throw Object.assign(new Error('Sync is paused on this browser.'), { code: 'sync_paused' });
  return target[name](...args);
} });
