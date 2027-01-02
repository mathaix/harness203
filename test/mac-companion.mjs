// Test the extracted package. No installer invocation, real OAuth or Keychain calls.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, after } from 'node:test';
import { random } from '../src/panel/pkce.js';

const version = JSON.parse(readFileSync('package.json')).version;
const pkg = 'dist/mac/Harness203-Mac-' + version + '-unsigned.pkg';
const origin = 'chrome-extension://hpheplhncejknajfdemooicnoafnligl/';
const name = 'com.claramap.harness203.store';
const path = '/Library/Application Support/Harness203/ChatGPT/companion';
const manifest = '/Library/Google/Chrome/NativeMessagingHosts/' + name + '.json';
const dir = mkdtempSync(join(tmpdir(), 'h203-package-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const expanded = join(dir, 'expanded');
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' });
run('pkgutil', '--expand-full', pkg, expanded);
const root = join(expanded, 'ChatGPT.pkg', 'Payload');
const binary = root + path;

test('ChatGPT component contains only its Store registration and a universal executable', () => {
  assert.deepEqual(run('find', root, '!', '-type', 'd').trim().split('\n').sort(), [binary, root + manifest]);
  assert.deepEqual(JSON.parse(readFileSync(root + manifest)), {
    name, type: 'stdio', description: 'Harness203 ChatGPT sign-in', path, allowed_origins: [origin],
  });
  assert.equal(statSync(binary).mode & 0o777, 0o755);
  assert.equal(statSync(root + manifest).mode & 0o777, 0o644);
  run('codesign', '--verify', '--strict', '--all-architectures', binary);
  run('lipo', binary, '-verify_arch', 'arm64', 'x86_64');
  for (const line of run('otool', '-arch', 'all', '-L', binary).split('\n').filter(l => l.startsWith('\t'))) {
    assert.match(line, /^\t\/(usr\/lib|System\/Library)\//);
  }
  const metadata = readFileSync(join(expanded, 'ChatGPT.pkg', 'PackageInfo'), 'utf8');
  assert.ok(metadata.includes('version="' + version + '"'));
  assert.doesNotMatch(metadata, /<scripts/);
  assert.match(readFileSync(join(expanded, 'Distribution'), 'utf8'), /enable_localSystem="true"/);
});

function frame(message) {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}

test('wrong origin, unknown action, invalid state, invalid slot and bad frames fail closed', () => {
  const valid = frame({ op: 'login', state: random() });
  for (const [caller, input] of [
    [origin + 'other', valid], [origin, frame({ op: 'other' })],
    [origin, frame({ op: 'login', state: 'short' })],
    [origin, frame({ op: 'login', state: random(), clientId: 'dynamic_agent_client' })],
    [origin, frame({ op: 'get', slot: 'invalid' })],
    [origin, Buffer.alloc(4)], [origin, Buffer.from([1, 0, 1, 0])], [origin, valid.subarray(0, 6)],
  ]) {
    const result = spawnSync(binary, [caller], { input, timeout: 5000 });
    assert.equal(result.status, 1);
    assert.equal(result.stdout.length + result.stderr.length, 0);
  }
});

test('one installer offers independent helpers and gates Apple on macOS 26 and Apple silicon', () => {
  const xml = readFileSync(join(expanded, 'Distribution'), 'utf8');
  assert.match(xml, /choice id="chat"/);
  assert.match(xml, /choice id="apple"[^>]*start_selected="supportsApple\(\)"/);
  assert.match(xml, /system.compareVersions\(system.version.ProductVersion, "26.0"\) >= 0/);
  assert.match(xml, /system.sysctl\("hw.optional.arm64"\)/);
  const apple = join(expanded, 'Apple.pkg');
  const files = join(apple, 'Payload');
  const id = 'com.claramap.harness203.apple';
  const app = '/Library/Application Support/Harness203/Apple/companion';
  const registration = '/Library/Google/Chrome/NativeMessagingHosts/' + id + '.json';
  assert.deepEqual(run('find', files, '!', '-type', 'd').trim().split('\n').sort(), [files + app, files + registration]);
  assert.deepEqual(JSON.parse(readFileSync(files + registration)), {
    name: id, type: 'stdio', description: 'Harness203 on-device Apple Intelligence', path: app, allowed_origins: [origin],
  });
  assert.doesNotMatch(readFileSync(join(apple, 'PackageInfo'), 'utf8'), /<scripts/);
  run('codesign', '--verify', '--strict', files + app);
  assert.equal(run('lipo', '-archs', files + app).trim(), 'arm64');
  if (process.arch === 'arm64' && parseInt(run('sw_vers', '-productVersion')) >= 26) {
    for (const [caller, message] of [[origin + 'other', { op: 'status' }], [origin, { op: 'login' }],
      [origin, { op: 'get', slot: 'invalid' }], [origin, { op: 'generate', prompt: 'missing fields' }]]) {
      const result = spawnSync(files + app, [caller], { input: frame(message), timeout: 5000 });
      assert.equal(result.status, 1);
      assert.equal(result.stdout.length, 0);
    }
  }
});

async function login(t, clientId) {
  const state = random();
  const child = spawn(binary, [origin], { timeout: 10000 });
  t.after(() => child.kill());
  const exit = once(child, 'close');
  child.stderr.setEncoding('utf8');
  let errors = '';
  child.stderr.on('data', text => { errors += text; });
  const input = frame({ op: 'login', state, clientId });
  child.stdin.write(input.subarray(0, 2));
  child.stdin.write(input.subarray(2));
  async function* messages() {
    let data = Buffer.alloc(0);
    for await (const chunk of child.stdout) {
      data = Buffer.concat([data, chunk]);
      while (data.length >= 4 && data.length >= data.readUInt32LE() + 4) {
        const end = data.readUInt32LE() + 4;
        yield JSON.parse(data.subarray(4, end));
        data = data.subarray(end);
      }
    }
    assert.equal(data.length, 0);
  }
  const output = messages();
  const { redirect } = (await output.next()).value;
  assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  async function finish(expected) {
    if (expected) assert.deepEqual((await output.next()).value, expected);
    else child.stdin.end();
    assert.equal((await output.next()).done, true);
    assert.deepEqual(await exit, [0, null]);
    assert.equal(errors, '');
  }
  return { redirect, state, finish, pid: child.pid };
}

async function callback(url, expected, options = {}) {
  const req = request(url, { agent: false, ...options });
  req.end();
  const [res] = await once(req, 'response');
  assert.equal(res.statusCode, expected);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  let text = '';
  for await (const chunk of res) text += chunk;
  assert.doesNotMatch(text, /synthetic/);
}

test('first sign-in binds only IPv4 loopback and ignores unrelated callbacks', async t => {
  const { state, redirect, finish, pid } = await login(t);
  const listeners = run('/usr/sbin/lsof', '-a', '-nP', '-p', String(pid), '-iTCP', '-sTCP:LISTEN', '-Fn');
  assert.deepEqual(listeners.split('\n').filter(l => l.startsWith('n')), ['n' + new URL(redirect).host]);
  const url = redirect + '?state=' + state + '&code=synthetic%2Bcode&client_id=assigned&iss=https%3A%2F%2Fauth.openai.com';
  await callback(url.replace(state, random()), 400);
  await callback(url + '&state=' + state, 400);
  await callback(url.replace('/auth/', '/other/'), 400);
  await callback(url, 400, { headers: { Host: 'example.invalid' } });
  await callback(url, 400, { method: 'POST' });
  await callback(url, 200);
  await finish({ code: 'synthetic+code', clientId: 'assigned' });
});

test('large loopback cookies work and oversized headers cannot finish sign-in', async t => {
  const { state, redirect, finish } = await login(t, 'previous');
  const url = redirect + '?state=' + state + '&code=synthetic';
  const cookies = kib => ({ headers: { Cookie: 'local=' + 'x'.repeat(kib * 1024) } });
  await callback(url, 431, cookies(68));
  await callback(url.replace(state, random()), 400, cookies(24));
  await callback(url, 200, cookies(24));
  await finish({ code: 'synthetic', clientId: 'previous' });
});

test('returning sign-in keeps the previous client ID', async t => {
  const { state, redirect, finish } = await login(t, 'previous');
  await callback(redirect + '?state=' + state + '&code=synthetic', 200);
  await finish({ code: 'synthetic', clientId: 'previous' });
});

test('closing the Chrome port ends the listener without a response', async t => {
  const { finish } = await login(t);
  await finish();
});

for (const query of ['client_id=wrong', 'iss=other', 'code=duplicate', 'error=denied', 'client_id=previous&client_id=previous']) {
  test('reject ' + query, async t => {
    const { state, redirect, finish } = await login(t, 'previous');
    await callback(redirect + '?state=' + state + '&code=synthetic&' + query, 400);
    await finish({ error: true });
  });
}
