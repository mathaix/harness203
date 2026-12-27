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

// Keys that were in step with another account belong to it. They leave this browser when a different account
// signs in, and are never sent to that account. Keys only ever entered here stay and go with the new account.
export function ownedBy(providers, marker, account) {
  const theirs = marker && marker.account !== account ? new Set(marker.ids) : new Set();
  const kept = providers.filter(p => !theirs.has(p.id));
  return { kept, dropped: kept.length !== providers.length };
}

// When the account revokes this device or is deleted, the keys it shared with this browser go too.
// A plain sign-out keeps them, so the model keeps working.
export async function forgetConnections() {
  const { providers = [], cloudConnections } = await store.get(['providers', 'cloudConnections']);
  if (!cloudConnections) return;
  await store.set({ providers: ownedBy(providers, cloudConnections, null).kept });
  await store.remove('cloudConnections');
}

// ponytail: whole-list, last-writer-wins. Two browsers editing the same provider at once keep the later save.
// Move to per-provider revisions if that ever loses someone's edit.
export async function syncConnections(client, account) {
  const saved = await store.get(['providers', 'cloudConnections']);
  const all = saved.providers ?? [], plan = all.filter(p => p.auth === 'chatgpt');
  const { kept, dropped } = ownedBy(all.filter(p => p.auth !== 'chatgpt'), saved.cloudConnections, account);
  const local = kept.map(clean).filter(Boolean);
  const seen = saved.cloudConnections?.account === account ? saved.cloudConnections : { revision: 0, ids: [] };
  const remote = await client.connections();
  const next = mergeProviders(local, remote, seen);
  let revision = remote.revision;
  if (JSON.stringify(next) !== JSON.stringify(remote.providers) && (next.length || revision)) {
    ({ revision } = await client.saveConnections({ revision: revision + 1, providers: next }));
  }
  const patch = { cloudConnections: { account, revision, ids: next.map(p => p.id) } };
  if (dropped || JSON.stringify(next) !== JSON.stringify(local)) patch.providers = [...plan, ...next];
  if (patch.providers || JSON.stringify(patch.cloudConnections) !== JSON.stringify(saved.cloudConnections)) await store.set(patch);
}
