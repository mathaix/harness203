// Only generated fixtures can enter this local prototype. No provider/settings imports.
const encoder = new TextEncoder();
const random = size => crypto.getRandomValues(new Uint8Array(size));
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const invalid = () => new Error('Could not verify this vault. Check the recovery key and reconnect.');
const keyFor = bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
const owners = new WeakMap();
const wrappers = new WeakMap();

export async function accountLogin(email, password) {
  email = email.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._+-]{0,62}@example\.test$/.test(email) || password.length < 16 || password.length > 256) {
    throw new Error('Use an @example.test address and a unique test password of 16–256 characters.');
  }
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bytes = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode('Harness203:local:v1:' + email), iterations: 600000,
  }, material, 256));
  try {
    const root = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveBits', 'deriveKey']);
    const purpose = info => ({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(email), info: encoder.encode(info) });
    return {
      email,
      login: hex(new Uint8Array(await crypto.subtle.deriveBits(purpose('Harness203:login:v1'), root, 256))),
      async forAccount(account) {
        if (!account?.startsWith('login-')) throw invalid();
        const key = await crypto.subtle.deriveKey(purpose('Harness203:vault:v1:' + account), root,
          { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        wrappers.set(key, account);
        return key;
      },
    };
  } finally { bytes.fill(0); }
}

export const fixtures = Object.freeze({
  provider: 'Model provider', server: 'Tool server', webhook: 'Webhook',
});

function bytes(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]+$/.test(value) || value.length % 2) throw invalid();
  return Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));
}

function parameters(iv, account, generation, purpose, revision) {
  const additionalData = encoder.encode(JSON.stringify(['Harness203', 1, account, generation, purpose, 'connections', revision]));
  return { name: 'AES-GCM', iv, additionalData, tagLength: 128 };
}

async function seal(key, data, ...context) {
  const iv = random(12);
  const encrypted = await crypto.subtle.encrypt(parameters(iv, ...context), key, data);
  return hex(iv) + hex(new Uint8Array(encrypted));
}

async function open(key, value, ...context) {
  const data = bytes(value);
  return new Uint8Array(await crypto.subtle.decrypt(parameters(data.slice(0, 12), ...context), key, data.slice(12)));
}

export function connection(kind) {
  if (!Object.hasOwn(fixtures, kind)) throw invalid();
  return { kind, label: fixtures[kind], endpoint: `http://127.0.0.1:8790/test/${kind}` };
}

function validate(items) {
  if (!Array.isArray(items) || items.length > 3 || new Set(items.map(i => i.kind)).size !== items.length) throw invalid();
  for (const item of items) {
    const expected = connection(item.kind);
    if (item.label !== expected.label || item.endpoint !== expected.endpoint ||
        typeof item.secret !== 'string' || !/^synthetic-[0-9a-f]{64}$/.test(item.secret) ||
        Object.keys(item).length !== 4) throw invalid();
  }
}

export function checkVersion(snapshot, prior) {
  const { generation, revision, wrapped, sealed } = snapshot;
  if (!Number.isSafeInteger(revision) || !Number.isSafeInteger(generation) || revision < generation || generation < 0 ||
      (generation === 0 && revision !== 0) || (wrapped === null ? sealed !== null :
        (!generation || wrapped?.length !== 120 || typeof sealed !== 'string' || sealed.length > 65536)) ||
      (prior && (prior.revision > revision || prior.generation > generation ||
        (prior.revision === revision && prior.generation !== generation)))) throw invalid();
  return { generation, revision };
}

// One authenticated snapshot keeps removal, replacement and rotation atomic.
async function pack(account, key, { generation, revision, wrapped }, start, items) {
  validate(items);
  if (revision - start >= 65536) throw new Error('Rotate the recovery key before saving more changes.');
  const payload = encoder.encode(JSON.stringify({ start, items }));
  const sealed = await seal(key, payload, account, generation, 'snapshot', revision);
  return { generation, revision, wrapped, sealed };
}

// Setup and rotation always mint independent keys, never accept a shared key from a caller.
export function beginVault(account, snapshot, previous) {
  checkVersion(snapshot);
  if (typeof account !== 'string' || !account.trim() || (!!snapshot.wrapped !== !!previous) ||
      (previous && (owners.get(previous.key) !== account || !sameSnapshot(previous.snapshot, snapshot)))) throw invalid();
  const recovery = hex(random(32));
  let used = false;
  return {
    recovery,
    async confirm(repeated) {
      if (used || repeated !== recovery) throw invalid();
      used = true;
      return setupVault(account, snapshot, await keyFor(bytes(recovery)), previous);
    },
  };
}

export async function accountVault(account, snapshot, wrapper, rotate = false) {
  checkVersion(snapshot);
  if (!account || wrappers.get(wrapper) !== account) throw invalid();
  const previous = snapshot.wrapped ? await unwrap(account, snapshot, wrapper) : null;
  if (previous && !rotate) return previous;
  return setupVault(account, snapshot, wrapper, previous);
}

async function setupVault(account, snapshot, wrapper, previous) {
  const generation = snapshot.generation + 1, revision = snapshot.revision + 1;
  const raw = random(32);
  try {
    const key = await keyFor(raw);
    // The wrapping object is immutable for the entire generation.
    const wrapped = await seal(wrapper, raw, account, generation, 'wrap', generation);
    const staged = await pack(account, key, { generation, revision, wrapped }, revision, previous?.items ?? []);
    return await unwrap(account, staged, wrapper);
  } finally { raw.fill(0); }
}

async function readItems(account, snapshot, key) {
  const { generation, revision, sealed } = snapshot;
  const data = await open(key, sealed, account, generation, 'snapshot', revision);
  try {
    const { start, items } = JSON.parse(new TextDecoder().decode(data));
    if (!Number.isSafeInteger(start) || start < 1 || start > revision || revision - start >= 65536) throw invalid();
    validate(items);
    owners.set(key, account);
    return { key, snapshot, start, items };
  } finally { data.fill(0); }
}

export async function unlockVault(account, snapshot, recovery) {
  try {
    checkVersion(snapshot);
    if (typeof account !== 'string' || !account.trim() || recovery.length !== 64) throw invalid();
    return await unwrap(account, snapshot, await keyFor(bytes(recovery)));
  } catch { throw invalid(); }
}

async function unwrap(account, snapshot, wrapper) {
  const { generation, wrapped } = snapshot;
  const raw = await open(wrapper, wrapped, account, generation, 'wrap', generation);
  try { return await readItems(account, snapshot, await keyFor(raw)); }
  finally { raw.fill(0); }
}

export async function editVault(account, vault, kind, remove = false) {
  const { key, snapshot, start } = vault;
  if (!account || owners.get(key) !== account) throw invalid();
  const items = vault.items.filter(item => item.kind !== kind);
  if (remove && items.length === vault.items.length) throw invalid();
  if (!remove) items.push({ ...connection(kind), secret: 'synthetic-' + hex(random(32)) });
  const staged = await pack(account, key, { ...snapshot, revision: snapshot.revision + 1 }, start, items);
  return readItems(account, staged, key);
}

export function sameSnapshot(a, b) {
  return ['revision', 'generation', 'sealed', 'wrapped'].every(field => a[field] === b[field]);
}

export async function testConnection(item, signal) {
  validate([item]);
  const headers = item.kind === 'server' ? { Authorization: 'Bearer ' + item.secret } :
    { [item.kind === 'provider' ? 'X-Api-Key' : 'X-Webhook-Secret']: item.secret };
  const response = await fetch(item.endpoint, {
    method: 'POST', headers, credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (response.status !== 204) throw new Error('The local test endpoint refused the connection.');
}
