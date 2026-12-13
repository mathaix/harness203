// Opt-in compatibility check for #38. Run with an installed Codex CLI.
// The real app server speaks stdio. Only the Responses endpoint is simulated.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

const home = await mkdtemp(join(tmpdir(), 'harness203-codex-'));
let requests = 0;
let offeredTools = 0;
const endpoint = createServer(async (req, res) => {
  if (req.url !== '/v1/responses' || req.method !== 'POST' || req.headers.authorization) {
    res.writeHead(400).end();
    return;
  }
  let body = '';
  for await (const chunk of req) body += chunk;
  const request = JSON.parse(body);
  if (!request.stream || request.store || !JSON.stringify(request.input).includes('Reply with ready')) {
    res.writeHead(400).end();
    return;
  }
  offeredTools = request.tools?.length ?? 0;
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (type, data) => res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n');
  send('response.created', { response: { id: 'resp_test', status: 'in_progress' } });
  const item = { id: 'msg_test', type: 'message', role: 'assistant', content: [] };
  send('response.output_item.added', { output_index: 0, item });
  send('response.output_text.delta', { item_id: item.id, output_index: 0, content_index: 0, delta: 'ready' });
  // Hold the second response open to check turn/interrupt.
  if (++requests === 2) return;
  item.content.push({ type: 'output_text', text: 'ready' });
  send('response.output_item.done', { output_index: 0, item });
  send('response.completed', { response: { id: 'resp_test', status: 'completed', output: [item] } });
  res.end();
});

let proc;
try {
  endpoint.listen(0, '127.0.0.1');
  await once(endpoint, 'listening');
  const provider = 'model_providers.harness203_test.';
  // Both HOME and CODEX_HOME are empty. Never inherit credentials, MCP or project settings.
  proc = spawn('codex', ['app-server', '--listen', 'stdio://',
    '-c', 'model_provider="harness203_test"',
    '-c', provider + 'name="Harness203 offline"',
    '-c', provider + 'base_url="http://127.0.0.1:' + endpoint.address().port + '/v1"',
    '-c', provider + 'wire_api="responses"',
    '-c', provider + 'requires_openai_auth=false',
    '-c', provider + 'supports_websockets=false',
    '-c', 'analytics.enabled=false',
  ], { cwd: home, env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: home }, stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: proc.stdout });
  const send = (msg) => proc.stdin.write(JSON.stringify(msg) + '\n');
  const timeout = setTimeout(() => proc.kill(), 20000);
  proc.once('exit', () => clearTimeout(timeout));
  proc.once('error', () => clearTimeout(timeout));
  await once(proc, 'spawn');
  send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'harness203', title: 'Harness203', version: '0.2.1' } } });
  let threadId, turnId, interrupted = false, completed = false, streamed = false;
  const start = (id) => send({ id, method: 'turn/start', params: { threadId, input: [{ type: 'text', text: 'Reply with ready' }] } });
  for await (const line of lines) {
    const { id, method, params, result, error } = JSON.parse(line);
    if (error) throw new Error('RPC ' + id + ' failed with code ' + error.code);
    if (method && id != null) throw new Error('Unexpected server request ' + method);
    if (id === 1) {
      send({ method: 'initialized' });
      send({ id: 2, method: 'thread/start', params: {
        modelProvider: 'harness203_test', model: 'gpt-5.4', cwd: home, ephemeral: true,
        sandbox: 'read-only', approvalPolicy: 'never',
      } });
    } else if (id === 2) {
      threadId = result.thread.id;
      start(3);
    } else if (id === 3 || id === 4) {
      turnId = result.turn.id;
    } else if (method === 'item/agentMessage/delta' && params.turnId === turnId) {
      assert.equal(params.delta, 'ready');
      if (completed) send({ id: 5, method: 'turn/interrupt', params: { threadId, turnId } });
      else streamed = true;
    } else if (method === 'turn/completed' && params.turn.id === turnId) {
      if (completed) {
        assert.equal(params.turn.status, 'interrupted');
        interrupted = true;
        break;
      }
      assert.equal(params.turn.status, 'completed');
      completed = true;
      start(4);
    }
  }
  assert.ok(streamed && completed && interrupted && requests === 2);
  console.log('PASS Codex app-server streamed and interrupted an offline turn. Built-in tool entries offered:', offeredTools);
} finally {
  if (proc?.pid && proc.exitCode === null && !proc.signalCode) {
    proc.kill();
    await once(proc, 'exit');
  }
  endpoint.close();
  endpoint.closeAllConnections();
  await rm(home, { recursive: true, force: true });
}
