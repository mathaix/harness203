// Fast source checks for AGENTS.md rules 4, 6, 7 and 8 and the panel's literal IDs.
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TokenType, tokenize } from '@csstools/css-tokenizer';

const htmlSink = /(?:(?<!\\)\.\s*|\[\s*['"])(?:innerHTML|outerHTML|insertAdjacentHTML)\b|\bdocument\s*(?:\.\s*|\[\s*['"])write(?:ln)?\b/g;
const storage = /\bchrome\s*(?:\??\.\s*storage\b|\??\.?\[\s*['"]storage['"]\s*\])/g;
const trust = /(?:\.\s*|\[\s*['"])(?:trusted|trustedSkills|autoApprove)\b|\{[^{}]*\b(?:trusted|trustedSkills|autoApprove)\b[^{}]*\}\s*=\s*[\w.]+/g;
const storageListeners = new Set(['src/panel/main.js', 'src/panel/skill-hooks.js', 'src/panel/scheduled-run.js']);
const trustUI = {
  'src/panel/settings.js': /^\s*const sites = state\.settings\.trusted \?\? \[\];|^\s*\$\('ask'\)\.checked = !state\.settings\.autoApprove;/,
  'src/panel/agentskills-ui.js': /^\s*const trusted = state\.settings\.trustedSkills \?\? \[\];|^\s*const trustNote = \(state\.settings\.trustedSkills \?\? \[\]\)\.includes\(live\.name\)|^\s*isUpdate && \(state\.settings\.trustedSkills \?\? \[\]\)\.includes\(skill\.name\)/,
};

function where(file, text, index) {
  return [file, text.slice(0, index).split('\n').length].join(':');
}

export function boundaryViolations(file, text) {
  const found = [];
  const check = (pattern, name, allowed = () => false) => {
    for (const match of text.matchAll(pattern)) {
      if (!allowed(match)) found.push(where(file, text, match.index) + ': ' + name);
    }
  };
  // edits.js sanitizes with DOMParser and does not need an HTML sink exception.
  if (file !== 'src/panel/cards.js') check(htmlSink, 'HTML API belongs in cards.js');
  if (!['src/panel/store.js', 'static/background.js'].includes(file)) {
    check(storage, 'chrome.storage belongs in store.js', match =>
      storageListeners.has(file) && /^\s*\.\s*onChanged\s*\.\s*addListener\s*\(/.test(text.slice(match.index + match[0].length)));
  }
  if (/^src\/content\/|^tools\/[^/]+\/page\.js$/.test(file))
    check(/\bfetch\s*\(|\[\s*['"]fetch['"]\s*\]\s*\(/g, 'page code must not fetch');
  if (file !== 'src/panel/grants.js') {
    check(trust, 'permission decisions belong in grants.js', match => {
      const from = text.lastIndexOf('\n', match.index - 1) + 1;
      const to = text.indexOf('\n', match.index);
      return trustUI[file]?.test(text.slice(from, to === -1 ? undefined : to));
    });
  }
  return found;
}

const markupIds = text => Array.from(text.matchAll(/(?<![\w-])id\s*=\s*(['"])([\w-]+)\1/g), m => m[2]);

export function panelIds(html, sources) {
  const ids = new Set(markupIds(html));
  for (const text of sources) {
    for (const match of text.matchAll(/(?:\bh\(\s*['"][\w-]+['"]|\bObject\.assign\(\s*document\.createElement\([^()]*\))\s*,\s*\{[^{}]*?\bid\s*:\s*(?:[\w ]+\?\s*)?(['"])([\w-]+)\1|(?<![\w.])[\w]+\s*\.\s*id\s*=\s*(['"])([\w-]+)\3|\.setAttribute\(\s*['"]id['"]\s*,\s*(['"])([\w-]+)\5/g))
      ids.add(match[2] ?? match[4] ?? match[6]);
  }
  return ids;
}

const selectorCalls = /\.\s*(?:querySelector(?:All)?|closest|matches|locator|frameLocator|waitForSelector|\$\$?|click|dblclick|fill|press|check|uncheck|selectOption|setInputFiles|hover|focus|textContent|innerText|inputValue|getAttribute|isVisible|isHidden|isEnabled|isDisabled|isChecked|\$\$?eval)\s*\(\s*(['"\x60])((?:\\.|(?!\1)[^\n\\])*)\1/g;

export function domIdViolations(file, text, ids, ignored = new Set()) {
  const found = [];
  const check = (id, index) => {
    if (!ids.has(id) && !ignored.has(id)) found.push(where(file, text, index) + ': unknown panel ID #' + id);
  };
  for (const match of text.matchAll(/(?<![\w$.])\$\s*\(\s*(['"\x60])([\w-]+)\1\s*\)|\bgetElementById\s*\(\s*(['"\x60])([\w-]+)\3\s*\)/g)) check(match[2] ?? match[4], match.index);
  for (const match of text.matchAll(selectorCalls)) {
    const selector = match[2];
    if (!selector.includes('#') || selector.includes('\${')) continue;
    let attribute = false;
    for (const [type, , , , value] of tokenize({ css: selector })) {
      if (type === TokenType.OpenSquare) attribute = true;
      if (type === TokenType.CloseSquare) attribute = false;
      if (type === TokenType.Hash && !attribute) check(value.value, match.index);
    }
  }
  return found;
}

function files(root, pattern) {
  return readdirSync(root, { recursive: true }).map(file => root + '/' + file).filter(file => pattern.test(file));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const read = file => readFileSync(file, 'utf8');
  const source = ['src', 'static', 'tools', 'skills'].flatMap(root => files(root, /\.(?:m?js)$/)).filter(file => !file.startsWith('src/generated/'));
  const panel = source.filter(file => file.startsWith('src/panel/'));
  const tests = files('test', /\.(?:m?js)$/);
  const ids = panelIds(read('static/panel.html'), panel.map(read));
  const table = new Set(markupIds(read('static/table.html')));
  // Browser tests also target fixture pages, some with programmatically created elements.
  const fixtures = panelIds([...files('test', /\.html$/), ...tests].map(read).join('\n'), tests.map(read));
  for (const id of table) fixtures.add(id);
  const found = [
    ...source.flatMap(file => boundaryViolations(file, read(file))),
    ...panel.flatMap(file => domIdViolations(file, read(file), ids,
      file === 'src/panel/table-page.js' ? table : file === 'src/panel/creator-photos.js' ? new Set(['__UNIVERSAL_DATA_FOR_REHYDRATION__']) : undefined)),
    ...tests.flatMap(file => domIdViolations(file, read(file), ids, fixtures)),
  ];
  if (found.length) {
    console.error([...new Set(found)].join('\n'));
    process.exitCode = 1;
  } else console.log(source.length + ' source files checked; panel DOM IDs match.');
}
