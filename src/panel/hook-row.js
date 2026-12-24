// One look for every saved hook. It answers three questions: what happens, is it on, did it work.
// Everything else is behind the hook itself.
import { $, h, plural } from './dom.js';
import { ago, resultText } from './hook-activity.js';
import { state } from './state.js';
import { tableCard } from './tables.js';
import { hostOf } from './urls.js';

export function onThisSite(rule) {
  try {
    return new URL(state.tab?.url).origin === rule.origin;
  } catch {
    return false;
  }
}

// Say what happens next, since a hook does nothing at the moment it is saved.
export function sayHookSaved(kind) {
  $('hook-saved').textContent = 'Saved. ' + {
    suggest: 'The button appears above the message box in Chat on that site.',
    run: 'It runs the next time that happens, while Harness203 is open in the tab.',
    schedule: 'It runs by itself while Chrome is open. Results appear here.',
    after: 'It happens the next time that skill finishes.',
    style: 'It applies now and on every visit.',
    off: 'It is still paused. Press Resume to start it again.',
  }[kind];
}

// What a hook found, with the value first. `entry` is one kept result, `was` an earlier one that differed.
export const reading = (entry, was, isNew) => [
  entry.value && h('b', { class: 'hook-value', text: entry.value }),
  was && h('span', { text: 'Was ' + was.value + ' ' + ago(was.at) }),
  (isNew || !shown(entry)) && h('span', { class: 'hook-news' + (isNew ? ' new' : ''), text: shown(entry) ? 'New' : (isNew ? 'New: ' : '') + brief(entry) }),
];
const shown = (entry) => entry.table?.answer || entry.value === resultText(entry); // the table or the value already says it
// Rows are shown as a table, so the line cut from them says only how many there are.
const brief = (entry) => entry.table?.answer ? plural(entry.table.total, 'row') : resultText(entry);

// What it collected, as the same table Chat gives: some rows here, all of them in a window, to copy or save.
// The hook chose the order of its columns, so the first ones show.
export const rowsCard = (table, source, most = 10) => table && h('div', { class: 'hook-rows' }, tableCard(table, null, table.columns.slice(0, 3), { most, ...(source && { source }) }),
  table.total > table.rows.length && h('span', { text: 'Kept the first ' + table.rows.length + ' of ' + plural(table.total, 'row') + '.' }));

// Every value it kept, newest first, without opening the hook.
const opened = new Set(); // the list is drawn again after each run
function earlier(id, results) {
  return h('details', { class: 'hook-values', open: opened.has(id), ontoggle: (ev) => opened[ev.currentTarget.open ? 'add' : 'delete'](id) },
    h('summary', { text: 'All results (' + results.length + ')' }),
    h('ol', {}, results.map((entry) => h('li', {}, h('b', { text: entry.value || brief(entry) }), h('span', { text: ago(entry.at) })))));
}

export function hookRow(rule, { title, detail, status, good, on, toggle, open, remove, link, news, isNew, results = [] }) {
  const section = rule.path === '/' ? '' : 'Under ' + rule.path + ' · ';
  return h('div', { class: 'saved-style' },
    h('div', { class: 'hook-top' },
      open ? h('button', { type: 'button', class: 'hook-open', onclick: open }, h('strong', { text: title })) : h('strong', { text: title }),
      h('button', { type: 'button', class: 'ghost', 'aria-label': (on ? 'Pause ' : 'Resume ') + title, text: on ? 'Pause' : 'Resume', onclick: toggle })),
    h('span', { text: section + detail }),
    ...(news ? reading(news, news.value && results.slice(results.indexOf(news) + 1).find((entry) => entry.value && entry.value !== news.value), isNew) : []),
    rowsCard(news?.table, { url: rule.page, title: '' }, 5),
    results.length > 1 && earlier(rule.id, results),
    h('div', { class: 'hook-status' },
      h('span', { class: good ? 'good' : '', text: status }), link,
      h('button', { type: 'button', class: 'link', text: 'Delete', 'aria-label': 'Delete ' + title, onclick: remove })));
}

// Hooks for the site on screen come first. The others are folded, one line for each site.
// Skill hooks and styles are drawn apart, so each replaces only its own rows.
export function placeRows(kind, rules, rows, here) {
  here.replaceChildren(...rows.filter((_, i) => onThisSite(rules[i])));
  const box = $('hooks-others');
  for (const row of box.querySelectorAll('[data-kind=' + kind + ']')) row.remove();
  rows.forEach((row, i) => {
    const { origin } = rules[i];
    if (onThisSite(rules[i])) return;
    let group = [...box.children].find((g) => g.dataset.origin === origin);
    if (!group) {
      // Plain http is a different site, so say so.
      group = h('details', { class: 'doc-item', 'data-origin': origin }, h('summary', {},
        h('b', { text: String(origin).startsWith('https:') ? hostOf(origin) : String(origin) }), h('span')));
      box.append(group);
    }
    row.dataset.kind = kind;
    group.append(row);
  });
  for (const group of [...box.children]) {
    const count = group.childElementCount - 1;
    if (!count) group.remove();
    else group.querySelector('summary span').textContent = plural(count, 'hook');
  }
}
