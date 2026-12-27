// The Google account session, kept for the whole browser profile: sign in once and every panel, and Chrome
// after a restart, is signed in. It lives in extension storage, which pages cannot read, like the model keys.
// The service gives a bearer one hour and swaps it for a new one on renewal, for up to 30 days.
import { store } from '../store.js';
import { hosted } from './client.js';

export async function savedSession() {
  const { cloudSession: saved } = await store.get('cloudSession');
  return saved && typeof saved.token === 'string' && saved.expiresAt > Date.now() ? saved : null;
}
export const saveSession = (token, expiresAt) => store.set({ cloudSession: { token, expiresAt } });
export const clearSession = () => store.remove('cloudSession');

// A renewal makes the old bearer worthless, so only one panel may do it. A panel that finds another has
// already renewed takes that bearer instead.
export const renewSession = (token, fetcher = globalThis.fetch) => navigator.locks.request('harness203-cloud-session', async () => {
  const saved = await savedSession();
  if (!saved) throw Object.assign(new Error('Sign in again.'), { status: 401 });
  if (saved.token !== token) return saved;
  const response = await fetcher(hosted + '/v1/hosted/renew', { method: 'POST', headers: { Authorization: 'Bearer ' + token },
    credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Object.assign(new Error('Sign in again.'), { status: response.status });
  const { token: next, expiresAt } = await response.json();
  await saveSession(next, expiresAt);
  return { token: next, expiresAt };
});
