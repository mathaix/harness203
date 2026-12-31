// A Store install has a stable ID. Only unpacked builds derive it from a path.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') throw new Error('This companion requires macOS.');
const browser = 'Google/Chrome';
const support = join(homedir(), 'Library/Application Support');
const hosts = join(support, browser, 'NativeMessagingHosts');
const args = process.argv.slice(2);
// Every Chrome Web Store install has this ID. --store-id is for a test listing.
const listed = 'hpheplhncejknajfdemooicnoafnligl';
const plain = args.length === 1 && args[0] === '--store';
if (args.length && !plain && (args.length !== 2 || args[0] !== '--store-id' || !/^[a-p]{32}$/.test(args[1])))
  throw new Error('Use --store, or --store-id followed by the 32-letter ID from Harness203.');
const storeId = plain ? listed : args[1];
const name = storeId ? 'com.claramap.harness203.store' : 'com.claramap.harness203';
const registration = join(hosts, name + '.json');
const id = storeId ?? createHash('sha256').update(realpathSync(fileURLToPath(new URL('../../extension', import.meta.url)))).digest('hex').slice(0, 32)
  .replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
const origin = 'chrome-extension://' + id + '/';
const dir = join(support, 'Harness203', id);
const path = join(dir, 'companion');
mkdirSync(dir, { recursive: true, mode: 0o700 });
mkdirSync(hosts, { recursive: true, mode: 0o700 });
const source = file => fileURLToPath(new URL(file, import.meta.url));
const keychain = join(dir, 'keychain');
// Keep the same executable across installs so Keychain recognizes it.
if (!existsSync(keychain) || !existsSync(join(dir, 'keychain.swift')) ||
    !readFileSync(source('keychain.swift')).equals(readFileSync(join(dir, 'keychain.swift')))) {
  // A release download carries the helper already built. A source checkout compiles it.
  if (existsSync(source('keychain'))) copyFileSync(source('keychain'), keychain);
  else execFileSync('/usr/bin/swiftc', [source('keychain.swift'), '-o', keychain]);
  chmodSync(keychain, 0o700);
  copyFileSync(source('keychain.swift'), join(dir, 'keychain.swift'));
}
for (const file of ['chatgpt.mjs', 'chatgpt-callback.mjs']) copyFileSync(source(file), join(dir, file));
writeFileSync(join(dir, 'origin'), origin, { mode: 0o600 });
const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";
writeFileSync(path, '#!/bin/sh\nunset NODE_OPTIONS NODE_PATH\nexec ' + quote(process.execPath) +
  ' ' + quote(join(dir, 'chatgpt.mjs')) + ' "$@"\n', { mode: 0o700 });
const manifest = { name, description: 'Harness203 ChatGPT sign-in', path, type: 'stdio', allowed_origins: [origin] };
// Publish the complete file in one step. A concurrent install cannot replace
// another extension's registration, and Chrome never sees partial JSON.
const staging = mkdtempSync(join(hosts, '.harness203-'));
try {
  const file = join(staging, 'manifest');
  writeFileSync(file, JSON.stringify(manifest, null, 2), { mode: 0o600, flag: 'wx' });
  try {
    linkSync(file, registration);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const saved = JSON.parse(readFileSync(registration, 'utf8'));
    if (saved.name !== name || saved.type !== manifest.type || saved.path !== path ||
        saved.allowed_origins?.length !== 1 || saved.allowed_origins[0] !== origin)
      throw new Error('Another Harness203 installation already owns this browser registration.');
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
console.log('Installed the Harness203 companion for ' + browser + ' (' + id + ').');
