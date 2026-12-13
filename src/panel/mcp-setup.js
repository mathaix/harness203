// Setting up a tool server from what its instructions give you, and saying plainly why one
// would not connect. Pure functions: no page, no chrome.*, no network, so the unit checks
// can run them as they are.

const NOT_SETUP = 'That is not a setup block. Paste the whole block, from the first { to the last }.';
const NO_ADDRESS = 'No tool server address was found in that block.';

// "${API_KEY}", "{{token}}", "<your-key>", "$TOKEN" or "YOUR_API_KEY" stand for a value the
// user still has to fill in. Sending one would only fail, so the field is left empty.
const PLACEHOLDER = /\$\{[^}]*\}|\{\{[^}]*\}\}|<[^<>]+>|^\$[A-Za-z_]\w*$|\byour[-_ ]?[a-z_-]*(key|token|secret)\b/i;
const isPlaceholder = (v) => PLACEHOLDER.test(String(v ?? ''));

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const ADDRESS_KEYS = ['url', 'serverUrl', 'httpUrl'];
const addressOf = (cfg) => ADDRESS_KEYS.map((k) => cfg[k]).find((v) => typeof v === 'string' && v.trim());
const looksLikeServer = (v) => isObject(v) && (!!addressOf(v) || typeof v.command === 'string');

// One server entry, in whichever of the common shapes it came, as the form's fields.
function readServer(name, cfg) {
  const blanks = [];
  let url = addressOf(cfg).trim();
  if (isPlaceholder(url)) {
    url = '';
    blanks.push('Address');
  }
  let token = '';
  const headers = {};
  for (const [key, raw] of Object.entries(isObject(cfg.headers) ? cfg.headers : {})) {
    const value = String(raw ?? '').trim();
    const bearer = /^authorization$/i.test(key) ? /^bearer\s+(.+)$/i.exec(value) : null;
    if (bearer) {
      token = bearer[1].trim();
      if (isPlaceholder(token)) {
        token = '';
        blanks.push('Access token');
      }
    } else if (isPlaceholder(value)) {
      headers[key] = '';
      blanks.push(key);
    } else headers[key] = value;
  }
  return { name, url, token, headers, blanks };
}

// The block a tool's instructions give you, in any of the shapes apps use:
// { mcpServers: { name: {...} } }, { servers: {...} } (VS Code), { name: {...} }, or one bare server.
export function parseSetup(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { servers: [], notes: [] };
  // Instructions often wrap the block in a code fence or a sentence; take it from the first { to the last }.
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  } catch {
    return { servers: [], notes: [NOT_SETUP] };
  }
  if (!isObject(parsed)) return { servers: [], notes: [NOT_SETUP] };
  const map = isObject(parsed.mcpServers) ? parsed.mcpServers : isObject(parsed.servers) ? parsed.servers : looksLikeServer(parsed) ? { [typeof parsed.name === 'string' ? parsed.name : '']: parsed } : parsed;
  const servers = [];
  const notes = [];
  for (const [name, cfg] of Object.entries(map)) {
    if (!isObject(cfg)) continue;
    if (addressOf(cfg)) servers.push(readServer(name, cfg));
    else if (typeof cfg.command === 'string')
      notes.push(
        `${name || 'This server'} is set up to start a program on your computer (${cfg.command.slice(0, 60)}). A browser extension cannot start programs. If this tool also gives a web address, often ending in /mcp, paste that into Address.`,
      );
  }
  if (!servers.length && !notes.length) notes.push(NO_ADDRESS);
  return { servers, notes };
}

// What to tell the user after filling the form from a server that had placeholders.
export const fillNotes = (server) => (server?.blanks ?? []).map((field) => `Fill in ${field}: the setup had a placeholder there.`);

// "Name: value" on each line. The line itself is never repeated back, as it may hold a key.
export function parseHeaderLines(text) {
  const headers = {};
  const problems = [];
  String(text ?? '')
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const at = line.indexOf(':');
      if (at <= 0) problems.push(`Extra headers, line ${i + 1}, is not in the form "Name: value".`);
      else headers[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    });
  return { headers, problems };
}

export const headerLines = (headers) =>
  Object.entries(isObject(headers) ? headers : {})
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');

const TOKEN_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
// Headers we set ourselves, or that a page script may not choose, so a pasted one is left out.
const RESERVED = new Set(['content-type', 'accept', 'content-length', 'host', 'cookie', 'origin', 'mcp-session-id', 'mcp-protocol-version']);
const MAX_HEADERS = 20;
const MAX_VALUE = 4000;

// The extra headers that are safe to send. `token` is the Access token, which already fills Authorization.
export function cleanHeaders(obj, { token = '' } = {}) {
  const headers = {};
  const problems = [];
  for (const [name, raw] of Object.entries(isObject(obj) ? obj : {})) {
    const value = String(raw ?? '');
    const lower = name.toLowerCase();
    if (!TOKEN_NAME.test(name)) problems.push(`"${name.slice(0, 40)}" is not a valid header name, so it was left out.`);
    else if (RESERVED.has(lower)) problems.push(`${name} cannot be set here, so it was left out.`);
    else if (lower === 'authorization' && token) problems.push('Authorization is already sent from the Access token, so it was left out.');
    else if (/[\r\n\0]/.test(value)) problems.push(`${name} has a line break in its value, so it was left out.`);
    // A browser refuses to send characters past Latin-1 in a header, and the whole request would fail.
    else if (/[^\u0000-\u00ff]/.test(value)) problems.push(`${name} has characters a header cannot carry, so it was left out.`);
    else if (value.length > MAX_VALUE) problems.push(`${name} is longer than 4,000 characters, so it was left out.`);
    else if (Object.keys(headers).length >= MAX_HEADERS) {
      problems.push(`Only ${MAX_HEADERS} extra headers are allowed, so the rest were left out.`);
      break;
    } else headers[name] = value;
  }
  return { headers, problems };
}

// Text with each secret replaced. Very short values are skipped: they would blank out ordinary words.
// ponytail: masks exact copies only. A server that sends a key back encoded, in another case or in pieces is not
// caught, and neither is a secret under 4 characters. The server holds the key already; this stops accidents.
export function redact(text, secrets) {
  let out = String(text ?? '');
  const list = [...new Set((secrets ?? []).map((s) => String(s ?? '').trim()).filter((s) => s.length >= 4))].sort((a, b) => b.length - a.length);
  for (const secret of list) out = out.split(secret).join('•••');
  return out;
}

const LOOPBACK = /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[::1\])$/i;
const LOCAL_NET = /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|\[::1\]|.*\.local|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;

// A plain sentence for why a server did not connect. The server's own words are shown
// beside it by the caller. kind: 'http' | 'network' | 'timeout' | 'notjson' | 'stream' | 'rpc'.
// The same masking through every string of a tool's result, whatever its shape.
export const redactAll = (value, secrets) =>
  typeof value === 'string'
    ? redact(value, secrets)
    : Array.isArray(value)
      ? value.map((v) => redactAll(v, secrets))
      : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactAll(v, secrets)]))
        : value;

// Extract a single diagnostic before truncation. Never dump a response object,
// HTML error page or unrelated fields into the panel or the model's tool result.
export function httpDetail(body, secrets, url) {
  let message = body.trim();
  if (/^[{[]/.test(message)) {
    let data;
    try { data = JSON.parse(message); } catch { return {}; }
    if (url === 'https://mcp.apollo.io/mcp' && data?.error_details?.code === 'AUTH.AUTHENTICATION.WORKSPACE_DEACTIVATED') {
      return { kind: 'inactive', message: 'Your Apollo workspace is inactive. Contact support@apollo.io to restore API access.' };
    }
    message = [data?.error_description, data?.error?.message, data?.error, data?.message, data?.error_details?.message, data?.detail]
      .find((v) => typeof v === 'string' && v.trim()) ?? '';
  }
  if (/^[<{[]/.test(message.trim())) return {};
  return { message: redact(message, secrets).replace(/\s+/g, ' ').trim().slice(0, 200) };
}

export function explain({ status = 0, kind = '', url = '', extensionId = '' } = {}) {
  let where = null;
  try {
    where = new URL(url);
  } catch {}
  const hostname = where?.hostname ?? '';
  if (kind === 'network')
    return LOCAL_NET.test(hostname) ? `Nothing answered at ${where.host}. Is the server running?` : `Could not reach ${hostname || 'that address'}. Check the address and your connection.`;
  if (kind === 'timeout') return 'The server did not answer in 30 seconds.';
  if (kind === 'stream' || /\/sse\/?$/i.test(where?.pathname ?? '')) return 'This looks like an older address (SSE). harness203 needs the newer one, usually ending in /mcp.';
  if (status === 403 && LOOPBACK.test(hostname))
    return `The server refused this extension. Some local servers only accept callers they list: allow chrome-extension://${extensionId} in the server's settings.`;
  if (kind === 'origin') return hostname === 'mcp.notion.com'
    ? 'Notion declined browser sign-in. Choose “Use API token” to connect.'
    : 'This server blocks the Chrome extension origin. Ask the server owner to allow chrome-extension://' + extensionId + '.';
  if (status === 401 || status === 403) return 'The server refused the access token or key. Check it, and whether this server wants it in a header such as X-API-Key.';
  if (status === 404 || status === 405) return 'Nothing at this address answers as a tool server. Check the path: it often ends in /mcp.';
  if (status >= 500) return `The server had a problem of its own (${status}). Try again, or check the server.`;
  if (kind === 'notjson') return 'This address returned a web page, not a tool server. Check the path: it often ends in /mcp.';
  if (kind === 'shape') return 'This address answered, but not as a tool server does. Check the path: it often ends in /mcp.';
  return 'Could not connect.';
}

// A generic mark for a saved server, from words in its name and labels of its host. First match wins.
// Generic pictures only: never a company's logo.
const MARKS = [
  ['code', ['github', 'gitlab', 'bitbucket', 'git']],
  ['chat', ['slack', 'discord', 'teams', 'chat']],
  ['notes', ['notion', 'obsidian', 'confluence', 'docs', 'notes']],
  ['tasks', ['linear', 'jira', 'asana', 'trello', 'clickup', 'tasks', 'todo']],
  ['database', ['postgres', 'mysql', 'sqlite', 'supabase', 'sql', 'database', 'db']],
  ['search', ['search', 'brave', 'tavily', 'exa', 'perplexity']],
  ['calendar', ['calendar', 'cal']],
  ['mail', ['gmail', 'mail', 'outlook']],
  ['files', ['drive', 'dropbox', 'files', 'filesystem', 'fs']],
];

export function markFor({ name = '', url = '' } = {}) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {}
  // Whole words and whole host labels only, so "cal" is not found in "local", nor "db" in "feedback".
  const words = new Set(`${name} ${host}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  return MARKS.find(([, keys]) => keys.some((k) => words.has(k)))?.[0] ?? 'plug';
}
