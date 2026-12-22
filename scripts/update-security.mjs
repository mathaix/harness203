// Keeps what read_security knows up to date. It changes data files only, for a person to review.
//   node scripts/update-security.mjs libraries   rewrites src/panel/library-flaws.json from Retire.js
//   node scripts/update-security.mjs owasp       prints what a newer OWASP ASVS changes, and edits nothing
// Both print Markdown, and print nothing when there is no change.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const FLAWS = new URL('../src/panel/library-flaws.json', import.meta.url);
const RULES = new URL('../skills/security-check/references/rules.json', import.meta.url);
const SOURCE = 'https://raw.githubusercontent.com/RetireJS/retire.js/master/repository/jsrepository-v4.json';
const ASVS = 'https://github.com/OWASP/ASVS';
const VERSION = '[0-9][0-9.a-z_\\-]+';
const SEVERITIES = ['low', 'medium', 'high', 'critical'];

const plain = (s, max = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const patterns = (list = []) => list.map((p) => p.replaceAll('§§version§§', VERSION)).filter((p) => { try { new RegExp(p); return true; } catch { return false; } });

export function compactLibraries(source) {
  const libraries = [];
  for (const [name, entry] of Object.entries(source)) {
    if (['retire-example', 'dont check'].includes(name) || !entry.vulnerabilities?.length) continue;
    const flaws = entry.vulnerabilities.map((v) => ({
      ...(v.atOrAbove ? { from: String(v.atOrAbove) } : {}),
      below: String(v.below),
      severity: SEVERITIES.includes(v.severity) ? v.severity : 'medium',
      id: plain(v.identifiers?.CVE?.[0] ?? v.identifiers?.githubID ?? v.identifiers?.issue ?? '', 40),
      // check-bundle.mjs refuses code words such as "eval(", even in a sentence.
      about: plain(v.identifiers?.summary, 120).replace(/\b(eval|Function)\(\)?/g, '$1'),
    }));
    libraries.push({ name: plain(name, 60), uri: patterns(entry.extractors?.uri), filename: patterns(entry.extractors?.filename), content: patterns(entry.extractors?.filecontent), flaws });
  }
  return libraries;
}

async function libraries() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Retire.js answered ${res.status}.`);
  const next = compactLibraries(await res.json());
  const old = existsSync(FLAWS) ? JSON.parse(readFileSync(FLAWS, 'utf8')).libraries : [];
  // A list that shrinks a lot is more likely a changed format than good news.
  if (next.length < Math.max(40, old.length * 0.9) || !next.some((l) => l.name === 'jquery')) throw new Error(`Only ${next.length} libraries were read. The Retire.js format may have changed.`);
  if (JSON.stringify(next) === JSON.stringify(old)) return '';
  const lines = (list) => list.flatMap((l) => l.flaws.map((f) => `- ${l.name} ${f.from ? `${f.from} up to ` : ''}below ${f.below}: ${f.severity}${f.id ? `, ${f.id}` : ''}`));
  const before = new Set(lines(old));
  const after = new Set(lines(next));
  const added = [...after].filter((l) => !before.has(l));
  const removed = [...before].filter((l) => !after.has(l));
  const file = { source: 'Retire.js, Apache License 2.0', updated: new Date().toISOString().slice(0, 10), libraries: next };
  writeFileSync(FLAWS, JSON.stringify(file, null, 1) + '\n');
  const part = (title, list) => (list.length ? `\n### ${title} (${list.length})\n\n${list.slice(0, 100).join('\n')}${list.length > 100 ? `\n- and ${list.length - 100} more in the diff` : ''}\n` : '');
  return `Security check looks up library versions in this list from [Retire.js](https://github.com/RetireJS/retire.js).\n${part('Added', added)}${part('Removed', removed)}${added.length || removed.length ? '' : '\nOnly how versions are recognised changed. See the diff.\n'}`;
}

const newer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;

// Requirement number to text, read from the English chapters of one release.
export function requirements(files) {
  const found = new Map();
  for (const text of files) for (const [, id, body] of text.matchAll(/^\|\s*\*\*(\d+\.\d+\.\d+)\*\*\s*\|\s*(.+?)\s*\|/gm)) found.set(id, body);
  return found;
}

function release(version) {
  const dir = mkdtempSync(path.join(tmpdir(), 'asvs-'));
  try {
    execFileSync('git', ['clone', '-q', '--depth', '1', '-b', `v${version}_release`, ASVS, dir], { stdio: ['ignore', 'ignore', 'pipe'] });
    const en = path.join(dir, version.split('.').slice(0, 2).join('.'), 'en');
    return requirements(readdirSync(en).filter((f) => f.endsWith('.md')).map((f) => readFileSync(path.join(en, f), 'utf8')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function compareRules(rules, before, after) {
  const mine = new Set(rules.map((r) => r.asvs));
  const lines = [];
  for (const r of rules) {
    const now = after.get(r.asvs);
    if (!now) lines.push(`- **${r.id}** (${r.asvs}) is gone or renumbered. It said: ${before.get(r.asvs)}`);
    else if (now !== before.get(r.asvs)) lines.push(`- **${r.id}** (${r.asvs}) changed.\n  - Before: ${before.get(r.asvs)}\n  - Now: ${now}`);
  }
  const fresh = [...after].filter(([id, text]) => id.startsWith('3.') && !mine.has(id) && ![...before.values()].includes(text));
  return { changed: lines, fresh: fresh.map(([id, text]) => `- ${id}: ${text}`) };
}

function owasp() {
  const { version, rules } = JSON.parse(readFileSync(RULES, 'utf8'));
  const tags = execFileSync('git', ['ls-remote', '--tags', '--refs', ASVS], { encoding: 'utf8' });
  const latest = [...tags.matchAll(/refs\/tags\/v(\d+\.\d+\.\d+)_release$/gm)].map((m) => m[1]).sort((a, b) => (newer(a, b) ? 1 : -1)).at(-1);
  if (!latest) throw new Error('No ASVS release was found. The tag names may have changed.');
  if (!newer(latest, version)) return '';
  const { changed, fresh } = compareRules(rules, release(version), release(latest));
  return `OWASP ASVS ${latest} is out. Security check uses ${version}. Nothing has been changed.\n\n### Rules we use that changed\n\n${changed.join('\n') || 'None.'}\n\n### New or reworded in Web Frontend Security\n\n${fresh.join('\n') || 'None.'}\n\nTo adopt it, edit \`skills/security-check/references/rules.json\`, set its version and reviewed date, and run the check on a flawed and a fixed test site.`;
}

if (import.meta.main ?? process.argv[1] === new URL(import.meta.url).pathname) {
  const job = { libraries, owasp }[process.argv[2]];
  if (!job) throw new Error('Say which one: libraries or owasp.');
  const report = await job();
  if (report) console.log(report);
}
