// One look for every saved hook, with those for the site on screen first.
import { h } from './dom.js';
import { state } from './state.js';
import { hostOf } from './urls.js';

export function onThisSite(rule) {
  try {
    return new URL(state.tab?.url).origin === rule.origin;
  } catch {
    return false;
  }
}

function where(rule) {
  const section = rule.path === '/' ? '' : rule.path + ' and its subpages';
  if (onThisSite(rule)) return section || 'Whole site';
  // Plain http is a different site, so say so.
  return (rule.origin.startsWith('https:') ? hostOf(rule.origin) : rule.origin) + section;
}

export function hookRow(rule, { title, detail, status, on, good = false, toggle, edit, remove }) {
  return h('div', { class: 'saved-style' },
    h('strong', { text: title }),
    h('span', { text: where(rule) + ' · ' + detail }),
    h('div', { class: 'actions' },
      h('label', {},
        h('input', { type: 'checkbox', role: 'switch', checked: on, 'aria-label': title, onchange: toggle }),
        h('span', { class: good ? 'applied' : '', text: status })),
      edit && h('button', { type: 'button', class: 'ghost', text: 'Edit', onclick: edit }),
      h('button', { type: 'button', class: 'ghost danger', text: 'Delete', onclick: remove })));
}

export function placeRows(rules, rows, here, elsewhere) {
  here.replaceChildren(...rows.filter((_, i) => onThisSite(rules[i])));
  elsewhere.replaceChildren(...rows.filter((_, i) => !onThisSite(rules[i])));
}
