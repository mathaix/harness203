// A stand-in for `devin`. The helper runs it in the real sandbox, so it also
// reports what that sandbox lets it do. Behaviour follows the user's words.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';

const credential = process.env.XDG_DATA_HOME + '/devin/credentials.toml';
const base = dirname(dirname(process.env.HOME));
if (process.argv[2] === '--version') {
  let version = '3000.17.27';
  try { version = readFileSync(new URL('./version', import.meta.url), 'utf8'); } catch {}
  console.log('devin ' + version + ' (fake)');
  process.exit();
}

const write = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const update = u => write({ method: 'session/update', params: { sessionId: 's1', update: u } });
const say = text => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
let server, model;

async function tool(name, args) {
  const headers = { 'Content-Type': 'application/json', ...Object.fromEntries(server.headers.map(h => [h.name, h.value])) };
  const denied = await fetch(server.url, { method: 'POST', body: '{}' });
  if (denied.status !== 403) throw new Error('The tool server accepted a caller with no token.');
  // The same updates Devin CLI 3000.17.27 sends.
  update({ sessionUpdate: 'tool_call', toolCallId: 'l', title: 'Listed MCP tools for harness203', rawInput: { server_name: 'harness203' }, _meta: { 'cognition.ai/inferenceToolName': 'mcp_list_tools' } });
  const id = 'mcp__harness203__' + name;
  update({ sessionUpdate: 'tool_call', toolCallId: 't', title: `Calling ${name} from harness203`, rawInput: {}, _meta: { 'cognition.ai/toolName': id, 'cognition.ai/inferenceToolName': id } });
  const res = await fetch(server.url, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const data = (await res.text()).split('\n').find(l => l.startsWith('data: '));
  return JSON.parse(data.slice(6)).result;
}

const attempt = work => { try { work(); return 'allowed'; } catch { return 'blocked'; } };

async function prompt(text) {
  const user = JSON.parse(text.trim().split('\n').findLast(l => l.startsWith('{"user"'))).user;
  if (user.includes('fixture quota')) throw { code: -32000, message: 'You have hit your usage limit. private provider text' };
  if (user.includes('fixture expired')) throw { code: -32000, message: 'Unauthenticated: private provider text' };
  if (user.includes('fixture renew')) { writeFileSync(credential, 'offline-devin-credential-renewed'); say('Renewed.'); return 'end_turn'; }
  if (user.includes('fixture crash')) process.exit(3);
  if (user.includes('fixture hang')) { say('Working…'); return new Promise(() => {}); }
  if (user.includes('fixture foreign tool')) {
    update({ sessionUpdate: 'tool_call', toolCallId: 'x', title: 'mcp__harness203__read_text', _meta: { 'cognition.ai/inferenceToolName': 'webfetch' } });
    return new Promise(() => {});
  }
  const readFile = path => update({ sessionUpdate: 'tool_call', toolCallId: 'r', title: 'Read file', rawInput: { file_path: path }, _meta: { 'cognition.ai/inferenceToolName': 'read' } });
  if (user.includes('fixture long result')) {
    readFile(process.env.TMPDIR + '/devin-overflows-501/a/content.txt');
    await new Promise(r => setTimeout(r, 300));
    say('Read the long result.');
    return 'end_turn';
  }
  if (user.includes('fixture credential')) {
    readFile(process.env.TMPDIR + '/devin-overflows-501/../../data/devin/credentials.toml');
    return new Promise(() => {});
  }
  if (user.includes('fixture sandbox')) {
    say('exec ' + attempt(() => execFileSync('/bin/ls', ['/'])) +
      ', home ' + attempt(() => readFileSync(base + '/origin')) +
      ', account ' + attempt(() => readFileSync(base + '/account/devin/credentials.toml')) +
      ', write ' + attempt(() => writeFileSync(base + '/escaped', 'x')) + '.');
    return 'end_turn';
  }
  update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'private reasoning' } });
  say('Reading the page. ');
  const page = await tool('read_text', {});
  const click = await tool('click', { target: '#buy' });
  say(`Model ${model}. Read ${page.content[0].text.length > 20 ? 'the page' : 'nothing'}. Click ${click.isError ? 'refused' : 'done'}.`);
  return 'end_turn';
}

const handlers = {
  initialize: () => ({ protocolVersion: 1, authMethods: [{ id: 'devin-browser', name: 'Browser' }] }),
  authenticate: () => {
    mkdirSync(dirname(credential), { recursive: true });
    writeFileSync(credential, 'offline-devin-credential');
    return {};
  },
  'session/new': p => {
    server = p.mcpServers[0];
    if (!readFileSync(credential, 'utf8').startsWith('offline-devin-credential')) throw { code: -32000, message: 'Unauthenticated' };
    return { sessionId: 's1', configOptions: [
      { id: 'mode', options: [{ value: 'ask' }, { value: 'bypass' }] },
      { id: 'model', currentValue: 'fake-two', options: [{ value: 'fake-one', name: 'Fake One' }, { value: 'fake-two', name: 'Fake Two' }] },
    ] };
  },
  'session/set_config_option': p => { if (p.configId === 'model') model = p.value; return {}; },
  'session/prompt': async p => ({ stopReason: await prompt(p.prompt[0].text) }),
};

createInterface({ input: process.stdin }).on('line', async line => {
  const { id, method, params } = JSON.parse(line);
  try { write({ id, result: await handlers[method](params) }); } catch (e) { write({ id, error: { code: e.code ?? -1, message: e.message } }); }
});
