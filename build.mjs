// Builds the extension into ./extension (which is what you load into Chrome).
// Nothing in ./extension is written by hand: it is ./static plus what is bundled from ./src.
//   node build.mjs          one build
//   node build.mjs --watch  rebuild on change
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, watch as watchFiles, writeFileSync } from 'node:fs';
import * as esbuild from 'esbuild';
import { parseSkill } from './src/panel/agentskills.js';

const watch = process.argv.includes('--watch');
const common = { bundle: true, platform: 'browser', target: 'chrome116', logLevel: 'info', legalComments: 'none' };

const builds = [
  // The side panel: chat UI plus Pi's model layer and agent loop. Pi loads each
  // provider's code on first use, so the panel is split into chunks; bundling
  // it into one file leaves parts of Pi uninitialised.
  {
    ...common,
    entryPoints: { panel: 'src/panel/main.js' },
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

// Everything that needs no building is copied as it is: the panel's page and styles, the
// background worker, the icons. The manifest also gets the Chrome permissions the tools ask for.
const copyStatic = () => {
  cpSync('static', 'extension', { recursive: true });
  // The licence and its notices travel with every copy, as the licence requires.
  for (const f of ['LICENSE', 'NOTICE']) cpSync(f, `extension/${f}`);
  const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8'));
  manifest.permissions = [...new Set([...manifest.permissions, ...manifests.map((m) => m.permission).filter(Boolean)])];
  const optPerms = [...new Set([...(manifest.optional_permissions ?? []), ...manifests.map((m) => m.optionalPermission).filter(Boolean)])];
  if (optPerms.length) manifest.optional_permissions = optPerms;
  writeFileSync('extension/manifest.json', JSON.stringify(manifest, null, 2));
};

// Built-in agent skills: skills/<name>/SKILL.md, checked and bundled into one file
// the panel fetches. A skill that does not parse stops the build.
const buildSkills = () => {
  const skills = readdirSync('skills', { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`skills/${d.name}/SKILL.md`))
    .map((d) => {
      try {
        return parseSkill(readFileSync(`skills/${d.name}/SKILL.md`, 'utf8'));
      } catch (e) {
        throw new Error(`skills/${d.name}/SKILL.md: ${e.message}`);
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
