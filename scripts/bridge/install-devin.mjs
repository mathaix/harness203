// Install or remove the Devin helper for this macOS user and this extension
// folder. It has its own name and folder, so the ChatGPT companion is untouched.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') throw new Error('This helper requires macOS.');
const support = join(homedir(), 'Library/Application Support');
const hosts = join(support, 'Google/Chrome/NativeMessagingHosts');
const name = 'com.claramap.harness203.devin';
const registration = join(hosts, name + '.json');
const extension = realpathSync(fileURLToPath(new URL('../../extension', import.meta.url)));
const id = createHash('sha256').update(extension).digest('hex').slice(0, 32)
  .replace(/./g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
const origin = `chrome-extension://${id}/`;
const dir = join(support, 'Harness203', id, 'devin');
const path = join(dir, 'helper');
const ours = () => {
  try { return JSON.parse(readFileSync(registration, 'utf8')).path === path; } catch { return false; }
};

if (process.argv.includes('--remove')) {
  if (ours()) rmSync(registration);
  rmSync(dir, { recursive: true, force: true });
  console.log('Removed the Devin helper and its saved sign-in.');
} else {
  if (existsSync(registration) && !ours()) throw new Error('Another Harness203 installation already owns this browser registration. Remove it first.');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  mkdirSync(hosts, { recursive: true, mode: 0o700 });
  for (const file of ['devin.mjs', 'devin-mcp.mjs']) copyFileSync(fileURLToPath(new URL(file, import.meta.url)), join(dir, file));
  writeFileSync(join(dir, 'origin'), origin, { mode: 0o600 });
  const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  writeFileSync(path, `#!/bin/sh\nunset NODE_OPTIONS NODE_PATH\nexec ${quote(process.execPath)} ${quote(join(dir, 'devin.mjs'))} "$@"\n`, { mode: 0o700 });
  // Chrome must never see a partial registration.
  const staged = registration + '.' + process.pid;
  writeFileSync(staged, JSON.stringify({ name, description: 'Harness203 Devin helper', path, type: 'stdio', allowed_origins: [origin] }, null, 2), { mode: 0o600 });
  renameSync(staged, registration);
  console.log(`Installed the Devin helper for Google Chrome (${id}).`);
}
