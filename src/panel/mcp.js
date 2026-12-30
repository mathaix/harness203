// A small Model Context Protocol client for remote tool servers that speak
// Streamable HTTP (JSON-RPC over POST, replies as JSON or an event stream).
// Covers what harness203 needs: connect, list tools, call a tool.
import { checkServerUrl } from './destinations.js';
import { callNotion, connectNotion } from './notion.js';
import { accessToken, clearRejectedToken } from './mcp-auth.js';
import { cleanHeaders, httpDetail, redact, redactAll } from './mcp-setup.js';

const PROTOCOL = '2025-06-18';

// An error that says what kind of failure it was, so the panel can explain it plainly.
// kind: 'http' | 'network' | 'timeout' | 'notjson' | 'stream' | 'rpc'.
function failure(message, status, kind) {
  return Object.assign(new Error(message), { status, kind });
}

// Read an event stream until the reply to our request arrives.
async function readEventStream(response, id) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : events.pop();
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (!data) continue;
        let msg;
        try {
          msg = JSON.parse(data);
        } catch {
          continue;
        }
        if (msg.id === id && ('result' in msg || 'error' in msg)) return msg;
      }
      if (done) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  throw new Error('The server closed the stream without answering.');
}

export class ToolServer {
  constructor(config) {
    this.config = config; // { id, name, url, token, headers, ask }
    this.tools = [];
    this.status = 'idle';
    this.error = '';
    this.problem = null; // { status, kind } of the last failed connect
    this.nextId = 0;
    this.session = null;
    this.protocol = null;
  }

  async rpc(method, params, { notify = false, timeoutMs = 0, signal } = {}) {
    // Saved and synced connections may predate the HTTPS requirement.
    checkServerUrl(this.config.url);
    const token = this.config.oauth ? await accessToken(this.config) : this.config.token;
    const extra = cleanHeaders(this.config.headers, { token }).headers;
    // The user's extra headers go first, so the ones the protocol needs always win.
    const headers = { ...extra, 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (token) headers.authorization = `Bearer ${token}`;
    if (this.session) headers['mcp-session-id'] = this.session;
    if (this.protocol) headers['mcp-protocol-version'] = this.protocol;
    const id = notify ? undefined : ++this.nextId;
    const body = { jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }), ...(notify ? {} : { id }) };
    // A server may repeat what it was sent in its error. The token and header values never go further.
    const secrets = [token, ...Object.values(extra)];
    const fail = (message, status, kind) => failure(redact(message, secrets), status, kind);

    const init = { method: 'POST', headers, body: JSON.stringify(body), signal, redirect: 'error', credentials: 'omit' };
    if (timeoutMs > 0) init.signal = AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await fetch(this.config.url, init);
    } catch (e) {
      const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
      throw fail(String(e?.message || e), 0, timedOut ? 'timeout' : 'network');
    }
    const session = res.headers.get('mcp-session-id');
    if (session) this.session = session;
    if (!res.ok) {
      if (res.status === 401 && this.config.oauth) await clearRejectedToken(this.config.url, token);
      // Mask first, cut second: cut first and a key that crosses the cut is left half showing, no longer a match.
      const { message: detail, kind } = httpDetail(await res.text().catch(() => ''), secrets, this.config.url);
      if (kind) throw fail(detail, res.status, kind);
      if (res.status === 403 && /\binvalid origin\b/i.test(detail)) {
        throw fail('This server rejected the Chrome extension origin.', 403, 'origin');
      }
      throw fail(`${res.status}${res.statusText ? ' ' + res.statusText : ''}${detail ? ': ' + detail : ''}`, res.status, 'http');
    }
    if (notify) return undefined;
    const type = res.headers.get('content-type') || '';
    let msg;
    try {
      msg = type.includes('text/event-stream') ? await readEventStream(res, id) : await res.json();
    } catch (e) {
      // An event stream that never answers our request is how an older (SSE) server behaves.
      throw fail(String(e?.message || e), res.status, type.includes('text/event-stream') ? 'stream' : 'notjson');
    }
    if (signal && msg?.id !== id) throw fail('The server returned a different request ID.', res.status, 'shape');
    if (msg?.error) throw fail(msg.error.message || 'The server returned an error.', res.status, 'rpc');
    // Any address that answers with JSON gets this far. Only an answer to our request counts.
    if (!msg || typeof msg !== 'object' || !('result' in msg)) throw fail('The reply was not an answer to the request.', res.status, 'shape');
    return redactAll(msg.result, secrets);
  }

  async connect() {
    this.status = 'connecting';
    this.error = '';
    this.problem = null;
    try {
      this.tools = this.config.adapter === 'notion' ? await connectNotion(this.config) : await this.listTools();
      this.status = 'ready';
    } catch (e) {
      this.tools = [];
      this.status = 'error';
      this.error = String(e?.message || e);
      this.problem = { status: e?.status ?? 0, kind: e?.kind ?? 'rpc' };
    }
    return this;
  }

  async listTools() {
    this.session = null;
    this.protocol = null;
    const init = await this.rpc(
      'initialize',
      {
        protocolVersion: PROTOCOL,
        capabilities: {},
        clientInfo: { name: 'harness203', version: chrome.runtime.getManifest().version },
      },
      { timeoutMs: 30_000 },
    );
    if (typeof init?.protocolVersion !== 'string') throw failure('The server did not say which protocol it speaks.', 200, 'shape');
    this.protocol = init.protocolVersion;
    await this.rpc('notifications/initialized', undefined, { notify: true, timeoutMs: 30_000 });
    const listed = await this.rpc('tools/list', {}, { timeoutMs: 30_000 });
    if (!Array.isArray(listed?.tools)) throw failure('The server did not list its tools.', 200, 'shape');
    return listed.tools;
  }

  // Tool calls carry no short client timeout: cutting off a slow server-side job can cause retries and duplicate side effects.
  // What a tool sends back is masked like an error: a tool that fails may repeat the key it was sent, and its
  // words go to the model and into traces.
  async call(name, args, signal) {
    if (this.config.adapter === 'notion') return callNotion(this.config, name, args);
    return this.rpc('tools/call', { name, arguments: args }, { signal });
  }
}
