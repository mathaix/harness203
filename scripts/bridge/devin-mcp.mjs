// The panel's tools, offered to one Devin run over a private loopback server.
// Each call waits for the panel, which asks the user first where it must.
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

export async function serveTools(tools, onCall) {
  const token = randomBytes(32).toString('hex');
  const expected = Buffer.from('Bearer ' + token);
  const offered = new Map(tools.map((t) => [t.name, { name: t.name, description: t.description, inputSchema: { type: 'object', ...t.parameters } }]));
  const waiting = new Map();

  const answer = (m) => {
    if (m.method === 'initialize') return { protocolVersion: m.params?.protocolVersion ?? '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'harness203', version: '1' } };
    if (m.method === 'ping') return {};
    if (m.method === 'tools/list') return { tools: [...offered.values()] };
    if (m.method !== 'tools/call') return null;
    const { name, arguments: args = {} } = m.params ?? {};
    if (!offered.has(name)) return { content: [{ type: 'text', text: 'Unknown tool.' }], isError: true };
    const id = randomUUID();
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      onCall({ id, name, args });
    });
  };

  const http = createServer(async (req, res) => {
    const given = Buffer.from(req.headers.authorization ?? '');
    if (given.length !== expected.length || !timingSafeEqual(given, expected) || req.headers.origin) return res.writeHead(403).end();
    if (req.method !== 'POST') return res.writeHead(405).end();
    let message;
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      message = JSON.parse(Buffer.concat(chunks));
    } catch { return res.writeHead(400).end(); }
    if (message.id == null) return res.writeHead(202).end();
    // An approval can take minutes. Comments keep the connection open.
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    const alive = setInterval(() => res.write(': waiting\n\n'), 10_000);
    const result = await answer(message);
    clearInterval(alive);
    const reply = result ? { result } : { error: { code: -32601, message: 'Not supported.' } };
    res.end('event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: message.id, ...reply }) + '\n\n');
  });
  http.requestTimeout = 0;
  http.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => http.once('listening', resolve).once('error', reject));
  return {
    token,
    url: `http://127.0.0.1:${http.address().port}/mcp`,
    finish: ({ id, content, isError }) => {
      waiting.get(id)?.({ content, isError: !!isError });
      waiting.delete(id);
    },
    close: () => { http.close(); http.closeAllConnections(); },
  };
}
