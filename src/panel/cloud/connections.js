// Keeps this browser's model providers, keys included, in step with the signed-in Google account.
// A ChatGPT subscription is never sent: its credentials belong to chatgpt-auth.js and stay on this device.
import { store } from '../store.js';

const text = value => typeof value === 'string' && value.length <= 4000;
// The account's copy is checked field by field before any of it is used here.
function clean(p) {
  if (!p || !text(p.id) || !text(p.name) || !text(p.api) || !text(p.baseUrl) || p.auth === 'chatgpt' ||
      !Array.isArray(p.models) || p.models.length > 500 || !p.models.every(text)) return null;
  return { id: p.id, name: p.name, api: p.api, baseUrl: p.baseUrl, apiKey: text(p.apiKey) ? p.apiKey : '',
    ...(text(p.auth) && { auth: p.auth }), models: p.models };
}

// `seen` is what this browser last agreed with the account: its revision and the provider ids at that time.
// A newer account copy wins and removes what another browser removed; providers added here since are kept.
export function mergeProviders(local, remote, seen) {
  if (remote.revision <= seen.revision) return local;
  const theirs = remote.providers.map(clean).filter(Boolean), ids = new Set(theirs.map(p => p.id));
  return [...theirs, ...local.filter(p => !ids.has(p.id) && !seen.ids.includes(p.id))];
}

// ponytail: whole-list, last-writer-wins. Two browsers editing the same provider at once keep the later save.
// Move to per-provider revisions if that ever loses someone's edit.
export async function syncConnections(client, account) {
  const saved = await store.get(['providers', 'cloudConnections']);
  const all = saved.providers ?? [], plan = all.filter(p => p.auth === 'chatgpt');
  const local = all.filter(p => p.auth !== 'chatgpt').map(clean).filter(Boolean);
  const seen = saved.cloudConnections?.account === account ? saved.cloudConnections : { revision: 0, ids: [] };
  const remote = await client.connections();
  const next = mergeProviders(local, remote, seen);
  let revision = remote.revision;
  if (JSON.stringify(next) !== JSON.stringify(remote.providers) && (next.length || revision)) {
    ({ revision } = await client.saveConnections({ revision: revision + 1, providers: next }));
  }
  const patch = { cloudConnections: { account, revision, ids: next.map(p => p.id) } };
  if (JSON.stringify(next) !== JSON.stringify(local)) patch.providers = [...plan, ...next];
  if (patch.providers || JSON.stringify(patch.cloudConnections) !== JSON.stringify(saved.cloudConnections)) await store.set(patch);
}
