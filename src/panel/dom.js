// Small helpers for building the panel: elements, icons, and markdown as DOM nodes.
import { h } from '../lib.js';

export { clip, h, uid } from '../lib.js';

export const $ = (id) => document.getElementById(id);

// Enter can commit a character before the person is ready to submit.
// Some keyboards end composition just before that keydown and still send 229.
export const composing = event => event.isComposing || event.keyCode === 229;

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// An icon from the set defined at the top of panel.html.
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name, cls) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', cls ? `icon ${cls}` : 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// Minimal markdown, built as DOM nodes so model text can never become markup.
export const INLINE =
  /(`[^`\n]+`)|(\*\*(?!\s)(?:[^*\n]*[^\s*]|[^\s*])\*\*)|((?<!\w)\*(?!\s)(?:[^*\n]*[^\s*]|[^\s*])\*(?!\w))|(\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\))/g;

function inline(text, parent) {
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    if (m[1]) parent.append(h('code', { text: m[1].slice(1, -1) }));
    else if (m[2]) parent.append(h('strong', { text: m[2].slice(2, -2) }));
    else if (m[3]) parent.append(h('em', { text: m[3].slice(1, -1) }));
    else parent.append(h('a', { href: m[5], target: '_blank', rel: 'noreferrer noopener', text: m[4].slice(1, m[4].indexOf('](')) }));
    last = m.index + m[0].length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

// Require at least one column pipe in the separator so a stray `---` rule under a line with `|` is never a table.
const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?(?:\s*\|\s*:?-{3,}:?)+\s*\|?\s*$/;
// Split table cells on `|` outside backtick code spans (and handle `\|` escapes).
export function tableCells(line) {
  const s = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  const cells = [];
  let cur = '';
  let inCode = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
    } else if (ch === '\\' && s[i + 1] === '|' && !inCode) {
      cur += '|';
      i++;
    } else if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function markdown(src, root) {
  root.replaceChildren();
  src.split('```').forEach((part, i) => {
    if (i % 2) {
      root.append(h('pre', {}, h('code', { text: part.replace(/^[\w-]*\n/, '').replace(/\n$/, '') })));
      return;
    }
    let list = null;
    let para = null;
    const lines = part.split('\n');
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx].trimEnd();
      if (!line.trim()) {
        list = para = null;
        continue;
      }
      if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
        list = para = null;
        root.append(h('hr'));
        continue;
      }
      if (line.includes('|') && idx + 1 < lines.length && TABLE_SEP.test(lines[idx + 1])) {
        list = para = null;
        const headers = tableCells(line);
        const headRow = h('tr', {}, headers.map((c) => { const th = h('th', { scope: 'col' }); inline(c, th); return th; }));
        const bodyRows = [];
        idx += 2;
        for (; idx < lines.length && lines[idx].includes('|') && lines[idx].trim(); idx++) {
          const cells = tableCells(lines[idx]);
          bodyRows.push(h('tr', {}, headers.map((_, j) => { const td = h('td'); inline(cells[j] ?? '', td); return td; })));
        }
        idx--;
        root.append(h('div', { class: 'md-table' }, h('table', {}, h('thead', {}, headRow), h('tbody', {}, bodyRows))));
        continue;
      }
      const heading = line.match(/^#{1,4}\s+(.*)$/);
      const item = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
      if (heading) {
        list = para = null;
        const el = h('h4');
        inline(heading[1], el);
        root.append(el);
      } else if (item) {
        para = null;
        if (!list) root.append((list = h('ul')));
        const el = h('li');
        inline(item[1], el);
        list.append(el);
      } else {
        list = null;
        if (!para) root.append((para = h('p')));
        else para.append(h('br'));
        inline(line, para);
      }
    }
  });
}

// Hand the user a file.
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
