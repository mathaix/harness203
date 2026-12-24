// One look for every saved hook. It answers three questions: what happens, is it on, did it work.
// Everything else is behind the hook itself.
import { $, h, plural } from './dom.js';
import { state } from './state.js';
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

export function hookRow(rule, { title, detail, status, good, on, toggle, open, remove, link, news, isNew }) {
  const section = rule.path === '/' ? '' : 'Under ' + rule.path + ' · ';
  return h('div', { class: 'saved-style' },
    h('div', { class: 'hook-top' },
      open ? h('button', { type: 'button', class: 'hook-open', onclick: open }, h('strong', { text: title })) : h('strong', { text: title }),
      h('button', { type: 'button', class: 'ghost', 'aria-label': (on ? 'Pause ' : 'Resume ') + title, text: on ? 'Pause' : 'Resume', onclick: toggle })),
    h('span', { text: section + detail }),
    news && h('span', { class: 'hook-news' + (isNew ? ' new' : ''), text: (isNew ? 'New: ' : '') + news }),
    h('div', { class: 'hook-status' },
      h('span', { class: good ? 'good' : '', text: status }), link,
      remove && h('button', { type: 'button', class: 'link', text: 'Delete', onclick: remove })));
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
