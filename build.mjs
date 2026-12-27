// Builds the extension into ./extension (which is what you load into Chrome).
// Nothing in ./extension is written by hand: it is ./static plus what is bundled from ./src.
//   node build.mjs          one build
//   node build.mjs --watch  rebuild on change
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, watch as watchFiles, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import * as esbuild from 'esbuild';
import { parseControls } from './src/panel/control-spec.js';
import { parsePanel } from './src/panel/panel-spec.js';
import { parseSkill } from './src/panel/skill-file.js';

const storeBuild = process.argv.includes('--store');
const staging = !storeBuild && process.argv.includes('--cloud-staging');
const cloudLocal = staging || (!storeBuild && process.argv.includes('--cloud-local'));
const chatGPT = storeBuild || process.argv.includes('--chatgpt');
const watch = process.argv.includes('--watch');
const common = { bundle: true, platform: 'browser', target: 'chrome116', logLevel: 'info', legalComments: 'none' };

const builds = [
  // Bundle the worker with the same saved-style checks used in the panel.
  { ...common, define: { 'import.meta.chatGPT': 'false', 'import.meta.cloudLocal': 'false' }, entryPoints: ['static/background.js'], outfile: 'extension/background.js', format: 'iife' },
  // The side panel: chat UI plus Pi's model layer and agent loop. Pi loads each
  // provider's code on first use, so the panel is split into chunks; bundling
  // it into one file leaves parts of Pi uninitialised.
  {
    ...common,
    define: { 'import.meta.cloudStaging': JSON.stringify(staging), 'import.meta.chatGPT': JSON.stringify(chatGPT), 'import.meta.storeBuild': JSON.stringify(storeBuild), 'import.meta.cloudLocal': JSON.stringify(cloudLocal) },
    entryPoints: { panel: 'src/panel/main.js', table: 'src/panel/table-page.js', 'video-grid': 'src/video-grid/main.js' },
    outdir: 'extension',
    format: 'esm',
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
  },
  // The script that runs inside pages: DOM tools and area selection.
  { ...common, entryPoints: ['src/content/index.js'], outfile: 'extension/content.js', format: 'iife' },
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
  cpSync('static', 'extension', { recursive: true, filter: (path) => basename(path) !== 'background.js' });
  if (cloudLocal) writeFileSync('extension/panel.css', readFileSync('src/panel/cloud/panel.css'), { flag: 'a' });
  // The licence and its notices travel with every copy, as the licence requires.
  for (const f of ['LICENSE', 'NOTICE']) cpSync(f, `extension/${f}`);
  const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8'));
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
  if (cloudLocal) manifest.key = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA+guXxDn6USzBuyA9ElMZIoz2scIeHVlWQ/SrPyMMjUvAdXXmsa3HZlG9YGxNAb29XIYz8Ku+wxFrTZGCjgjQQgDe+vgwZYLqQeVErC8QH9lmjWJuQpbj8HDxOQRtFXAeVGglXc1orwCifpkdYdtR5S/2pxml76uSnPiYFeo3U4KzQRjMpWHWyJMiCkRCzW4n3eenV7MhKKyvOf1E2p1RJs5syOp7nG2FNposlVBWIz18Yijpm70u4rgsU+bCfwZuwdFnbIIfYPfClyFbyVclAr10lBmio+lnb2k493Y5rnxCQIzuxUJbCV5ZZHqIxlIg2f39E6978MvfRDSujIjPswIDAQAB';
  if (storeBuild) manifest.optional_permissions = ['nativeMessaging'];
  else if (chatGPT) manifest.permissions.push('nativeMessaging');
  manifest.permissions = [...new Set([...manifest.permissions, ...manifests.map((m) => m.permission).filter(Boolean)])];
  writeFileSync('extension/manifest.json', JSON.stringify(manifest, null, 2));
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
      if (!script && path !== 'assets/panel.json' && path !== 'assets/controls.json') writeFileSync('extension/skill-data/' + hash + '.txt', text);
    }
  }
  // Local, read-only source for the Skills viewer. Keep it separate from
  // the hashed resources the model is allowed to request via use_skill.
  writeFileSync('extension/skill-source/' + dir + '.json', JSON.stringify(source));
  return skill;
}

const buildSkills = () => {
  for (const dir of ['extension/skill-data', 'extension/skill-source']) {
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
  writeFileSync('extension/skills.json', JSON.stringify(skills, null, 2));
};

rmSync('extension/chunks', { recursive: true, force: true });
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
