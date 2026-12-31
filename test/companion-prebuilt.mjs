// A release download installs with the helper it carries and no compiler. macOS only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (process.platform !== 'darwin') process.exit(0);
const home = mkdtempSync(join(tmpdir(), 'h203-companion-'));
try {
  const pack = join(home, 'harness203-companion');
  mkdirSync(pack);
  for (const f of ['chatgpt.mjs', 'chatgpt-callback.mjs', 'install-chatgpt.mjs', 'keychain.swift'])
    copyFileSync(join('scripts/bridge', f), join(pack, f));
  writeFileSync(join(pack, 'keychain'), 'prebuilt');
  execFileSync(process.execPath, [join(pack, 'install-chatgpt.mjs'), '--store'], { env: { ...process.env, HOME: home }, stdio: 'pipe' });
  const id = 'hpheplhncejknajfdemooicnoafnligl';
  const support = join(home, 'Library/Application Support');
  assert.equal(readFileSync(join(support, 'Harness203', id, 'keychain'), 'utf8'), 'prebuilt');
  const host = JSON.parse(readFileSync(join(support, 'Google/Chrome/NativeMessagingHosts/com.claramap.harness203.store.json'), 'utf8'));
  assert.deepEqual(host.allowed_origins, ['chrome-extension://' + id + '/']);
  console.log('PASS companion-prebuilt');
} finally {
  rmSync(home, { recursive: true, force: true });
}
