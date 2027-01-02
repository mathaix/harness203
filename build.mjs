// Default and Store builds use extension/. Each Cloud variant has a separate unpacked directory.
// The Cloud browser test gets a disposable directory so Chrome never loads a test build.
//   node build.mjs          one build
//   node build.mjs --watch  rebuild on change
import { variants as prompts } from './bench/variants.mjs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, watch as watchFiles, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import * as esbuild from 'esbuild';
import { parseControls } from './src/panel/control-spec.js';
import { parsePanel } from './src/panel/panel-spec.js';
import { parseSkill } from './src/panel/skill-file.js';

const flags = new Set(process.argv.slice(2));
const variants = ['--cloud-local', '--cloud-staging', '--cloud-test', '--store-test', '--store'].filter(flag => flags.has(flag));
const testCloud = flags.has('--cloud-test') || flags.has('--store-test');
const watch = flags.has('--watch');
const reveal = flags.has('--open');
if (variants.length > 1 || (testCloud && (watch || reveal))) {
  throw new Error('Choose one build target. Cloud tests run alone.');
}
const storeBuild = flags.has('--store') || flags.has('--store-test');
const staging = flags.has('--cloud-test') || flags.has('--cloud-staging');
const development = staging || flags.has('--cloud-local');
const cloudEnabled = development || storeBuild;
const chatGPT = storeBuild || flags.has('--chatgpt');
// The packager supplies a new empty directory so a release cannot include old unpacked files.
const packageDir = process.argv.find(arg => arg.startsWith('--package-dir='))?.slice('--package-dir='.length);
if (packageDir !== undefined && (!flags.has('--store') || watch || reveal || !packageDir || readdirSync(packageDir).length)) {
  throw new Error('Packaging needs --store and an empty output directory.');
}
// Prompt experiments only run in a new disposable benchmark directory.
const experiment = process.argv.find(a => a.startsWith('--bench-prompt='))?.slice(15);
const scratch = process.argv.find(a => a.startsWith('--bench-dir='))?.slice(12);
if (experiment !== undefined || scratch !== undefined) {
  if (!prompts.includes(experiment) || !scratch || readdirSync(scratch).length ||
      variants.length || watch || reveal || chatGPT || packageDir !== undefined)
    throw new Error('Use a known benchmark prompt and an empty benchmark directory only.');
}
const output = scratch ?? packageDir ?? (testCloud ? mkdtempSync(join(tmpdir(), 'harness203-cloud-test-')) :
  staging ? 'dist/chrome/cloud-staging' : development ? 'dist/chrome/cloud-local' : 'extension');
if (testCloud) process.on('exit', () => rmSync(output, { recursive: true, force: true }));
const built = (...names) => join(output, ...names);
const common = { bundle: true, platform: 'browser', target: 'chrome116', logLevel: 'info', legalComments: 'none' };

const builds = [
  // Bundle the worker with the same saved-style checks used in the panel.
  { ...common, define: { 'import.meta.chatGPT': 'false', 'import.meta.storeBuild': 'false', 'import.meta.cloudEnabled': 'false' }, entryPoints: ['static/background.js'], outfile: built('background.js'), format: 'iife' },
  // The side panel: chat UI plus Pi's model layer and agent loop. Pi loads each
  // provider's code on first use, so the panel is split into chunks; bundling
  // it into one file leaves parts of Pi uninitialised.
  {
    ...common,
    // Remove unreachable development branches and endpoints from the Store bundle.
    minifySyntax: storeBuild,
    define: { 'import.meta.benchPrompt': JSON.stringify(experiment ?? 'baseline'), 'import.meta.cloudHosted': JSON.stringify(staging || storeBuild), 'import.meta.chatGPT': JSON.stringify(chatGPT), 'import.meta.storeBuild': JSON.stringify(storeBuild), 'import.meta.cloudEnabled': JSON.stringify(cloudEnabled) },
    entryPoints: { panel: 'src/panel/main.js', table: 'src/panel/table-page.js', 'video-grid': 'src/video-grid/main.js' },
    outdir: output,
    format: 'esm',
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
  },
  // The script that runs inside pages: DOM tools and area selection.
  { ...common, entryPoints: ['src/content/index.js'], outfile: built('content.js'), format: 'iife' },
];

// Tools: one folder each in ./tools. tool.json says what the tool is; page.js runs inside the
// page and panel.js in the side panel, each optional. They are wired in here, so adding a tool
// means adding a folder and touching nothing else. See tools/README.md.
let manifests = [];
const buildTools = () => {
  const toolDirs = readdirSync('tools', { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(`tools/${d.name}/tool.json`)).map((d) => d.name).sort();
  manifests = toolDirs.map((dir) => {
    const m = JSON.parse(readFileSync(`tools/${dir}/tool.json`, 'utf8'));
    const fail = (why) => {
      throw new Error(`tools/${dir}: ${why}`);
    };
    if (!/^[a-z][a-z0-9_]*$/.test(m.name ?? '')) fail('tool.json needs a name in lower case with underscores.');
    if (!m.label || !m.description) fail('tool.json needs a label and a description.');
    // The interface a tool is written against (sdk, allow, approve) has a version, so a later change cannot silently break tools.
    if (m.sdk !== 1) fail('tool.json needs "sdk": 1, the version of the tool interface it was written for.');
    if (!existsSync(`tools/${dir}/page.js`) && !existsSync(`tools/${dir}/panel.js`)) fail('needs a page.js, a panel.js, or both.');
    // A tool is given what it may use. It imports nothing but its own files.
    for (const f of readdirSync(`tools/${dir}`).filter((f) => f.endsWith('.js')))
      for (const [, from] of readFileSync(`tools/${dir}/${f}`, 'utf8').matchAll(/\bimport\s[^'"]*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]/g)) if (!/^\.\/[\w.-]+$/.test(from ?? '')) fail(`${f} imports "${from}". A tool may import only files in its own folder.`);
    return { dir, ...m };
  });
  const clash = manifests.find((m, i) => manifests.findIndex((o) => o.name === m.name) !== i);
  if (clash) throw new Error(`Two tools are named ${clash.name}.`);
  const has = (m, file) => existsSync(`tools/${m.dir}/${file}`);
  mkdirSync('src/generated', { recursive: true });
  writeFileSync(
    'src/generated/tools.page.js',
    `// Written by build.mjs from ./tools. Do not edit.\n${manifests.filter((m) => has(m, 'page.js')).map((m, i) => `import p${i} from '../../tools/${m.dir}/page.js';`).join('\n')}\nexport const PAGE_TOOLS = { ${manifests.filter((m) => has(m, 'page.js')).map((m, i) => `${m.name}: p${i}`).join(', ')} };\n`,
  );
  writeFileSync(
    'src/generated/tools.panel.js',
    `// Written by build.mjs from ./tools. Do not edit.\n${manifests.map((m, i) => `import m${i} from '../../tools/${m.dir}/tool.json';${has(m, 'panel.js') ? `\nimport r${i} from '../../tools/${m.dir}/panel.js';` : ''}`).join('\n')}\nexport const TOOLS = [${manifests.map((m, i) => `{ manifest: m${i}${has(m, 'panel.js') ? `, run: r${i}` : ''} }`).join(', ')}];\n`,
  );
};

// Copy the panel's page, styles and icons. The manifest also gets the
// Chrome permissions the tools ask for. The worker is bundled separately.
const copyStatic = () => {
  cpSync('static', output, { recursive: true, filter: (path) => basename(path) !== 'background.js' });
  if (cloudEnabled) writeFileSync(built('panel.css'), readFileSync('src/panel/cloud/panel.css'), { flag: 'a' });
  // The licence and its notices travel with every copy, as the licence requires.
  for (const f of ['LICENSE', 'NOTICE']) cpSync(f, built(f));
  const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8'));
  if (development) {
    manifest.name = staging ? 'Harness203 • Cloud staging' : 'Harness203 • Cloud local';
    manifest.short_name = staging ? 'H203 staging' : 'H203 local';
    manifest.action.default_title = 'Open ' + manifest.name;
  }
  // Google binds its public OAuth client to one Chrome extension ID.
  // Per-service scopes are requested when the user connects each app.
  const google = process.env.HARNESS203_GOOGLE_CLIENT_ID?.trim();
  if (google) {
    if (!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(google)) {
      throw new Error('HARNESS203_GOOGLE_CLIENT_ID must be a public Chrome Extension OAuth client ID.');
    }
    manifest.oauth2 = { client_id: google, scopes: [] };
  }
  // A public key fixes this development build's ID (kjjfokpplagbnmopbgldninbodnhcodi) wherever it is loaded from, so the account
  // service can register its sign-in return address. It is not a secret. The Store build never carries it.
  if (development) manifest.key = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA+guXxDn6USzBuyA9ElMZIoz2scIeHVlWQ/SrPyMMjUvAdXXmsa3HZlG9YGxNAb29XIYz8Ku+wxFrTZGCjgjQQgDe+vgwZYLqQeVErC8QH9lmjWJuQpbj8HDxOQRtFXAeVGglXc1orwCifpkdYdtR5S/2pxml76uSnPiYFeo3U4KzQRjMpWHWyJMiCkRCzW4n3eenV7MhKKyvOf1E2p1RJs5syOp7nG2FNposlVBWIz18Yijpm70u4rgsU+bCfwZuwdFnbIIfYPfClyFbyVclAr10lBmio+lnb2k493Y5rnxCQIzuxUJbCV5ZZHqIxlIg2f39E6978MvfRDSujIjPswIDAQAB';
  if (storeBuild) {
    manifest.optional_permissions = ['nativeMessaging'];
    // A script-free extension document gets fresh APIs after a permission grant.
    writeFileSync(built('companion.html'), '<!doctype html><meta charset="utf-8"><title>Harness203 Mac companion</title>');
  }
  else if (chatGPT) manifest.permissions.push('nativeMessaging');
  manifest.permissions = [...new Set([...manifest.permissions, ...manifests.map((m) => m.permission).filter(Boolean)])];
  writeFileSync(built('manifest.json'), JSON.stringify(manifest, null, 2));
};

// Bind every packaged helper and resource to this version of the skill.
// esbuild bundles only scripts imported by the panel. Never serve their
// source as instructions or load an executable path supplied by a model.
function packageSkill(dir) {
  const root = 'skills/' + dir;
  if (!lstatSync(root + '/SKILL.md').isFile()) throw new Error('Expected a regular SKILL.md file.');
  const source = { 'SKILL.md': readFileSync(root + '/SKILL.md', 'utf8') };
  const skill = parseSkill(source['SKILL.md']);
  if (dir !== skill.name) throw new Error('Skill name must match its folder.');
  for (const folder of ['references', 'assets', 'scripts']) {
    const base = root + '/' + folder;
    if (!existsSync(base)) continue;
    if (!lstatSync(base).isDirectory()) throw new Error('Expected a regular directory at ' + base);
    for (const file of readdirSync(base).sort()) {
      if (file.startsWith('.')) continue;
      const path = folder + '/' + file;
      const script = folder === 'scripts';
      const format = script ? /^[\w-]+\.js$/ : /^[\w-]+\.(md|json|txt|csv)$/;
      if (!format.test(file) || !lstatSync(root + '/' + path).isFile()) throw new Error('Unsupported skill file ' + path);
      const text = readFileSync(root + '/' + path, 'utf8');
      source[path] = text;
      if (!script && text.length > 20000) throw new Error(path + ' exceeds 20,000 characters.');
      if (path === 'assets/panel.json') skill.panel = parsePanel(text, true);
      else if (path === 'assets/controls.json') skill.controls = parseControls(text);
      else if (file.endsWith('.json')) JSON.parse(text);
      const hash = createHash('sha256').update(text).digest('hex');
      (skill.files ??= {})[path] = hash;
      if (!script && path !== 'assets/panel.json' && path !== 'assets/controls.json') writeFileSync(built('skill-data', hash + '.txt'), text);
    }
  }
  // Local, read-only source for the Skills viewer. Keep it separate from
  // the hashed resources the model is allowed to request via use_skill.
  writeFileSync(built('skill-source', dir + '.json'), JSON.stringify(source));
  return skill;
}

const buildSkills = () => {
  for (const dir of [built('skill-data'), built('skill-source')]) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
  }
  const skills = readdirSync('skills', { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`skills/${d.name}/SKILL.md`))
    .map((d) => {
      try {
        return packageSkill(d.name);
      } catch (e) {
        throw new Error(`skills/${d.name}: ${e.message}`);
      }
    });
  writeFileSync(built('skills.json'), JSON.stringify(skills, null, 2));
};

rmSync(built('chunks'), { recursive: true, force: true });
buildTools();
copyStatic();
buildSkills();

if (watch) {
  const safe = (fn) => () => {
    try {
      fn();
    } catch (e) {
      console.error(e.message);
    }
  };
  for (const b of builds) await (await esbuild.context(b)).watch();
  watchFiles('static', { recursive: true }, safe(copyStatic));
  watchFiles('tools', { recursive: true }, safe(() => (buildTools(), copyStatic())));
  watchFiles('skills', { recursive: true }, safe(buildSkills));
  console.log('watching for changes…');
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
}

if (testCloud) {
  const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' });
  if (storeBuild) {
    run('scripts/check-bundle.mjs', '--store', output);
    run('test/onboarding.mjs', output);
    run('test/model-compat.mjs', output);
    run('test/chrome-model.mjs', output);
    run('test/apple-model.mjs', output);
  }
  run('test/cloud.mjs', output, storeBuild ? '--store' : '--staging');
} else {
  console.log('Chrome unpacked folder  ' + resolve(output));
  if (development) console.log('Cloud local and staging share an extension ID. Use separate Chrome profiles for them.');
}
if (reveal) {
  const { openChrome } = await import('./scripts/open-chrome.mjs');
  openChrome(resolve(output));
}
