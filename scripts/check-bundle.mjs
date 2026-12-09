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

const files = readdirSync('extension', { recursive: true })
  .map((f) => path.join('extension', f))
  .filter((f) => /\.(js|html)$/.test(f));

const found = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const [pattern, name] of banned) if (pattern.test(text)) found.push(`${file}: ${name}`);
}

if (!files.length) found.push('extension/ is empty: run `npm run build` first');
if (found.length) {
  console.error(found.join('\n'));
  process.exit(1);
}
console.log(`${files.length} built files checked: nothing runs remote code.`);
