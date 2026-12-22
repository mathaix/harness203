// Local preflight only. Never open a page, read an extension profile or run a model.
import { readFileSync } from 'node:fs';
import { parseSkill } from '../src/panel/skill-file.js';
import { hookEvents, hookSkillAvailable, matchesHookVisit } from '../src/panel/grants.js';
import { checkStyleCss, matchesStyle, stylePath } from '../src/style-hooks.js';

function check([file, scope, event, ...visits]) {
  if (!visits.length || !Object.hasOwn(hookEvents, event)) {
    throw new Error('Use node scripts/check-hook.mjs FILE SITE/SECTION suggest|page:load|page:navigate|both URL [URL ...]');
  }
  const shortcut = event === 'suggest';
  const { origin } = new URL(scope);
  if (!scope.startsWith(origin + '/') && scope !== origin) throw new Error('Use the exact origin and optional path.');
  const rule = { origin, path: stylePath(origin, scope.slice(origin.length) || '/'), event };
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.css')) {
    checkStyleCss(text);
    if (event !== 'both') throw new Error('Style hooks always use both events.');
  } else {
    const skill = parseSkill(text, { legacy: true });
    if (!shortcut && !hookSkillAvailable(skill)) throw new Error('A hook cannot run a skill that requires a connected server.');
    if (!shortcut && skill.optional.length) console.log('Optional servers are unavailable during automatic runs.');
  }
  console.log(shortcut ? 'Shortcut  URL' : 'Load  Path change  URL');
  for (const url of visits) {
    const target = new URL(url);
    if (target.username || target.password) throw new Error('Remove credentials from test URLs.');
    const match = name => matchesHookVisit(rule, name, target.href) ? 'yes' : 'no';
    const status = shortcut ? (matchesStyle(rule, target.href) ? 'yes' : 'no').padEnd(10)
      : match('page:load').padEnd(6) + match('page:navigate').padEnd(13);
    console.log(status + target.origin + target.pathname);
  }
}

try {
  check(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
