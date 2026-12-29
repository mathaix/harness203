// Encrypts saved credentials with AES-GCM, so keys and tokens are not written to disk as text.
// The key is made on this device and scripts cannot export it. It sits in the same Chrome
// profile, so this does not stop a program that can read or run as that whole profile.
// ponytail: Chrome may, rarely, clear IndexedDB when the disk is nearly full. The user then enters
// their keys again. The "unlimitedStorage" permission prevents it, if this ever happens to anyone.

// Which fields of which saved item are credentials. Addresses count: a webhook's address, and
// some tool servers' addresses, are all anyone needs to use them.
const FIELDS = {
  providers: ['apiKey'],
  profiles: ['apiKey'],
  servers: ['url', 'token', 'headers'],
  destinations: ['url', 'headers'],
  cloudSession: ['token'],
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

export const seal = (items) => eachSecret(items, sealValue);

// A credential that can no longer be read comes back empty, and the user enters it again.
// A connection whose address is lost is dropped: there is nothing left to connect to.
export async function unseal(items) {
  const out = await eachSecret(items, (v) => (isSealed(v) ? openValue(v) : v));
  for (const name of ['servers', 'destinations'])
    if (Array.isArray(out[name])) out[name] = out[name].filter((entry) => entry.url);
  return out;
}

// The saved items that still hold a credential as plain text.
export async function plainItems(items) {
  const found = new Set();
  for (const name of Object.keys(items))
    await eachSecret({ [name]: items[name] }, (v) => { if (!isSealed(v)) found.add(name); return v; });
  return [...found];
}
