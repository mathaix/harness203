// A small Model Context Protocol client for remote tool servers that speak
// Streamable HTTP (JSON-RPC over POST, replies as JSON or an event stream).
// Covers what harness203 needs: connect, list tools, call a tool.

const PROTOCOL = '2025-06-18';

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
    this.config = config; // { id, name, url, token, ask }
    this.tools = [];
    this.status = 'idle';
    this.error = '';
    this.nextId = 0;
    this.session = null;
    this.protocol = null;
  }

  async rpc(method, params, { notify = false, timeoutMs = 0 } = {}) {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (this.config.token) headers.authorization = `Bearer ${this.config.token}`;
    if (this.session) headers['mcp-session-id'] = this.session;
    if (this.protocol) headers['mcp-protocol-version'] = this.protocol;
    const id = notify ? undefined : ++this.nextId;
    const body = { jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }), ...(notify ? {} : { id }) };

    const init = { method: 'POST', headers, body: JSON.stringify(body) };
    if (timeoutMs > 0) init.signal = AbortSignal.timeout(timeoutMs);
    const res = await fetch(this.config.url, init);
    const session = res.headers.get('mcp-session-id');
    if (session) this.session = session;
    if (notify) return undefined;
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      throw new Error(`${res.status} ${res.statusText}${detail ? ': ' + detail : ''}`);
    }
    const type = res.headers.get('content-type') || '';
    const msg = type.includes('text/event-stream') ? await readEventStream(res, id) : await res.json();
    if (msg.error) throw new Error(msg.error.message || 'The server returned an error.');
    return msg.result;
  }

  async connect() {
    this.status = 'connecting';
    this.error = '';
    try {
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
      this.protocol = init?.protocolVersion || PROTOCOL;
      await this.rpc('notifications/initialized', undefined, { notify: true, timeoutMs: 30_000 });
      const listed = await this.rpc('tools/list', {}, { timeoutMs: 30_000 });
      this.tools = listed?.tools ?? [];
      this.status = 'ready';
    } catch (e) {
      this.tools = [];
      this.status = 'error';
      this.error = String(e?.message || e);
    }
    return this;
  }

  // Tool calls carry no short client timeout: cutting off a slow server-side job can cause retries and duplicate side effects.
  call(name, args) {
    return this.rpc('tools/call', { name, arguments: args });
  }
}
