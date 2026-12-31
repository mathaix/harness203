// Fails if the built extension could run code that was not shipped with it.
// The Web Store forbids it, and so does rule 9 in AGENTS.md. Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const banned = [
  [/\beval\s*\(/, 'eval('],
  [/\bnew Function\b/, 'new Function'],
  [/\bimportScripts\s*\(\s*['"`]https?:/, 'importScripts from the network'],
  [/<script[^>]+src=["']?https?:/i, 'a script tag loaded from the network'],
];

const store = process.argv[2] === '--store';
const folder = store && process.argv[3] ? process.argv[3] : 'extension';
const files = readdirSync(folder, { recursive: true })
  .map((f) => path.join(folder, f))
  .filter((f) => /\.(js|html)$/.test(f));

const found = [];
let production = false;
if (store && JSON.parse(readFileSync(path.join(folder, 'manifest.json'), 'utf8')).key)
  found.push('The Store manifest must not pin a development ID.');
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (store) {
    if (file.endsWith('.js')) {
      for (const [, , url] of text.matchAll(/(["'])(https:\/\/[^\s"'\\]+)\1/g)) {
        if (url === 'https://harness203.dev/api/harnesscloud') production = true;
      }
    }
    if (/staging\.harness203\.dev|127\.0\.0\.1:(?:8787|8790)|Create test account|Developer fixtures/.test(text))
      found.push(file + ': development Cloud target or sign-in controls');
  }
  for (const [pattern, name] of banned) if (pattern.test(text)) found.push(`${file}: ${name}`);
}

if (store && !production) found.push('Missing production Cloud target.');
if (!files.length) found.push('extension/ is empty: run `npm run build` first');
if (found.length) {
  console.error(found.join('\n'));
  process.exit(1);
}
console.log(`${files.length} built files checked: nothing runs remote code.`);
