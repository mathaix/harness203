// Destinations: places an extracted table can be sent, set up by the user.
// A destination is { id, name, url, headers, format }. Sending is a plain
// HTTPS POST of JSON, so it works with a webhook, an automation service, your
// own server, or a database that has a REST API.
//
// Tables require a click. Hooks can post only to the destination approved for that hook.

export const FORMATS = {
  batch: 'One JSON object with all rows (webhooks, automation tools)',
  rows: 'A JSON array of rows (database REST APIs)',
};

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const PRIVATE_NET =
  /^(localhost|127\.0\.0\.1|\[::1\]|.*\.local|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;

// "Name: value" on each line.
function parseHeaders(text) {
  const out = {};
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf(':');
    const name = i > 0 ? line.slice(0, i).trim() : '';
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(name)) throw new Error(`This header line is not in the form "Name: value": ${line.slice(0, 60)}`);
    out[name] = line.slice(i + 1).trim();
  }
  return out;
}

export function checkDestination(dest) {
  let url;
  try {
    url = new URL(dest.url);
  } catch {
    throw new Error('The destination address is not a valid URL.');
  }
  // Rows and secrets must not travel in the clear, except to this machine.
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL.test(url.hostname)))
    throw new Error('A destination must use https. Plain http is allowed only for localhost.');
  parseHeaders(dest.headers);
  return url;
}

function checkPrivate(raw, what) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`The ${what} address is not a valid URL.`);
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && PRIVATE_NET.test(url.hostname)))
    throw new Error(`A ${what} must use https. Plain http is allowed only on localhost or a local network.`);
  return url;
}

export const checkServerUrl = (raw) => checkPrivate(raw, 'tool server');
export const checkModelUrl = (raw) => checkPrivate(raw, 'model server');

// For requests that carry a key or the user's data. Chrome would pass a header such as x-api-key,
// and the body, on to wherever an address redirects, so a redirect ends the request here. The user's cookies never go along.
export async function fetchDirect(input, init) {
  const res = await fetch(input, { ...init, credentials: 'omit', redirect: 'manual' });
  if (res.type === 'opaqueredirect' || [301, 302, 303, 307, 308].includes(res.status))
    throw new Error('This address redirects to another one. Enter the final address instead.');
  return res;
}

export function buildPayload(dest, table, source) {
  const rows = table.rows.map((r) => Object.fromEntries(table.columns.map((c, i) => [c, r[i] ?? ''])));
  if (dest.format === 'rows') return rows;
  let site = '';
  try {
    site = new URL(source?.url).hostname;
  } catch {}
  return {
    source: { url: source?.url ?? '', title: source?.title ?? '', site },
    collected_at: new Date().toISOString(),
    columns: table.columns,
    count: rows.length,
    rows,
  };
}

// Do not expose a webhook response (which may echo credentials) to the model or Activity.
// The key names this delivery, so a destination that supports it can turn away a second copy.
export async function postHook(dest, body, key) {
  checkDestination(dest);
  const headers = new Headers({ 'content-type': 'application/json', ...parseHeaders(dest.headers) });
  if (!headers.has('idempotency-key')) headers.set('idempotency-key', key);
  const res = await fetchDirect(dest.url, {
    method: 'POST', headers, body, signal: AbortSignal.timeout(25_000), // Chrome stops a worker after 30
  });
  return res.status;
}

export async function sendTable(dest, table, source) {
  checkDestination(dest);
  const headers = parseHeaders(dest.headers);
  let res;
  try {
    res = await fetchDirect(dest.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(buildPayload(dest, table, source)),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new Error(`Could not reach ${dest.name}: ${e?.message || e}`, { cause: e });
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    throw new Error(`${dest.name} answered ${res.status}${detail ? ': ' + detail : ''}`);
  }
  return table.rows.length;
}
