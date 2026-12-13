// OAuth is available only for fixed library entries. Never follow discovery links
// or accept a token endpoint from a server, pasted setup, or callback.
import { apps, NOTION_HOSTED } from './integrations.js';
import { read, store } from './store.js';
import { requestCode } from './pkce.js';

const resource = (app) => app.oauth.resource ?? app.url;
const endpoint = (app, path) => new URL(path, app.oauth.issuer ?? app.url);
const key = (id) => 'mcpAuth:' + id;

async function post(url, data, json = false) {
  const res = await fetch(url, {
    method: 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
    ...(json ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : { body: new URLSearchParams(data) }),
  });
  if (!res.ok) throw new Error('Sign-in failed.');
  return res.json();
}

async function exchange(app, client, grant) {
  const data = await post(endpoint(app, app.oauth.token ?? '/token'), { client_id: client, resource: resource(app), ...grant });
  if (!data.access_token || data.token_type?.toLowerCase() !== 'bearer') throw new Error('Invalid token response.');
  return {
    client, url: app.url, access: data.access_token, refresh: data.refresh_token || grant.refresh_token || '',
    expires: data.expires_in == null ? null : Date.now() + Number(data.expires_in) * 1000,
  };
}

export const googleClient = () => chrome.runtime.getManifest().oauth2?.client_id;

// Chrome owns the token cache. Access from startup and tool execution must
// never open a consent window or fall back to the other Workspace service.
async function googleToken(app, interactive) {
  const scope = app.oauth.scope;
  const { token, grantedScopes } = await chrome.identity.getAuthToken({ interactive, scopes: [scope] });
  if (!token || (grantedScopes && !grantedScopes.includes(scope))) throw new Error('Google access was not granted.');
  return token;
}

export async function signIn(app, signal) {
  if (app.oauth.google) {
    const client = googleClient();
    if (!client) throw new Error('Missing Google client ID.');
    signal.throwIfAborted();
    await googleToken(app, true);
    signal.throwIfAborted();
    return { url: app.url, client, google: true };
  }
  const redirect = chrome.identity.getRedirectURL('mcp/' + app.name);
  const { scope, register, authorize, issuer } = app.oauth;
  const registration = await post(endpoint(app, register ?? '/register'), {
    client_name: 'Harness203', redirect_uris: [redirect], token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], ...(scope && { scope }),
  }, true);
  const client = registration.client_id;
  if (!client || registration.client_secret) throw new Error('Public client registration failed.');
  const url = endpoint(app, authorize ?? '/authorize');
  url.search = new URLSearchParams({
    response_type: 'code', client_id: client, redirect_uri: redirect, resource: resource(app), ...(scope && { scope }),
  });
  const grant = await requestCode(url, redirect, issuer ?? new URL(app.url).origin, signal);
  return exchange(app, client, { grant_type: 'authorization_code', ...grant, redirect_uri: redirect });
}

export const authEntry = (id, credentials) => ({ [key(id)]: credentials });

// Refresh tokens can rotate. Serialize refresh and disconnect across panels.
export function accessToken({ id, url }) {
  return navigator.locks.request(key(id), async () => {
    // Keep working older Notion sessions refreshable without offering new sign-ins.
    const app = url === NOTION_HOSTED
      ? { url, oauth: { resource: 'https://mcp.notion.com' } }
      : apps.find((a) => a.oauth && a.url === url);
    const saved = await read(key(id));
    if (app?.oauth.google) {
      if (saved?.google && saved.url === url && saved.client && saved.client === googleClient()) {
        try {
          return await googleToken(app, false);
        } catch { /* A fresh consent requires a click in Tools. */ }
      }
    } else if (app && saved?.url === url) {
      if (saved.expires === null || saved.expires > Date.now() + 30000) return saved.access;
      if (saved.refresh) {
        try {
          const fresh = await exchange(app, saved.client, { grant_type: 'refresh_token', refresh_token: saved.refresh });
          await store.set(authEntry(id, fresh));
          return fresh.access;
        } catch { /* Never relay the authorization server's response. */ }
      }
    }
    throw Object.assign(new Error('Sign in again in Tools.'), { status: 401 });
  });
}

export async function clearRejectedToken(url, token) {
  if (token && apps.some((a) => a.url === url && a.oauth?.google)) {
    await chrome.identity.removeCachedAuthToken({ token }).catch(() => {});
  }
}

export const forgetAuth = (id, { keepGoogleToken = false } = {}) => navigator.locks.request(key(id), async () => {
  const saved = await read(key(id));
  await store.remove(key(id));
  if (!keepGoogleToken && saved?.google && saved.client === googleClient()) {
    const app = apps.find((a) => a.oauth?.google && a.url === saved.url);
    if (app) {
      const token = await googleToken(app, false).catch(() => null);
      await clearRejectedToken(app.url, token);
    }
  }
});
