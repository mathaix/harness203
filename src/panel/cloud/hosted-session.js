// The Google account session, kept for the whole browser profile: sign in once and every panel, and Chrome
// after a restart, is signed in. It lives in extension storage, which pages cannot read, like the model keys.
// The service gives a bearer a limited life and swaps it for a new one on renewal, for up to 30 days.
// Every change to the saved session happens under one lock, so a renewal can never undo a sign-out.
import { store } from '../store.js';
import { hosted } from './client.js';

// Renew daily or five minutes before expiry. Once due, retry from one to fifteen minutes apart.
// Waking at expiry lets renewSession notice that the saved session has ended.
export function renewalDelay(expiresAt, renewedAt, failures = 0, now = Date.now()) {
  const remaining = expiresAt - now;
  const delay = failures ? Math.min(remaining, 60_000 * Math.min(15, 2 ** (failures - 1))) :
    Math.min(remaining - 5 * 60_000, renewedAt + 24 * 3_600_000 - now);
  return Math.max(1000, delay);
}

const locked = run => navigator.locks.request('harness203-cloud-session', run);
async function read() {
  const { cloudSession: saved } = await store.get('cloudSession');
  return saved && typeof saved.token === 'string' && saved.expiresAt > Date.now() ? saved : null;
}

export const savedSession = read;
// The account is saved with the bearer, so a panel never takes a session that belongs to a different account.
// The address is kept only to show who is signed in while the service cannot be reached.
export const saveSession = (token, expiresAt, accountId, email) =>
  locked(() => store.set({ cloudSession: { token, expiresAt, accountId, renewedAt: Date.now(), ...(email && { email }) } }));
// Removes the saved session only if it is still the one meant: this account's, or exactly this bearer. A
// panel letting go of an old session must not remove a newer one. Returns the bearer removed, so signing
// out ends the newest one at the service too.
// `signingOut` is for the person's own sign-out, which also lifts a pause on this browser. Another panel may
// already have removed the session by then, so the pause goes even if there is no session left. A session that
// merely ended leaves the pause in place: signing in again must not start sending what was held back.
export const clearSession = ({ accountId, token, signingOut } = {}) => locked(async () => {
  const { cloudSession: saved } = await store.get('cloudSession');
  const another = saved && ((accountId && saved.accountId !== accountId) || (token && saved.token !== token));
  if (another || (!saved && !signingOut)) return null;
  // In one change, so no panel sees sync resume while the session is still there.
  await store.remove(signingOut ? ['cloudSession', 'cloudPaused'] : 'cloudSession');
  return saved?.token ?? null;
});

// A renewal makes the old bearer worthless, so only one panel may do it. A panel that finds another has
// already renewed takes that bearer instead, if it is for the same account.
export const renewSession = (token, accountId, fetcher = globalThis.fetch) => locked(async () => {
  const gone = code => Object.assign(new Error('Sign in again.'), { status: 401, code });
  const saved = await read();
  if (!saved || saved.accountId !== accountId) throw gone();
  if (saved.token !== token) return saved;
  const response = await fetcher(hosted + '/v1/hosted/renew', { method: 'POST', headers: { Authorization: 'Bearer ' + token },
    credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) {
    // The reason matters: a revoked device must also lose what the account shared with it.
    const data = await response.json().catch(() => null);
    throw Object.assign(new Error('Sign in again.'), { status: response.status, code: data?.error?.code });
  }
  const { token: next, expiresAt } = await response.json();
  const renewed = { token: next, expiresAt, accountId, renewedAt: Date.now(), ...(saved.email && { email: saved.email }) };
  await store.set({ cloudSession: renewed });
  return renewed;
});
