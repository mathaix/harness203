// Search saved catalogs locally. The same choices work in Settings and Chat.
import { composing, h, icon, plural } from './dom.js';
import { OPENROUTER, modelHint, modelLabel, readsPictures } from './providers.js';
import { APPLE } from './apple-model.js';
import { CHROME } from './chrome-model.js';
import { latestModels } from './model-releases.js';

export const SEARCH_FROM = 9;
export const labelFor = (p, m) => p.api === APPLE.api ? APPLE.label : p.api === CHROME.api ? CHROME.label : p.auth === 'chatgpt' && p.labels?.[m] || modelLabel(m);

const normalize = (s) => s.toLowerCase().replace(/[\s._:/-]+/g, ' ').trim();

export function matchingModels(provider, query, publisher = '') {
  const words = normalize(query).split(' ').filter(Boolean);
  return provider.models.filter((id) => {
    if (publisher && !id.startsWith(publisher + '/')) return false;
    if (!words.length) return true;
    const text = normalize([provider.name, id, labelFor(provider, id)].join(' '));
    return words.every(word => text.includes(word));
  });
}

// OpenRouter IDs start with the publisher. Keep the actual ID for selection.
export function publisherFilter(provider, redraw) {
  if (provider.api !== OPENROUTER.api || provider.baseUrl !== OPENROUTER.baseUrl || provider.models.length < SEARCH_FROM) return null;
  const names = [...new Set(provider.models.filter(id => id.includes('/')).map(id => id.split('/')[0]))].sort();
  if (names.length < 2) return null;
  return h('select', { class: 'publisher', 'aria-label': 'Filter by publisher', onchange: redraw },
    h('option', { value: '', text: 'All publishers' }),
    names.map(name => h('option', { value: name, text: name })),
  );
}

export function modelPicker(providers, current, mark, choose, chat) {
  providers = providers.map(p => ({ ...p, models: latestModels(p.models) }));
  const total = providers.reduce((n, p) => n + p.models.length, 0);
  const root = h('div', { class: 'model-picker' });
  const list = h('div', { class: 'model-results' });
  const search = total >= SEARCH_FROM ? h('input', {
    id: chat ? 'model-search' : null, type: 'search', spellcheck: 'false',
    'aria-label': 'Search models', placeholder: chat ? 'Search providers and models' : 'Search models',
    oninput: draw,
  }) : null;
  let scope, publisher;
  function browse(p) {
    scope = p;
    publisher = p && publisherFilter(p, draw);
    const back = p && providers.length > 1 && h('button', {
      type: 'button', class: 'all-providers', onclick: () => browse(null),
    }, icon('back', 'small'), 'All providers');
    root.replaceChildren(...[back, search, publisher, list].filter(Boolean));
    draw();
    if (root.isConnected) (search || list.querySelector('button'))?.focus();
  }

  function draw() {
    const items = [];
    const query = search?.value.trim() ?? '';
    for (const p of scope ? [scope] : providers) {
      const matches = matchingModels(p, query, publisher?.value);
      if (!matches.length) continue;
      const active = current?.provider.id === p.id ? current.modelId : null;
      const collapse = !scope && matches.length >= SEARCH_FROM;
      if (collapse) {
        items.push(h('button', { type: 'button', class: 'group-name browse', onclick: () => browse(p) },
          mark(p), h('span', { text: p.name }), h('small', { text: plural(matches.length, 'model') }), icon('chevron', 'small')));
      } else if (chat) {
        items.push(h('div', { class: 'group-name' }, mark(p), p.name));
      }
      // Keep the current choice visible without burying the next provider.
      const activeIndex = matches.indexOf(active);
      if (activeIndex > 0 && p.models.length >= SEARCH_FROM) {
        matches.splice(activeIndex, 1);
        matches.unshift(active);
      }
      if (collapse) {
        if (query) matches.splice(3);
        else if (activeIndex >= 0) matches.splice(1);
        else continue;
      }
      for (const id of matches) {
        const sees = readsPictures({ ...p, modelId: id });
        items.push(h('button', {
          type: 'button', class: active === id ? 'current' : '', 'data-model': id,
          'aria-current': String(active === id), 'aria-label': labelFor(p, id) + ' via ' + p.name,
          title: [modelHint(id) || id, sees && 'reads pictures'].filter(Boolean).join(' · '),
          onclick: () => choose(p, id),
        }, h('span', { text: labelFor(p, id) }), sees && icon('eye', 'small vision'), active === id && icon('check', 'small')));
      }
    }
    if (!items.length) items.push(h('div', { class: 'menuhint', role: 'status', text: 'No matches. Try another search or clear the filters.' }));
    list.replaceChildren(...items);
    list.scrollTop = 0;
  }

  root.addEventListener('keydown', (e) => {
    if (e.target === publisher || composing(e)) return;
    if (e.key === 'Enter' && e.target === search) {
      e.preventDefault();
      const matches = list.querySelectorAll('[data-model]');
      if (matches.length === 1 && !list.querySelector('.browse')) matches[0].click();
      else list.querySelector('button')?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [...list.querySelectorAll('button')];
    if (!buttons.length) return;
    const i = buttons.indexOf(e.target);
    const next = e.key === 'ArrowDown' ? i + 1 : (i <= 0 ? buttons.length - 1 : i - 1);
    e.preventDefault();
    buttons[next % buttons.length].focus();
  });
  browse(providers.length === 1 ? providers[0] : null);
  return root;
}
