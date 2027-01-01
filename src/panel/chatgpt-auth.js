// Plan credentials reside in macOS Keychain. Only an opaque lookup ID
// and the non-secret provider registration go into extension storage.
import { keychain, receiveCode, SignInError } from './chatgpt-callback.js';
import { prepareCode, random } from './pkce.js';
import { read, store } from './store.js';

const issuer = 'https://auth.openai.com';
const resource = 'https://api.openai.com/v1';
const scope = 'chatgpt.tokens.use.direct';
const dynamic = 'dynamic_agent_client';
const locked = (slot, work) => navigator.locks.request('harness203:chatgpt:' + slot, work);
const safe = { credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' };
const invalid = () => new SignInError('Could not verify this ChatGPT account. Sign in again.');

async function hostId() {
  return navigator.locks.request('harness203:chatgpt-host', async () => {
    const saved = await read('chatgptHost');
    if (saved) return saved;
    const id = 'urn:uuid:' + crypto.randomUUID();
    await store.set({ chatgptHost: id });
    return id;
  });
}

const bytes = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const decode = (value) => JSON.parse(new TextDecoder().decode(bytes(value)));

async function identity(jwt, clientId, nonce, signal) {
  const parts = jwt.split('.');
  if (parts.length !== 3) throw invalid();
  const [header, payload, signature] = parts;
  const { alg, kid } = decode(header);
  if (alg !== 'RS256' || !kid) throw invalid();
  const res = await fetch(issuer + '/.well-known/jwks.json', { ...safe, signal });
  if (!res.ok) throw invalid();
  const jwk = (await res.json()).keys.find(k => k.kid === kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
  if (!jwk) throw invalid();
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signed = new TextEncoder().encode(header + '.' + payload);
  if (!await crypto.subtle.verify(key.algorithm.name, key, bytes(signature), signed)) throw invalid();
  const claims = decode(payload);
  const aud = [claims.aud].flat();
  if (claims.iss !== issuer || !aud.includes(clientId) || ((aud.length > 1 || claims.azp) && claims.azp !== clientId) ||
      !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000 || claims.nonce !== nonce ||
      typeof claims.sub !== 'string' || !claims.sub) throw invalid();
  return claims.sub;
}

async function grant(clientId, fields, signal) {
  const response = await fetch(issuer + '/api/accounts/oauth/token', {
    ...safe, method: 'POST', signal,
    body: new URLSearchParams({ client_id: clientId, resource, ...fields }),
  });
  if (!response.ok) throw new SignInError(`OpenAI rejected the sign-in code (HTTP ${response.status}). Start a new sign-in.`);
  const data = await response.json();
  if (fields.grant_type === 'refresh_token') data.refresh_token ??= fields.refresh_token;
  if (typeof data.access_token !== 'string' || !data.access_token ||
      typeof data.refresh_token !== 'string' || !data.refresh_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw invalid();
  if (fields.grant_type === 'refresh_token' && data.scope != null && !data.scope.split(' ').includes(scope)) throw invalid();
  return { ...data, expires: Date.now() + data.expires_in * 1000 };
}

async function revoke(session) {
  if (!session) return true;
  const body = new URLSearchParams({ client_id: session.clientId, token: session.tokens.refresh_token, token_type_hint: 'refresh_token' });
  for (const wait of [0, 500]) {
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    try {
      const res = await fetch(issuer + '/api/accounts/oauth/revoke', { ...safe, method: 'POST', body, signal: AbortSignal.timeout(5000) });
      if (res.status < 500) return res.status === 200;
    } catch {}
  }
  return false;
}

// Preserve the registration on sign-out, so signing back in uses the
// existing client. A fresh slot on reconnect isolates late requests.
async function forget(slot) {
  if (!slot) return true;
  return locked(slot, async () => {
    const session = await keychain('get', slot);
    if (!session) return true;
    await keychain('delete', slot);
    return revoke(session);
  });
}

export async function disconnect(provider) {
  return locked(provider.id, async () => {
    const done = await forget(provider.slot);
    const providers = await read('providers', []);
    await store.set({ providers: providers.map(p =>
      p.id === provider.id && p.slot === provider.slot ? { ...p, slot: null } : p) });
    return done;
  });
}

function credentials(clientId, { access_token, refresh_token, expires }) {
  return { clientId, tokens: { access_token, refresh_token, expires } };
}

// The callback transport only sees the state, client ID, and one-use code.
// Leave the old account working until the replacement passes every check.
export async function signIn(previous, signal, save) {
  const url = new URL(issuer + '/api/accounts/authorize');
  const nonce = random();
  const { state, verifier } = await prepareCode(url);
  const host = await hostId();
  signal.throwIfAborted();
  const { redirect, code, clientId } = await receiveCode({ state, clientId: previous?.clientId, signal }, async (redirect) => {
    if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/auth\/callback$/.test(redirect)) throw invalid();
    const params = {
      response_type: 'code', client_id: previous?.clientId ?? dynamic, ext_agent_host_id: host,
      redirect_uri: redirect, scope: 'openid profile email offline_access resource.invoke ' + scope,
      resource, nonce, ...(!previous && { agent_name_hint: 'Harness203' }),
    };
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    signal.throwIfAborted();
    return chrome.windows.create({ url: url.href, type: 'popup', width: 540, height: 740 });
  });
  signal.throwIfAborted();
  if (!code || !clientId || clientId === dynamic || (previous && previous.clientId !== clientId)) throw invalid();
  const tokens = await grant(clientId, { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier }, signal);
  const session = credentials(clientId, tokens);
  try {
    if (!tokens.scope?.split(' ').includes(scope)) throw new SignInError('OpenAI did not grant ChatGPT subscription access. Check your plan and workspace permissions.');
    const sub = await identity(tokens.id_token, clientId, nonce, signal);
    if (previous && sub !== previous.subject) throw new SignInError('This is a different ChatGPT account. Reconnect with the original account or add a provider.');
    const res = await fetch(resource + '/models', { ...safe, headers: { Authorization: 'Bearer ' + tokens.access_token }, signal });
    if (!res.ok) throw new SignInError(`Signed in, but OpenAI could not load your models (HTTP ${res.status}). Check plan access and retry.`);
    const catalog = (await res.json()).models.filter(m => m.visibility === 'list' && typeof m.slug === 'string' && m.slug);
    if (!catalog.length) throw new SignInError('OpenAI listed no models for this ChatGPT account. Check plan access and retry.');
    signal.throwIfAborted();
    const id = previous?.id ?? crypto.randomUUID();
    const provider = {
      id, slot: crypto.randomUUID(), name: previous?.name ?? 'ChatGPT subscription', api: 'openai-responses', baseUrl: resource, auth: 'chatgpt',
      subject: sub, clientId, sees: [], models: catalog.map(m => m.slug),
      labels: Object.fromEntries(catalog.map(m => [m.slug, m.display_name || m.slug])),
    };
    await locked(id, async () => {
      if (previous) {
        const saved = (await read('providers', [])).find(p => p.id === id);
        if (!saved || saved.slot !== previous.slot) throw invalid();
      }
      signal.throwIfAborted();
      await keychain('put', provider.slot, session);
      try {
        signal.throwIfAborted();
        await save(provider);
      } catch (error) {
        await keychain('delete', provider.slot);
        throw error;
      }
      if (previous?.slot) void forget(previous.slot).catch(() => {});
    });
  } catch (error) {
    void revoke(session);
    throw error;
  }
}

// All panels read the latest rotation under the same lock. Never refresh
// from a cached tab copy or retry an inference on a different account.
async function access(slot) {
  return locked(slot, async () => {
    const session = await keychain('get', slot);
    if (!session) throw invalid();
    const { clientId, tokens } = session;
    if (tokens.expires >= Date.now() + 60000) return tokens.access_token;
    const next = await grant(clientId, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token }, AbortSignal.timeout(15000));
    await keychain('put', slot, credentials(clientId, next));
    return next.access_token;
  });
}

// Resolve an error position against our outgoing request only. Connected
// servers use a double underscore and can include user-chosen names.
function rejectedTool(param, body) {
  const match = /^(?:input\[(\d+)\]\.)?tools\[(\d+)\](?:\.|$)/.exec(param);
  if (!match || typeof body !== 'string') return '';
  try {
    const payload = JSON.parse(body);
    const item = match[1] === undefined ? payload : payload.input?.[match[1]];
    if (match[1] !== undefined && item?.type !== 'additional_tools') return '';
    const tool = item?.tools?.[match[2]];
    if (tool?.type !== 'function' || typeof tool.name !== 'string') return '';
    if (tool.name.includes('__')) return 'a connected tool';
    if (/^[a-z][a-z0-9_]{0,63}$/.test(tool.name)) return 'the “' + tool.name + '” tool';
  } catch { /* Fall back to a generic message for an unrecognized request. */ }
  return '';
}

// An API message can echo a prompt, an argument or a credential. Use only
// known error categories and field names to select text for the UI and trace.
export async function planError(res, bodySent) {
  if (res.status === 429) return 'ChatGPT subscription limit reached. Check usage in ChatGPT or try later.';
  if ([401, 403].includes(res.status)) return 'Reconnect your ChatGPT subscription in Settings or check workspace access.';
  if (res.status >= 500) return 'ChatGPT is temporarily unavailable. Try again later.';
  const body = await res.json().catch(() => null);
  const error = body?.error ?? body;
  const param = typeof error?.param === 'string' ? error.param : '';
  const detail = typeof error?.message === 'string' ? error.message : '';
  if (error?.code === 'context_length_exceeded' || /context (length|window)|too many tokens/i.test(detail))
    return 'This conversation is too long for the selected model. Start a new chat or attach less content.';
  if (param === 'reasoning.effort' || /reasoning[._ ]effort/i.test(detail))
    return 'This ChatGPT model rejected the reasoning effort. Choose another model or reload the updated extension.';
  if (param === 'model' || error?.code === 'model_not_found')
    return 'This model is unavailable on your ChatGPT subscription. Reconnect to refresh the list or select another model.';
  if (/^(?:tools?|input\[\d+\]\.tools)(?:\[|\.|$)/.test(param) || error?.code === 'invalid_function_parameters' || /tool schema|invalid schema for function/i.test(detail)) {
    const tool = rejectedTool(param, bodySent);
    return 'ChatGPT rejected ' + (tool || 'a tool definition') + '. Try a different model.';
  }
  if (param === 'input' || param.startsWith('input['))
    return 'ChatGPT rejected a conversation item. Start a new chat and try again.';
  return 'ChatGPT rejected the request. Try a new chat or select a different model.';
}

// Replace Pi's non-secret placeholder only on this single fixed endpoint.
// Error bodies are untrusted and must never end up in a trace.
export async function request(slot, input, init, send = fetch) {
  const url = input instanceof Request ? input.url : String(input);
  if (url !== resource + '/responses' || init?.method !== 'POST') throw invalid();
  const apiKey = await access(slot).catch(() => null);
  if (!apiKey) return new Response('Reconnect ChatGPT in Settings or check your Mac keychain.', { status: 401 });
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + apiKey);
  // The transport may have moved a tool group before the final response.
  let bodySent = init.body;
  const res = await send(url, { ...init, ...safe, headers }, body => { bodySent = body; });
  if (res.ok) return res;
  return new Response(await planError(res, bodySent), { status: res.status });
}
