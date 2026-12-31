// Run on a Mac with the Command Line Tools. Installs in a disposable HOME.
// The test never starts the native host or opens Keychain.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('Finder setup registers only the official Store extension', { skip: process.platform !== 'darwin' }, t => {
  const home = mkdtempSync(join(tmpdir(), 'h203 Mac setup '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const setup = resolve('Install ChatGPT for Chrome.command');
  const options = { cwd: home, env: { HOME: home, PATH: process.env.PATH }, stdio: 'pipe' };
  const install = () => execFileSync(setup, [], options);
  const support = join(home, 'Library/Application Support');
  const hosts = join(support, 'Google/Chrome/NativeMessagingHosts');
  const registration = join(hosts, 'com.claramap.harness203.store.json');
  const id = 'hpheplhncejknajfdemooicnoafnligl';
  const folder = join(support, 'Harness203', id);

  assert.throws(() => execFileSync(process.execPath, [resolve('scripts/bridge/install-chatgpt.mjs'),
    '--store', 'abcdefghijklmnop'.repeat(2)], options), /Use --store/);
  assert.throws(() => readFileSync(registration), { code: 'ENOENT' });
  install();
  const original = readFileSync(registration, 'utf8');
  const host = JSON.parse(original);
  assert.equal(host.name, 'com.claramap.harness203.store');
  assert.deepEqual(host.allowed_origins, ['chrome-extension://' + id + '/']);
  assert.equal(host.path, join(folder, 'companion'));
  assert.equal(readFileSync(join(folder, 'origin'), 'utf8'), host.allowed_origins[0]);
  assert.ok(!existsSync(join(hosts, 'com.claramap.harness203.json')));
  install();
  assert.equal(readFileSync(registration, 'utf8'), original);
  const different = JSON.stringify({ ...host, path: '/other/companion' });
  const conflict = join(home, 'other-installation.json');
  writeFileSync(conflict, different, { flag: 'wx' });
  renameSync(conflict, registration);
  assert.throws(install, /already owns this browser registration/);
  assert.equal(readFileSync(registration, 'utf8'), different);
});
