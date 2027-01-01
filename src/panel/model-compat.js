// Only explicit, pre-stream request rejections can change the wire format.
// Provider text is untrusted. Never copy it into a request, UI or storage.
import { read, store } from './store.js';

const responses = 'openai-responses';
const completions = 'openai-completions';
const known = new Set([responses, completions, 'anthropic-messages', 'google-generative-ai']);
const unsupported = new Set(['unsupported_parameter', 'unsupported_value']);
const memory = 'modelCompatibility';
const week = 7 * 86400000;

function correction(api, error, data) {
  if (!error || typeof error.param !== 'string') return;
  const { code, param } = error;
  if (unsupported.has(code)) {
    if (param === 'temperature') return 'temperature';
    if (api === 'google-generative-ai' && param === 'generationConfig.temperature') return 'temperature';
    if (api === completions) {
      if (param === 'max_tokens') return 'completionLimit';
      if (param === 'max_completion_tokens') return 'tokenLimit';
      if (param === 'reasoning_effort') return 'effort';
      const match = /^tools\[(\d+)\]\.function\.strict$/.exec(param);
      if (match && data.tools?.[match[1]]?.function?.strict === false) return 'omitStrict';
    }
    if (api === responses && param === 'reasoning.effort') return 'effort';
  }
  if (api !== responses || !(unsupported.has(code) || code === 'invalid_function_parameters')) return;
  const match = /^input\[0\]\.tools(?:\[(\d+)\](?:\.(strict|parameters)(?:\..+)?)?)?$/.exec(param);
  if (!match) return;
  const tool = data.input?.[0]?.tools?.[match[1]];
  if (match[1] !== undefined && tool?.type !== 'function') return;
  if (match[2] === 'strict') return unsupported.has(code) && tool.strict === false ? 'omitStrict' : undefined;
  // Older adapters omitted strict. Otherwise try the equivalent top-level
  // declaration. Never flatten a history of changing tool sets.
  return code === 'invalid_function_parameters' && tool && !('strict' in tool) ? 'explicitStrict' : 'topLevel';
}

function apply(api, rule, data) {
  if (!data || typeof data !== 'object') return false;
  if (rule === 'temperature') {
    const options = api === 'google-generative-ai' ? data.generationConfig : data;
    return typeof options?.temperature === 'number' && delete options.temperature;
  }
  if (api === completions) {
    if (rule === 'completionLimit' || rule === 'tokenLimit') {
      const [from, to] = rule === 'completionLimit' ? ['max_tokens', 'max_completion_tokens'] : ['max_completion_tokens', 'max_tokens'];
      if (!Number.isSafeInteger(data[from]) || data[from] <= 0 || to in data) return false;
      data[to] = data[from];
      return delete data[from];
    }
    if (rule === 'effort') return data.reasoning_effort === 'none' && delete data.reasoning_effort;
  }
  if (api === responses && rule === 'effort' && data.reasoning?.effort === 'none') {
    delete data.reasoning.effort;
    if (!Object.keys(data.reasoning).length) delete data.reasoning;
    return true;
  }
  if (api !== completions && api !== responses) return false;
  const group = api === responses ? data.input?.[0] : data;
  if (api === responses && (!Array.isArray(data.input) || group?.type !== 'additional_tools' ||
      data.tools !== undefined || data.input.slice(1).some(item => item?.type === 'additional_tools'))) return false;
  if (!Array.isArray(group.tools) || !group.tools.length || !group.tools.every(t => t?.type === 'function')) return false;
  if (rule === 'topLevel' && api === responses) {
    data.tools = data.input.shift().tools;
    return true;
  }
  const functions = group.tools.map(t => api === completions ? t.function : t);
  if (rule === 'omitStrict' && functions.every(f => f?.strict === false)) {
    for (const f of functions) delete f.strict;
    return true;
  }
  if (rule === 'explicitStrict' && api === responses && functions.every(f => !('strict' in f))) {
    for (const f of functions) f.strict = false;
    return true;
  }
  return false;
}

// Cache format names only. The local provider ID separates accounts, and
// hashing keeps endpoint URLs and model names out of plaintext storage.
async function scope({ providerId, api, baseUrl, modelId }) {
  if (!providerId || !globalThis.chrome?.storage?.local) return;
  const bytes = new TextEncoder().encode(JSON.stringify([providerId, api, baseUrl, modelId]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
}

async function remember(id, rule) {
  if (!id) return;
  await navigator.locks.request('harness203:compatibility', async () => {
    const entries = (await read(memory, [])).filter(e => e.id !== id && e.until > Date.now());
    if (rule) entries.unshift({ id, rule, until: Date.now() + week });
    await store.set({ [memory]: entries.slice(0, 64) });
  }).catch(() => {}); // Storage failure must never replay a completed request.
}

export function compatibleFetch(profile, send) {
  const { api } = profile;
  let key;
  return async (input, init, onBody) => {
    if (!known.has(api) || init?.method !== 'POST' || typeof init.body !== 'string') return send(input, init);
    const id = await (key ??= scope(profile).catch(() => undefined));
    const saved = id && await read(memory, [])
      .then(entries => entries.find(e => e.id === id && e.until > Date.now())?.rule)
      .catch(() => undefined);
    const parse = () => {
      try { return JSON.parse(init.body); } catch { return null; }
    };
    const data = saved && parse();
    const cached = saved && apply(api, saved, data);
    const post = body => {
      init.signal?.throwIfAborted();
      onBody?.(body);
      return send(input, { ...init, body });
    };
    const sent = cached ? JSON.stringify(data) : init.body;
    const first = await post(sent);
    if (first.status !== 400 || init.signal?.aborted) return first;
    const failure = await first.clone().json().catch(() => null);
    const rejected = data || parse();
    if (!rejected) return first;
    const error = failure?.error ?? failure;
    const rule = correction(api, error, rejected);
    // The endpoint may now prefer the original format. Undo a rejected
    // cached change without sending the same request twice.
    const restore = cached && saved === 'topLevel' && unsupported.has(error?.code) && error.param === 'tools';
    if (!restore && (!rule || !apply(api, rule, rejected))) return first;
    const next = restore ? init.body : JSON.stringify(rejected);
    if (next === sent) return first;
    // A different rejected field says nothing about a working cached format.
    const reversed = (saved === 'tokenLimit' && rule === 'completionLimit') ||
      (saved === 'completionLimit' && rule === 'tokenLimit') ||
      (saved === 'omitStrict' && rule === 'explicitStrict') ||
      (saved === 'explicitStrict' && rule === 'omitStrict');
    if (restore || (cached && reversed)) await remember(id, null);
    const retry = await post(next);
    if (retry.ok && !cached) await remember(id, rule);
    return retry;
  };
}
