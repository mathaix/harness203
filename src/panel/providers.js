// Providers: where models come from. A provider is one account or app
// ({ id, name, api, baseUrl, apiKey, models }) and can offer many models.
// The model in use is { providerId, modelId }. A provider's models are the full
// list it reports, fetched for the user, so nobody has to type model names.

import { uid } from '../lib.js';
import { requestCode } from './pkce.js';

export const GEMINI = {
  key: 'gemini', name: 'Google Gemini', label: 'Google Gemini', api: 'google-generative-ai',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta', models: [], needsKey: true, fixedEndpoint: true,
  keyHint: 'Your Google AI Studio key', keyUrl: 'https://aistudio.google.com/apikey',
  keyLabel: 'Get a Google AI Studio key', keyNote: 'API usage draws on your Google project’s quota or billing.',
};

export const CHATGPT = {
  key: 'chatgpt', label: 'ChatGPT subscription', name: 'ChatGPT subscription', api: 'openai-responses',
  baseUrl: 'https://api.openai.com/v1', models: [], fixedEndpoint: true,
};

// The helper on this Mac talks to Devin. The panel never fetches this address.
export const DEVIN = {
  key: 'devin', label: 'Devin subscription', name: 'Devin subscription', api: 'devin-acp',
  baseUrl: 'https://app.devin.ai', models: [], fixedEndpoint: true,
};

// A plan the user signed in to, as opposed to a key billed per request.
export const isPlan = (p) => p?.auth === 'chatgpt' || p?.auth === 'devin';

export const PROVIDER_PRESETS = [
  {
    key: 'anthropic',
    label: 'Anthropic (Claude)',
    name: 'Anthropic',
    api: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com',
    needsKey: true,
    keyHint: 'Your Anthropic API key',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    models: ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  { key: 'openai', label: 'OpenAI', name: 'OpenAI', api: 'openai-completions', baseUrl: 'https://api.openai.com/v1', needsKey: true, keyHint: 'Your OpenAI API key', keyUrl: 'https://platform.openai.com/api-keys', models: [] },
  ...(import.meta.chatGPT ? [CHATGPT] : []),
  ...(import.meta.devin ? [DEVIN] : []),
  GEMINI,
  { key: 'openrouter', label: 'OpenRouter', name: 'OpenRouter', api: 'openai-completions', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true, keyHint: 'Your OpenRouter API key', keyUrl: 'https://openrouter.ai/keys', models: ['openrouter/auto'] },
  { key: 'ollama', label: 'Local model', name: 'Ollama', api: 'openai-completions', baseUrl: 'http://localhost:11434/v1', needsKey: false, keyHint: 'Optional for local servers', models: [] },
  { key: 'custom', label: 'Custom endpoint', name: '', api: 'openai-completions', baseUrl: '', needsKey: false, keyHint: 'If the service needs one', models: [] },
];

// These are presets, not probes. Only contact the server the user selects.
export const LOCAL_SERVERS = [
  PROVIDER_PRESETS.find((p) => p.key === 'ollama'),
  { name: 'LM Studio', baseUrl: 'http://localhost:1234/v1' },
  { name: 'llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1' },
];

const trimUrl = (u) => String(u || '').trim().replace(/\/+$/, '');

// Display names are editable. Only a known endpoint gets server-specific help.
export function localServerFor({ api, baseUrl }) {
  if (api !== 'openai-completions') return;
  const address = trimUrl(baseUrl);
  return LOCAL_SERVERS.find((server) => server.baseUrl === address);
}

// OpenRouter's router: it chooses a model for each request.
const AUTO = 'openrouter/auto';

export const OPENROUTER = PROVIDER_PRESETS.find((p) => p.key === 'openrouter');

// OpenRouter issues a user-controlled API key. Neither the exchange nor
// model discovery may use an address from the editable provider form.
export async function connectOpenRouter(signal) {
  const redirect = chrome.identity.getRedirectURL('provider/openrouter');
  const url = new URL('https://openrouter.ai/auth');
  url.search = new URLSearchParams({ callback_url: redirect, key_label: 'Harness203' });
  const grant = await requestCode(url, redirect, url.origin, signal);
  const res = await fetch(OPENROUTER.baseUrl + '/auth/keys', {
    method: 'POST', redirect: 'error', credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...grant, code_challenge_method: 'S256' }),
  });
  if (!res.ok) throw new Error('OpenRouter could not create a key.');
  const { key } = await res.json();
  if (typeof key !== 'string' || !key.trim()) throw new Error('OpenRouter did not return a key.');
  signal.throwIfAborted();
  const { name, api, baseUrl } = OPENROUTER;
  const provider = { name, api, baseUrl, apiKey: key.trim(), auth: 'openrouter', models: [AUTO] };
  // The key is valid even if the optional model catalog is unavailable.
  try {
    const { ids, sees } = await listModels(provider, signal);
    provider.models = [...new Set([AUTO, ...ids])];
    if (sees) provider.sees = sees;
  } catch { /* Auto works without the catalog. Edit can refresh the list. */ }
  signal.throwIfAborted();
  return provider;
}

// What a model is called in the chat box and menus, and a line about it if it needs one.
export const modelLabel = (id) => (id === AUTO ? 'Auto' : id);
export const modelHint = (id) => (id === AUTO ? 'Picks a suitable model for each request' : '');

// Names that are not for chatting: a provider's list also holds speech, image and search models.
const NOT_CHAT = /embed|whisper|tts|dall-e|image|audio|moderation|realtime|transcri|rerank|babbage|davinci|guard/i;

// The model a provider starts on, from the list it reported.
export function pickStart({ api, baseUrl }, models) {
  if (/^https?:\/\/([^/]+\.)?openrouter\.ai(\/|$)/.test(trimUrl(baseUrl))) return AUTO;
  if (!models.length) return '';
  if (api === 'anthropic-messages') {
    const known = PROVIDER_PRESETS.find((p) => p.key === 'anthropic').models.find((m) => models.includes(m));
    if (known) return known;
  }
  return models.find((m) => !NOT_CHAT.test(m)) ?? models[0];
}

// Whether a model can be shown pictures. A provider that says which of its models can
// (OpenRouter does) is believed; otherwise it is judged from who the provider is.
export function readsPictures({ api, baseUrl, modelId, sees }) {
  if (Array.isArray(sees)) return sees.includes(modelId);
  if (modelId === AUTO) return true;
  if (api === 'anthropic-messages') return true;
  if (/^https:\/\/api\.openai\.com(\/|$)/.test(trimUrl(baseUrl))) return /^(gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|chatgpt-4o|o[134](-|$))/.test(modelId);
  return false;
}

// Leave out specialist endpoints that cannot run a normal browser tool turn.
function geminiChatModel(model) {
  const id = model.name?.replace(/^models\//, '');
  if (!model.supportedGenerationMethods?.includes('generateContent') || !/^gemini-[\w.-]+$/.test(id)) return;
  if (/(?:^|-)(?:live|tts|audio|image|embedding|robotics|computer-use|deep-research|translate|aqa|nano-banana)(?:-|$)/.test(id)) return;
  return id;
}

// Only return our own messages. A provider error body can echo request details.
export function geminiError(status) {
  if ([400, 401, 403].includes(status)) return 'Check your Google AI Studio key and whether the Gemini API is enabled for its project.';
  if (status === 429) return 'Gemini reached a usage limit. Wait and try again or check your quota in Google AI Studio.';
  if (status === 404) return 'Gemini could not find this model. Refresh the list and choose another model.';
  return 'Gemini could not complete the request. Try again later.';
}

// Ask a provider which models it offers: { ids, sees }. `sees` lists the ones that can
// read pictures, when the provider says; otherwise it is left out.
export async function listModels({ api, baseUrl, apiKey, auth }, signal) {
  const base = trimUrl(baseUrl);
  if (!base) throw new Error('Enter the address first.');
  const gemini = api === GEMINI.api;
  let url;
  let headers;
  if (gemini) {
    if (base !== GEMINI.baseUrl || !apiKey) throw new Error('Enter a Google AI Studio key for Gemini.');
    url = base + '/models';
    headers = { 'x-goog-api-key': apiKey };
  } else if (api === 'anthropic-messages') {
    url = base.replace(/\/v1$/, '') + '/v1/models?limit=100';
    headers = { 'x-api-key': apiKey || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  } else {
    url = base + '/models';
    headers = apiKey ? { authorization: `Bearer ${apiKey}` } : {};
  }
  const ids = [];
  const sees = [];
  let told = false; // whether the provider says what each model can take in
  // A provider may hand its list over a page at a time; keep asking until it is all here.
  for (let page = 0, after = ''; page < 20; page++) {
    let res;
    try {
      const timeout = AbortSignal.timeout(15000);
      const next = new URL(url);
      if (after) next.searchParams.set(gemini ? 'pageToken' : 'after_id', after);
      res = await fetch(next.href, {
        headers, credentials: 'omit', redirect: gemini || auth === 'openrouter' ? 'error' : 'follow',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (e) {
      throw new Error(`Could not reach ${base}: ${e?.message || e}`, { cause: e });
    }
    if (!res.ok && gemini) throw new Error(geminiError(res.status));
    if (!res.ok) throw new Error(`${res.status} ${res.statusText || ''}`.trim() + (res.status === 401 ? ': the key was not accepted.' : ''));
    const body = await res.json();
    const list = Array.isArray(body) ? body : body.data ?? body.models ?? [];
    for (const m of list) {
      const id = gemini ? geminiChatModel(m) : typeof m === 'string' ? m : m.id ?? m.name;
      if (!id) continue;
      ids.push(id);
      const takes = gemini ? m.inputModalities ?? ['IMAGE'] : m?.architecture?.input_modalities;
      if (Array.isArray(takes)) told = true;
      if (takes?.includes?.(gemini ? 'IMAGE' : 'image')) sees.push(id);
    }
    const token = gemini ? body.nextPageToken : body.has_more && body.last_id;
    if (!token || token === after) break;
    after = token;
  }
  if (gemini && !ids.length) throw new Error('No Gemini chat models were available. Check model access in Google AI Studio, then refresh.');
  return { ids: [...new Set(ids)], ...(told ? { sees: [...new Set(sees)] } : {}) };
}

// Earlier versions saved one "profile" per model. Group them into providers.
export function migrateProfiles(profiles, activeProfileId) {
  const providers = [];
  let active = null;
  for (const p of profiles ?? []) {
    const baseUrl = trimUrl(p.baseUrl);
    let prov = providers.find((x) => x.api === p.api && x.baseUrl === baseUrl && x.apiKey === (p.apiKey || ''));
    if (!prov) providers.push((prov = { id: uid(), name: p.name || 'Provider', api: p.api || 'openai-completions', baseUrl, apiKey: p.apiKey || '', models: [] }));
    if (p.modelId && !prov.models.includes(p.modelId)) prov.models.push(p.modelId);
    if (p.id === activeProfileId && p.modelId) active = { providerId: prov.id, modelId: p.modelId };
  }
  return { providers, active };
}

// The model to use: the saved choice if it still exists, else the first one there is.
export function resolveActive(providers, active) {
  const chosen = providers.find((p) => p.id === active?.providerId);
  if (chosen?.models.includes(active.modelId)) return { provider: chosen, modelId: active.modelId };
  // Removing or losing an active plan must not switch to separately billed usage.
  if (active?.plan || isPlan(chosen)) return null;
  const first = providers.find((p) => p.models.length);
  return first ? { provider: first, modelId: first.models[0] } : null;
}
