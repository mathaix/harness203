// Package a fresh Store build without touching the unpacked extension Chrome is using.
// Usage: npm run package
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const trial = process.argv.includes('--allow-dirty');
const distDir = path.join(root, 'dist');

// 0. Package only what is committed, so a release never contains work that was not committed and tested.
//    Pass --allow-dirty to build a trial package from the folder as it is.
const shipped = ['src', 'static', 'tools', 'skills', 'build.mjs', 'scripts/package.mjs', 'scripts/check-bundle.mjs', 'LICENSE', 'NOTICE', 'package.json', 'package-lock.json'];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...shipped], { cwd: root, encoding: 'utf8' }).trim();
if (dirty && !trial) {
  console.error(`Not packaging: these files have uncommitted changes.\n${dirty}\nCommit them, or run: npm run package -- --allow-dirty`);
  process.exit(1);
}

// 1. Fresh production build
mkdirSync(distDir, { recursive: true });
const stage = mkdtempSync(path.join(distDir, '.store-'));
process.on('exit', () => rmSync(stage, { recursive: true, force: true }));
const extDir = path.join(stage, 'extension');
mkdirSync(extDir);
execFileSync(process.execPath, ['build.mjs', '--store', '--package-dir=' + extDir], { cwd: root, stdio: 'inherit' });

// 2. Validate manifest and package requirements before zipping
const manifestPath = path.join(extDir, 'manifest.json');
if (!existsSync(manifestPath)) throw new Error('extension/manifest.json was not generated.');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

if (manifest.manifest_version !== 3) throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
if (!manifest.name || manifest.name.length > 75) throw new Error(`Manifest name must be 1–75 chars (got ${manifest.name?.length ?? 0}).`);
if (!manifest.description || manifest.description.length > 132) throw new Error(`Manifest description must be 1–132 chars (got ${manifest.description?.length ?? 0}).`);
if (!manifest.version) throw new Error('Manifest version is missing.');
if (!manifest.optional_permissions?.includes('nativeMessaging') || manifest.permissions.includes('nativeMessaging'))
  throw new Error('The Store package must offer ChatGPT with optional native messaging.');

const requiredFiles = [
  manifest.background?.service_worker,
  manifest.side_panel?.default_path,
  ...Object.values(manifest.icons ?? {}),
  ...(typeof manifest.action?.default_icon === 'object' ? Object.values(manifest.action.default_icon) : [manifest.action?.default_icon]),
  ...(manifest.content_scripts ?? []).flatMap((cs) => [...(cs.js ?? []), ...(cs.css ?? [])]),
].filter(Boolean);

for (const rel of requiredFiles) {
  if (path.isAbsolute(rel)) throw new Error(`Manifest path must be relative: ${rel}`);
  if (!existsSync(path.join(extDir, rel))) throw new Error(`Manifest references missing file: ${rel}`);
}

// Remove development artifacts before checking the exact files that will ship.
const forbidden = new Set(['.DS_Store', 'Thumbs.db', '.env', 'CHROMEWEBSTORE.md', 'README.md', 'package.json']);
const walk = (dir) => {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules') throw new Error(`Forbidden directory in extension/: ${entry.name}`);
      files.push(...walk(full));
    } else {
      if (forbidden.has(entry.name) || entry.name.endsWith('.map')) {
        rmSync(full, { force: true });
        continue;
      }
      files.push(path.relative(extDir, full));
    }
  }
  return files;
};
const packagedFiles = walk(extDir);

// 3. Create clean ZIP with manifest.json at the archive root
execFileSync(process.execPath, ['scripts/check-bundle.mjs', '--store', extDir], { cwd: root, stdio: 'inherit' });
const outName = 'harness203-v' + manifest.version + (trial ? '-trial' : '') + '.zip';
const outPath = path.join(distDir, outName);
const archive = path.join(stage, outName);
execFileSync('zip', ['-X', '-q', archive, ...packagedFiles.sort()], { cwd: extDir, stdio: 'inherit' });
renameSync(archive, outPath);

const bytes = statSync(outPath).size;
console.log(`\nPackaged ${packagedFiles.length} files -> dist/${outName} (${(bytes / 1024).toFixed(1)} KB)`);
