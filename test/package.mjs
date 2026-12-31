// Run after a normal build. Packaging must neither ship nor replace the developer's unpacked build.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, posix } from 'node:path';

// The API must be a complete address in the bundle, never part of another URL.
const fixture = mkdtempSync(join(tmpdir(), 'harness203-package-check-'));
try {
  writeFileSync(join(fixture, 'manifest.json'), '{}');
  const api = 'https://harness203.dev/api/harnesscloud';
  for (const url of [api, api + '-preview', 'https://example.org/?next=' + api]) {
    writeFileSync(join(fixture, 'panel.js'), 'const api = ' + JSON.stringify(url) + ';');
    const result = spawnSync(process.execPath, ['scripts/check-bundle.mjs', '--store', fixture], { encoding: 'utf8' });
    assert.equal(result.status, url === api ? 0 : 1, url);
    if (url !== api) assert.match(result.stderr, /Missing production Cloud target/);
  }
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

const manifest = readFileSync('extension/manifest.json', 'utf8');
const { version } = JSON.parse(manifest);
const metadata = file => JSON.parse(readFileSync(file, 'utf8'));
const lock = metadata('package-lock.json');
assert.equal(metadata('package.json').version, version, 'package.json and manifest versions differ');
assert.equal(lock.version, version, 'lockfile and manifest versions differ');
assert.equal(lock.packages[''].version, version, 'root package in lockfile has a different version');
const changelog = readFileSync('CHANGELOG.md', 'utf8');
const entriesByVersion = [...changelog.matchAll(/^## (\d+\.\d+\.\d+)\b/gm)].map(match => match[1]);
assert.equal(entriesByVersion[0], version, 'Add the Store version at the top of CHANGELOG.md');
assert.equal(new Set(entriesByVersion).size, entriesByVersion.length, 'Group builds of the same version under one heading');
const currentNotes = changelog.split(/^## /m).find(section => section.startsWith(version + '\n'));
assert.match(currentNotes ?? '', /^### \d{4}-\d{2}-\d{2} · .+/m, 'Date the Store build and identify its release stage');

const stale = mkdtempSync('extension/stale-build-');
const args = process.argv.slice(2);
try {
  writeFileSync(join(stale, 'old.js'), '/* old build */');
  execFileSync(process.execPath, ['scripts/package.mjs', ...args], { stdio: 'inherit' });
  assert.equal(readFileSync('extension/manifest.json', 'utf8'), manifest, 'packaging replaced the unpacked manifest');
  assert.equal(readFileSync(join(stale, 'old.js'), 'utf8'), '/* old build */');
  const zip = 'dist/harness203-v' + version + (args.includes('--allow-dirty') ? '-trial' : '') + '.zip';
  const unzip = (...flags) => execFileSync('unzip', flags, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const entries = new Set(unzip('-Z1', zip).trim().split('\n'));
  assert.ok(!entries.has(basename(stale) + '/old.js'));
  for (const file of ['manifest.json', 'LICENSE', 'NOTICE', 'privacy.html', 'terms.html']) assert.ok(entries.has(file), file);
  assert.equal(unzip('-p', zip, 'terms.html'), readFileSync('static/terms.html', 'utf8'), 'ZIP must ship the reviewed Terms');
  assert.equal(unzip('-p', zip, 'privacy.html'), readFileSync('static/privacy.html', 'utf8'), 'ZIP must ship the reviewed privacy policy');
  const built = JSON.parse(unzip('-p', zip, 'manifest.json'));
  assert.equal(built.version, version);
  assert.equal(built.key, undefined);
  assert.deepEqual(built.optional_permissions, ['nativeMessaging']);
  for (const file of [built.background.service_worker, built.side_panel.default_path, ...built.content_scripts.flatMap(s => s.js)]) {
    assert.ok(entries.has(file), file);
  }
  for (const file of entries) {
    if (!/\.(js|html)$/.test(file)) continue;
    const refs = file.endsWith('.js') ? /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+\.js)["']/g :
      /<script\b[^>]*\bsrc=["']([^"']+)["']/g;
    for (const [, ref] of unzip('-p', zip, file).matchAll(refs)) {
      assert.ok(entries.has(posix.join(posix.dirname(file), ref)), file + ' refers to missing ' + ref);
    }
  }
  console.log('PASS Store ZIP is isolated and its entry points and bundled imports resolve');
} finally {
  rmSync(stale, { recursive: true, force: true });
}
