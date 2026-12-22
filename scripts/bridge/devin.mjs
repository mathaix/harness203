// Native Messaging host for a Devin subscription. Chrome starts one per
// request and closing the port ends it. Devin runs as a sandboxed child whose
// only useful tools are the ones the panel offers. This file relays them and
// decides no permission: the panel asks the user before anything acts.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveTools } from './devin-mcp.mjs';

const root = dirname(realpathSync(fileURLToPath(import.meta.url)));
const origin = readFileSync(join(root, 'origin'), 'utf8');
if (!/^chrome-extension:\/\/[a-p]{32}\/$/.test(origin) || process.argv[2] !== origin) process.exit(1);

// Harness203 has its own Devin sign-in. It never reads the CLI's credentials.
const account = join(root, 'account');
const saved = join(account, 'devin/credentials.toml');
const TESTED = [3000, 17];
const SERVER = 'harness203';

class Failure extends Error {
  constructor(code) { super(code); this.code = code; }
}

const send = (value) => {
  const body = Buffer.from(JSON.stringify(value));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([header, body]));
};

function findDevin() {
  const paths = ['/opt/homebrew/bin/devin', '/usr/local/bin/devin', join(homedir(), '.local/bin/devin')];
  const found = paths.find((p) => p && existsSync(p));
  if (!found) throw new Failure('missing');
  return realpathSync(found);
}

const DENIED = ['write', 'edit', 'apply_patch', 'notebook_read', 'notebook_edit', 'grep', 'glob', 'exec', 'get_output',
  'write_to_process', 'kill_shell', 'webfetch', 'run_subagent', 'read_subagent', 'request_scope', 'skill', 'Write(/**)',
  ...['Applications', 'Library', 'System', 'Volumes', 'etc', 'opt', 'private', 'tmp', 'usr', 'var'].map((d) => `Read(/${d}/**)`)];
// Devin saves a long tool result to a file here and reads it back in parts.
const overflow = (dir) => join(dir, 'tmp/devin-overflows-');
const configFor = (dir) => ({
  permission_mode: 'normal', subagents_enabled: false, auto_update: false,
  permissions: { allow: [`mcp__${SERVER}__*`, `Read(${overflow(dir)}*/**)`], deny: [...DENIED, `Read(${dir}/data/**)`, `Read(${dir}/config/**)`], ask: [] },
  read_config_from: Object.fromEntries(['agents_standard', 'cursor', 'windsurf', 'claude', 'copilot', 'codex', 'kiro', 'opencode', 'zed', 'cloud'].map((k) => [k, false])),
});

// Later rules win. Devin may not start a program, read this user's files or
// write outside its own temporary folder, whatever its own settings say.
const PROFILE = `(version 1)
(allow default)
(deny process-exec*)
(allow process-exec* (literal (param "DEVIN")))
(deny file-read* (subpath "/Users") (subpath "/Volumes") (subpath "/private/tmp") (subpath "/private/var/folders"))
(allow file-read-metadata)
(allow file-read* (subpath (param "RUN")) (literal (param "DEVIN")))
(deny file-write*)
(allow file-write* (subpath (param "RUN")) (literal "/dev/null"))
(deny appleevent-send)
(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.pasteboard.1") (global-name "com.apple.coreservices.launchservicesd"))
`;

const children = new Set();
const runs = new Set();
const lent = new Map();
function lendCredential(dir) {
  lent.set(dir, readFileSync(saved));
  writeFileSync(join(dir, 'data/devin/credentials.toml'), lent.get(dir), { mode: 0o600 });
}

// Keep a sign-in Devin renewed, unless the user has since signed out or in again.
function keepRenewed(dir) {
  try {
    const before = lent.get(dir);
    const renewed = before && readFileSync(join(dir, 'data/devin/credentials.toml'));
    if (!renewed?.length || renewed.equals(before) || !readFileSync(saved).equals(before)) return;
    const staged = saved + '.' + process.pid;
    writeFileSync(staged, renewed, { mode: 0o600 });
    renameSync(staged, saved);
  } catch {}
}

// The panel closes the port as soon as it has its answer, so this is the usual ending.
function cleanUp() {
  for (const child of children) child.kill('SIGKILL');
  for (const dir of runs) endRun(dir);
}
process.on('exit', cleanUp);
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(0));

function environment(dir, data) {
  return {
    PATH: '/usr/bin:/bin', HOME: dir, USER: process.env.USER, LANG: 'en_US.UTF-8', TMPDIR: join(dir, 'tmp'), DEVIN_NO_TRAY: '1',
    XDG_CONFIG_HOME: join(dir, 'config'), XDG_DATA_HOME: data, XDG_CACHE_HOME: join(dir, 'cache'),
  };
}

function newRun() {
  mkdirSync(join(root, 'runs'), { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(root, 'runs', 'run-'));
  runs.add(dir);
  for (const d of ['config/devin', 'data/devin', 'cache', 'tmp', 'work']) mkdirSync(join(dir, d), { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, 'config/devin/config.json'), JSON.stringify(configFor(dir)));
  return dir;
}

function endRun(dir) {
  keepRenewed(dir);
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  runs.delete(dir);
}

function version(devin, dir) {
  return new Promise((resolve, reject) => {
    const child = spawn(devin, ['--version'], { env: environment(dir, join(dir, 'data')), stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => reject(new Failure('missing')));
    child.on('close', () => {
      const [, major, minor, rest] = out.match(/(\d+)\.(\d+)(\.[\d.]+)?/) ?? [];
      if (!major || +major < TESTED[0] || (+major === TESTED[0] && +minor < TESTED[1])) return reject(new Failure('version'));
      resolve(`${major}.${minor}${rest ?? ''}`);
    });
  });
}

// One Agent Client Protocol connection over the child's standard streams.
function connect(devin, dir, { data = join(dir, 'data'), sandboxed = true, onUpdate = () => {}, onPermission = () => null } = {}) {
  const args = ['acp', '--process-model', 'in-process'];
  const child = sandboxed
    ? spawn('/usr/bin/sandbox-exec', ['-D', 'RUN=' + dir, '-D', 'DEVIN=' + devin, '-p', PROFILE, devin, ...args],
      { cwd: join(dir, 'work'), env: environment(dir, data), stdio: ['pipe', 'pipe', 'ignore'] })
    : spawn(devin, args, { cwd: join(dir, 'work'), env: environment(dir, data), stdio: ['pipe', 'pipe', 'ignore'] });
  children.add(child);
  const waiting = new Map();
  let id = 0;
  let buffer = '';
  const write = (m) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  child.stdin.on('error', () => {});
  const ended = () => {
    children.delete(child);
    for (const { reject } of waiting.values()) reject(new Failure('stopped'));
    waiting.clear();
  };
  child.on('error', ended);
  child.on('close', ended);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      if (m.method === 'session/update') onUpdate(m.params.update);
      else if (m.method === 'session/request_permission') {
        const optionId = onPermission(m.params);
        write({ id: m.id, result: { outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' } } });
      } else if (m.method && m.id != null) write({ id: m.id, error: { code: -32601, message: 'Not supported.' } });
      else if (waiting.has(m.id)) {
        const { resolve, reject } = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.error) reject(Object.assign(new Failure('agent'), { detail: JSON.stringify(m.error) }));
        else resolve(m.result);
      }
    }
  });
  const request = (method, params) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    write({ id, method, params });
  });
  return {
    request,
    kill: () => child.kill('SIGKILL'),
    start: () => request('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'harness203', version: '1' } }),
  };
}

async function loadModels(devin) {
  const dir = newRun();
  lendCredential(dir);
  const agent = connect(devin, dir);
  try {
    await agent.start();
    const session = await agent.request('session/new', { cwd: join(dir, 'work'), mcpServers: [] });
    const choice = session.configOptions?.find((o) => o.id === 'model');
    const options = (choice?.options ?? []).flatMap((o) => o.options ?? [o]);
    return { models: options.map((o) => ({ id: o.value, name: o.name })), current: choice?.currentValue || '' };
  } finally {
    agent.kill();
    endRun(dir);
  }
}

async function check() {
  const dir = newRun();
  let devin, found;
  try {
    devin = findDevin();
    found = await version(devin, dir);
  } finally {
    endRun(dir);
  }
  if (!existsSync(saved)) return { version: found, signedIn: false };
  return { version: found, signedIn: true, ...await loadModels(devin) };
}

// Sign-in opens the user's browser, so it runs outside the sandbox. It is a
// separate process that never receives a prompt, a tool or page content.
async function login() {
  const devin = findDevin();
  const dir = newRun();
  mkdirSync(account, { recursive: true, mode: 0o700 });
  const agent = connect(devin, dir, { data: account, sandboxed: false });
  try {
    await version(devin, dir);
    const { authMethods } = await agent.start();
    if (!authMethods?.some((m) => m.id === 'devin-browser')) throw new Failure('version');
    await agent.request('authenticate', { methodId: 'devin-browser' });
    if (!existsSync(saved)) throw new Failure('signin');
  } finally {
    agent.kill();
    rmSync(dir, { recursive: true, force: true });
    runs.delete(dir);
    for (const f of existsSync(join(account, 'devin')) ? readdirSync(join(account, 'devin')) : []) {
      if (f !== 'credentials.toml') rmSync(join(account, 'devin', f), { recursive: true, force: true });
    }
  }
  return check();
}

function logout() {
  rmSync(account, { recursive: true, force: true });
  return { signedIn: false };
}

let results;

async function run({ model, prompt, tools }) {
  if (!existsSync(saved)) throw new Failure('signin');
  const devin = findDevin();
  const dir = newRun();
  lendCredential(dir);
  const names = new Set(tools.map((t) => `mcp__${SERVER}__${t.name}`));
  const server = await serveTools(tools, (call) => send({ type: 'tool', ...call }));
  results = server.finish;
  let agent, foreign;
  // Go by Devin's own tool IDs. A title is display text the model can influence.
  const isOurs = (call) => {
    const ids = ['cognition.ai/toolName', 'cognition.ai/inferenceToolName'].map((k) => call._meta?.[k]).filter((v) => v != null);
    if (ids.length && ids.every((v) => v === 'mcp_list_tools')) return call.rawInput?.server_name === SERVER;
    const path = call.rawInput?.file_path;
    if (ids.length && ids.every((v) => v === 'read')) return typeof path === 'string' && normalize(path).startsWith(overflow(dir));
    return ids.length > 0 && ids.every((v) => names.has(v));
  };
  try {
    await version(devin, dir);
    agent = connect(devin, dir, {
      onUpdate: (u) => {
        if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') send({ type: 'text', text: u.content.text });
        else if (u.sessionUpdate === 'agent_thought_chunk') send({ type: 'thinking' });
        // Fail closed if a Devin update adds a tool these settings do not cover.
        else if (u.sessionUpdate === 'tool_call' && !isOurs(u)) {
          foreign = true;
          agent.kill();
        }
      },
      onPermission: ({ toolCall, options }) => isOurs(toolCall) ? options.find((o) => o.kind === 'allow_once')?.optionId : options.find((o) => o.kind === 'reject_once')?.optionId,
    });
    await agent.start();
    const session = await agent.request('session/new', { cwd: join(dir, 'work'), mcpServers: tools.length
      ? [{ type: 'http', name: SERVER, url: server.url, headers: [{ name: 'Authorization', value: 'Bearer ' + server.token }] }] : [] });
    const set = (configId, value) => agent.request('session/set_config_option', { sessionId: session.sessionId, configId, value });
    if (model) await set('model', model);
    const done = await agent.request('session/prompt', { sessionId: session.sessionId, prompt: [{ type: 'text', text: prompt }] });
    send({ type: 'done', reason: done.stopReason });
  } catch (error) {
    throw foreign ? new Failure('isolation') : error;
  } finally {
    agent?.kill();
    server.close();
    endRun(dir);
  }
}

function codeOf(error) {
  if (error.code && error.code !== 'agent') return error.code;
  const text = String(error.detail ?? '');
  if (/quota|usage limit|limit reached|out of credit|insufficient|billing|429/i.test(text)) return 'limit';
  if (/unauthenticated|not logged in|unauthorized|authenticat|\b401\b/i.test(text)) return 'signin';
  return 'failed';
}

const ops = { check, login, logout, run };
let busy = false;
let frame = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  frame = Buffer.concat([frame, chunk]);
  while (frame.length >= 4) {
    const size = frame.readUInt32LE();
    if (!size || size > 64 * 1024 * 1024) process.exit(1);
    if (frame.length < size + 4) return;
    let message;
    try { message = JSON.parse(frame.subarray(4, size + 4)); } catch { process.exit(1); }
    frame = frame.subarray(size + 4);
    if (message.op === 'result') { results?.(message); continue; }
    if (busy || !Object.hasOwn(ops, message.op)) process.exit(1);
    busy = true;
    Promise.resolve().then(() => ops[message.op](message))
      .then((value) => { if (value) send({ type: 'value', value }); })
      .catch((error) => send({ type: 'error', code: codeOf(error) }))
      .finally(() => { busy = false; });
  }
});
// Chrome closes the port when the user presses Stop or closes the panel.
process.stdin.on('end', () => process.exit(0));
process.stdout.on('error', () => process.exit(0));
