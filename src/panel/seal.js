// Encrypts credentials and saved content with AES-GCM before writing them to disk.
// The key is made on this device and scripts cannot export it. It sits in the same Chrome
// profile, so this does not stop a program that can read or run as that whole profile.
// ponytail: Chrome may, rarely, clear IndexedDB when the disk is nearly full. The user then enters
// their credentials again. Encrypted local content without a backup cannot be recovered.

// Which fields of which saved item are credentials. Addresses count: a webhook's address, and
// some tool servers' addresses, are all anyone needs to use them.
const FIELDS = {
  providers: ['apiKey'],
  profiles: ['apiKey'],
  servers: ['url', 'token', 'headers'],
  destinations: ['url', 'headers'],
  cloudSession: ['token', 'email'],
  settings: ['trusted', 'realInputSites', 'always'],
};
const fieldsOf = (name) => FIELDS[name] ?? (name.startsWith('mcpAuth:') ? ['access', 'refresh'] : null);
const MARK = 'enc1:';
const isSealed = (value) => typeof value === 'string' && value.startsWith(MARK);

const wait = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

let ready;
// A failure is not remembered, so the next call tries again.
const key = () => (ready ??= findKey().catch((e) => { ready = null; throw e; }));

async function findKey() {
  const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const open = indexedDB.open('harness203-key', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('keys');
  const db = await wait(open);
  try {
    // One transaction, so panels that open together agree on one key.
    const keys = db.transaction('keys', 'readwrite', { durability: 'strict' }).objectStore('keys');
    const saved = await wait(keys.get('v1'));
    if (saved) return saved;
    await new Promise((resolve, reject) => {
      keys.transaction.oncomplete = resolve;
      keys.transaction.onabort = () => reject(keys.transaction.error);
      keys.put(made, 'v1');
    });
    return made;
  } finally {
    db.close();
  }
}

// Bind encrypted content to its storage slot. Failed reads must never look like
// an empty list: a subsequent edit would overwrite the only copy.
export async function encryptBytes(slot, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = new TextEncoder().encode(slot);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, await key(), bytes);
  return { iv, body };
}

export async function decryptBytes(slot, { iv, body }) {
  const additionalData = new TextEncoder().encode(slot);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, await key(), body);
}

async function sealValue(value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(value)));
  return MARK + btoa(Array.from([...iv, ...new Uint8Array(body)], (n) => String.fromCharCode(n)).join(''));
}

async function openValue(text) {
  const secret = await key(); // without the key at hand, fail: a blank would be saved over the real one
  try {
    const all = Uint8Array.from(atob(text.slice(MARK.length)), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, secret, all.slice(12))));
  } catch {
    return undefined; // made with a key that is gone
  }
}

// Runs `change` on every credential in what was read from, or is going to, storage.
async function eachSecret(items, change) {
  const out = { ...items };
  for (const [name, value] of Object.entries(items)) {
    const fields = fieldsOf(name);
    if (!fields || !value) continue;
    const one = async (entry) => {
      const copy = { ...entry };
      for (const f of fields) if (copy[f]) copy[f] = await change(copy[f]);
      return copy;
    };
    out[name] = Array.isArray(value) ? await Promise.all(value.map(one)) : await one(value);
  }
  return out;
}

// Chrome local storage accepts JSON and has a 10 MiB quota. Compress the
// larger histories before encryption, then encode in bounded chunks.
const content = new Set(['history', 'traces', 'memory', 'feedback', 'routines', 'skills', 'hookRuns', 'agentSkills', 'skillHooks', 'styleHooks']);
export const contentKeys = [...content];
const prefix = 'data1:';
async function pack(name, value) {
  const input = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'));
  const { iv, body } = await encryptBytes('local:' + name, await new Response(input).arrayBuffer());
  const bytes = new Uint8Array(body);
  let raw = String.fromCharCode(...iv);
  for (let i = 0; i < bytes.length; i += 16384) raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return prefix + btoa(raw);
}

async function unpack(name, value) {
  if (!value.startsWith(prefix)) throw new Error('Unknown saved data format.');
  // A temporary IndexedDB failure must not qualify a record for recovery.
  await key();
  const raw = atob(value.slice(prefix.length));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const body = await decryptBytes('local:' + name, { iv: bytes.subarray(0, 12), body: bytes.subarray(12) }).catch(error => {
    if (error.name === 'OperationError') throw new UnreadableContent(error.toString(), { cause: error });
    throw error;
  });
  const input = new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(input).json();
}

export class UnreadableContent extends Error {}

export async function seal(items, { migrate = false } = {}) {
  // A mixed legacy record may still have valid encrypted fields. Keep them
  // byte for byte, even when the old key cannot be read.
  const out = await eachSecret(items, value => migrate && isSealed(value) ? value : sealValue(value));
  for (const name of Object.keys(out)) {
    if (!content.has(name)) continue;
    if (out[name] === undefined) delete out[name];
    else out[name] = await pack(name, out[name]);
  }
  return out;
}

// A credential that can no longer be read comes back empty, and the user enters it again.
// A connection whose address is lost is dropped: there is nothing left to connect to.
export async function unseal(items) {
  const out = await eachSecret(items, (v) => (isSealed(v) ? openValue(v) : v));
  for (const name of Object.keys(out))
    if (content.has(name) && typeof out[name] === 'string') out[name] = await unpack(name, out[name]);
  for (const name of ['servers', 'destinations'])
    if (Array.isArray(out[name])) out[name] = out[name].filter((entry) => entry.url);
  return out;
}

// Keys from earlier releases that need migration.
export async function plainItems(items) {
  const found = new Set(Object.keys(items).filter(name => content.has(name) && typeof items[name] !== 'string'));
  for (const name of Object.keys(items))
    await eachSecret({ [name]: items[name] }, (v) => { if (!isSealed(v)) found.add(name); return v; });
  return [...found];
}
