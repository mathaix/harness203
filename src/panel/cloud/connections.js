// Keeps this browser's model providers and tool servers, secrets included, in step with the signed-in Google
// account, whether they were set up here, on another browser or on the account page. This file alone decides
// which account a synced connection belongs to, for every open panel.
// Never sent: Chrome’s on-device model, a ChatGPT subscription (its credentials belong to chatgpt-auth.js) and tool servers signed in
// through OAuth (their tokens belong to mcp-auth.js). Those stay on this device.
import { APPLE } from '../apple-model.js';
import { CHROME } from '../chrome-model.js';
import { store } from '../store.js';
import { endsSession } from './client.js';

const localOnly = p => p.auth === 'chatgpt' || [CHROME, APPLE].some(model => p.api === model.api || p.baseUrl === model.baseUrl);
const text = value => typeof value === 'string' && value.length <= 4000;
// The account's copy is checked field by field before any of it is used here.
function cleanProvider(p) {
  if (!p || !text(p.id) || !text(p.name) || !text(p.api) || !text(p.baseUrl) || localOnly(p) ||
      !Array.isArray(p.models) || p.models.length > 500 || !p.models.every(text)) return null;
  return { id: p.id, name: p.name, api: p.api, baseUrl: p.baseUrl, apiKey: text(p.apiKey) ? p.apiKey : '',
    ...(text(p.auth) && { auth: p.auth }), models: p.models };
}

// Only what describes the connection travels. Whether this browser asks before using a server, and the
// fingerprint of the tools it was allowed with, are this browser's own and never leave or arrive.
function cleanServer(s) {
  if (!s || !text(s.id) || !text(s.url) || !/^https?:\/\//.test(s.url) || s.oauth) return null;
  const headers = s.headers && typeof s.headers === 'object' && !Array.isArray(s.headers) &&
    Object.entries(s.headers).every(([name, value]) => text(name) && text(value)) ? s.headers : null;
  return { id: s.id, ...(text(s.name) && { name: s.name }), url: s.url, ...(text(s.token) && s.token && { token: s.token }),
    ...(headers && Object.keys(headers).length && { headers }) };
}

// A short print of one connection, to tell "unchanged since we last agreed" from "edited". Not a secret store:
// 53 bits, so nothing can be recovered from it. (cyrb53)
export function print(item) {
  const value = JSON.stringify(item);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// Three-way, one connection at a time. `base` holds the print of each connection when this browser and the
// account last agreed. A side that still matches the base did not change, so the other side's edit or removal
// stands. If both changed the same connection, the account's copy wins.
export function mergeItems(local, remote, base) {
  const mine = new Map(local.map(item => [item.id, item])), out = [];
  for (const theirs of remote) {
    const here = mine.get(theirs.id), was = base[theirs.id];
    mine.delete(theirs.id);
    // Removed here: stays removed unless the account's copy changed since.
    if (!here) { if (was !== print(theirs)) out.push(theirs); }
    else out.push(was !== undefined && print(theirs) === was && print(here) !== was ? here : theirs);
  }
  // Left over: new here, or removed in the account. An unedited one that the account removed goes.
  for (const here of mine.values()) if (base[here.id] !== print(here)) out.push(here);
  return out;
}

// Everything this browser holds for the account: what was agreed, and what was being sent when a reply was lost.
// (`ids` is how the first version recorded it.)
const owned = marker => new Set([...Object.keys(marker?.items ?? {}), ...(marker?.pending ?? []), ...(marker?.ids ?? [])]);
export const withoutOwned = (items, marker) => { const ids = owned(marker); return items.filter(item => !ids.has(item.id)); };

// One change at a time, across every open panel.
const locked = run => navigator.locks.request('harness203-connections', run);
const read = () => store.get(['providers', 'servers', 'cloudConnections']);

// Called when a Google account signs in, before anything is fetched. Connections held for a different account
// leave this browser now, so they can never reach the new one, whether or not the network works.
// Ones only ever entered here stay and go with the new account.
export const claimConnections = account => locked(async () => {
  const { providers = [], servers = [], cloudConnections: marker } = await read();
  if (marker?.account === account) return;
  await store.set({ providers: withoutOwned(providers, marker), servers: withoutOwned(servers, marker),
    cloudConnections: { account, revision: 0, items: {}, pending: [] } });
});

// When the account revokes this device or is deleted, what it shared with this browser goes too. Only if this
// browser's connections still belong to that account: another account signed in since keeps its own.
// A plain sign-out keeps them, so the model keeps working.
export const forgetConnections = account => locked(async () => {
  const { providers = [], servers = [], cloudConnections: marker } = await read();
  if (marker?.account !== account) return;
  await store.set({ providers: withoutOwned(providers, marker), servers: withoutOwned(servers, marker) });
  await store.remove('cloudConnections');
});

// What is saved here after a merge. A connection this browser already had, unchanged, keeps its own record
// (including whether a server asks first). Anything new or changed arrives fresh, and a server then asks.
export function applyLocal(next, existing, clean, fresh = item => item) {
  const mine = new Map(existing.map(item => [item.id, item]));
  return next.map(item => {
    const old = mine.get(item.id);
    return old && JSON.stringify(clean(old)) === JSON.stringify(item) ? old : fresh(item);
  });
}
export const applyServers = (next, existing) => applyLocal(next, existing, cleanServer, server => ({ ...server, ask: true }));

// Whether the account has chosen to sync model keys and tool servers, asked again on every round. The service
// can decrypt them, so only a clear yes counts: "no", an error or an odd answer means not in this round.
// A request that failed says nothing about the choice. That is null: keys are not synced in
// this round, and the caller says so as a failure and tries again, instead of reporting it as the account's choice.
export const connectionsAllowed = client => client.syncSettings().then(answer => answer?.connections === true, error => {
  if (endsSession(error) || error.code === 'subscription_ended' || error.code === 'sync_paused') throw error;
  return null;
});

// Refused before anything was stored: the account does not sync connections, or sync was paused here.
const notSent = error => error.code === 'subscription_ended' || error.code === 'connections_sync_off' || error.code === 'sync_paused';

// Returns false when this browser's connections belong to another account signed in from another panel.
// Run only after connectionsAllowed says yes: a partial answer from the service would read as "removed there"
// and take working keys off this browser.
export const syncConnections = (client, account) => locked(async () => {
  const saved = await read(), marker = saved.cloudConnections;
  if (marker?.account !== account) return false;
  const allProviders = saved.providers ?? [], allServers = saved.servers ?? [];
  const rawP = allProviders.filter(p => !localOnly(p)), rawS = allServers.filter(s => !s.oauth);
  const localP = rawP.map(cleanProvider).filter(Boolean), localS = rawS.map(cleanServer).filter(Boolean);
  const remote = await client.connections();
  // A summary or malformed record is not a deletion. Refuse the entire
  // snapshot before changing the ownership marker or either local list.
  const theirP = Array.isArray(remote?.providers) && remote.providers.map(cleanProvider);
  const theirS = Array.isArray(remote?.servers) && remote.servers.map(cleanServer);
  if (remote?.namesOnly || !Number.isSafeInteger(remote?.revision) || !theirP || !theirS ||
      theirP.includes(null) || theirS.includes(null)) {
    throw Object.assign(new Error('Incomplete connection list'), { code: 'incomplete_connections' });
  }
  const base = marker.items ?? {};
  const providers = mergeItems(localP, theirP, base), servers = mergeItems(localS, theirS, base);
  const all = [...providers, ...servers], differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  let revision = remote.revision;
  if (differs(providers, theirP) || differs(servers, theirS)) {
    // Ownership is recorded before the upload. If the reply is lost, these still count as this account's.
    await store.set({ cloudConnections: { ...marker, pending: all.map(item => item.id) } });
    try { ({ revision } = await client.saveConnections({ revision: revision + 1, providers, servers })); }
    catch (error) {
      // Nothing reached the account, so it does not own what was only ever entered here.
      if (notSent(error)) await store.set({ cloudConnections: marker });
      throw error;
    }
  }
  const patch = { cloudConnections: { account, revision, items: Object.fromEntries(all.map(item => [item.id, print(item)])), pending: [] } };
  // Settings may have changed while the network was busy. Then leave the lists alone; the next sync merges again.
  const now = await read();
  if (differs([now.providers ?? [], now.servers ?? []], [allProviders, allServers])) return true;
  if (differs(providers, localP)) patch.providers = [...allProviders.filter(localOnly), ...applyLocal(providers, rawP, cleanProvider)];
  if (differs(servers, localS)) patch.servers = [...allServers.filter(s => s.oauth), ...applyServers(servers, rawS)];
  await store.set(patch);
  return true;
});
