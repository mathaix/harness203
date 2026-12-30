import { api as hosted } from './target.js';

const origin = import.meta.cloudHosted ? undefined : 'http://127.0.0.1:8787';

export async function signIn(email, login, create, fetcher = globalThis.fetch) {
  if (import.meta.cloudHosted) throw new Error('Use Google to sign in.');
  const response = await fetcher(origin + (create ? '/v1/register' : '/v1/login'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, login }), credentials: 'omit', redirect: 'error',
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'Wait a minute before signing in again.' :
    response.status === 401 ? 'Check your test account and password.' : 'Test sign-in is unavailable.');
  return (await response.json()).token;
}

export { hosted };
const random = bytes => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const refusals = { choose_account: 'Choose your Google account to continue.', access_denied: 'Sign-in was cancelled.', email_not_verified: 'Google has not verified this email address.',
  not_invited: 'This Google account doesn’t have access yet.' };

// Google sign-in for the extension: Chrome opens the service's start page in its own window and hands back the
// address it returned to. The one-time code in it is worth nothing without the verifier kept here.
// `launch` opens the window (chrome.identity.launchWebAuthFlow) and `redirect` is this extension's return address.
export async function hostedSignIn({ launch, redirect, continued, fetcher = globalThis.fetch }) {
  const verifier = random(48), state = random(24);
  const challenge = btoa(String.fromCharCode(...new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  let back;
  try {
    back = new URL(await launch(hosted + '/v1/hosted/start?' + new URLSearchParams({
      pair: 'continue', redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state })));
  } catch (error) {
    const cancelled = /user (did not approve|cancelled|canceled|closed)/i.test(error?.message);
    throw Object.assign(new Error('Sign-in didn’t finish.'), { code: cancelled ? 'access_denied' : undefined });
  }
  // Check the return is ours before reading anything else from it.
  if (back.origin + back.pathname !== redirect || back.searchParams.get('state') !== state) {
    throw new Error('Sign-in didn’t finish.');
  }
  const refused = back.searchParams.get('error'), code = back.searchParams.get('code');
  if (refused || !code) {
    throw Object.assign(new Error(refusals[refused] ?? 'Sign-in didn’t finish.'), { code: refused });
  }
  const response = await fetcher(hosted + '/v1/hosted/token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, verifier, redirect }), credentials: 'omit', redirect: 'error',
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'Too many attempts. Try again in a minute.' :
    response.status === 503 ? 'Google sign-in is switched off.' : 'Sign-in didn’t finish.');
  const result = await response.json();
  if (back.searchParams.get('continued') === '1') continued?.();
  return result.token;
}

// The service switches some features off for Google accounts. Such a refusal says nothing about the session.
const unavailable = code => /_unavailable$/.test(code ?? '');
// Only these replies mean the session is over and the panel should sign out.
export const endsSession = error => (error.status === 401 || error.status === 403) && !unavailable(error.code);

// `token` may be a function, for a session whose bearer is renewed while the client is in use.
export function cloudClient(token, fetcher = globalThis.fetch, base = origin) {
  if (import.meta.cloudHosted && base !== hosted) throw new Error('Invalid Cloud service.');
  const bearer = typeof token === 'function' ? token : () => token;
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(bearer() ?? '')) throw new Error(import.meta.cloudHosted ? 'Sign in again.' : 'Enter a local test token.');
  const controller = new AbortController();
  const read = async (path, { key, body, file, method = key ? 'POST' : 'GET' } = {}) => {
    const headers = { Authorization: 'Bearer ' + bearer() };
    if (key) headers['Idempotency-Key'] = key;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetcher(base + '/v1' + path, {
      method, headers, body: file ?? JSON.stringify(body),
      credentials: 'omit', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(file ? 120_000 : 8000)]),
    });
    const data = await response.json();
    const code = data?.error?.code, local = base === origin;
    const message = code === 'fresh_session_required' ? (local ? 'Reconnect with a fresh local test token first.' : 'Sign in again first.') :
      code === 'account_changed' ? 'Saved work changed. Refresh and review it before trying again.' :
      unavailable(code) ? 'This is not available for Google accounts yet.' :
      local ? 'The local test service refused the request.' : 'Harness203 Cloud refused the request.';
    if (!response.ok) throw Object.assign(new Error(message), {
      status: response.status, code: data?.error?.code,
    });
    return data;
  };
  return {
    close: () => controller.abort(),
    me: () => read('/me'),
    activityConsent: () => read('/activity-consent'),
    fileConsent: () => read('/file-consent'),
    setFileConsent: body => read('/file-consent', { method: 'PUT', body }),
    // One line of JSON saying what the file is, then the file itself. The same id sent again is the same file.
    uploadFile: ({ id, blob, kind, name, type, url, title, takenAt, historyId, conversationId }) => read('/files/' + encodeURIComponent(id), {
      method: 'PUT', file: new Blob([JSON.stringify({ kind, name, type, url, title, takenAt, historyId, conversationId }) + '\n', blob]) }),
    syncSettings: () => read('/sync-settings'),
    usage: () => read('/usage'),
    changeCap: (cap, capVersion) => read('/usage/cap', { method: 'PUT', body: { cap, capVersion } }),
    simulate: (key, body) => read('/usage/simulate', { key, body }),
    vault: () => read('/vault'),
    writeVault: body => read('/vault', { method: 'POST', body }),
    connections: () => read('/connections'),
    saveConnections: body => read('/connections', { method: 'PUT', body }),
    devices: () => read('/devices'),
    revoke: id => read('/devices/' + encodeURIComponent(id), { method: 'DELETE' }),
    logout: () => read('/logout', { method: 'POST' }),
    exportPage: body => read('/export', { method: 'POST', body }),
    purge: (key, body) => read('/account', { method: 'DELETE', key, body }),
    inventory: (after, watermark) => read('/inventory' + (after ? '?' + new URLSearchParams({ after, watermark }) : '')),
    changes: after => read('/changes?' + new URLSearchParams({ after })),
    mutate: ({ key, body }) => read('/mutations', { key, body }),
    record: async id => {
      const path = '/records/' + encodeURIComponent(id);
      const record = await read(path);
      while (record.kind === 'conversation' && record.nextOffset != null) {
        const page = await read(path + '?offset=' + record.nextOffset);
        if (page.revision !== record.revision || page.id !== id || page.nextOffset != null && page.nextOffset <= record.nextOffset) {
          throw new Error('Chat changed while reading it.');
        }
        record.turns.push(...page.turns);
        record.nextOffset = page.nextOffset;
      }
      return record;
    },
    rows: (id, offset = 0) => read('/tables/' + encodeURIComponent(id) + '/rows?' + new URLSearchParams({ offset })),
  };
}
