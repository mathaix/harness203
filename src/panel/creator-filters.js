// These controls only change the local shortlist. Comparisons follow the same
// card keys through later searches and never fetch a profile or call a model.
import { h } from './dom.js';

function comparison() {
  const grid = h('div', { class: 'creator-grid' });
  const slots = [0, 1, 2].map(i => h('select', { 'aria-label': 'Creator ' + (i + 1), onchange: draw }));
  const root = h('div', { class: 'creator-comparison', hidden: true },
    h('div', { class: 'creator-slots' }, slots), grid);
  let creators = [];
  function draw() {
    const chosen = slots.filter(s => !s.hidden).map(s => creators.find(c => c.key === s.value)).filter(Boolean);
    for (const slot of slots) {
      for (const option of slot.options) {
        option.disabled = !option.selected && chosen.some(c => c.key === option.value);
      }
    }
    grid.replaceChildren();
    if (chosen.length < 2) {
      grid.append('Choose at least two creators to compare.');
      return;
    }
    const line = (label, read) => {
      const values = chosen.map(read);
      if (!values.some(v => v != null && v !== '')) return;
      grid.append(h('strong', { text: label }), h('div', {}, values.map(v => h('span', { text: v || '—' }))));
    };
    line('Creator', c => c.name);
    line('Platform', c => c.platform);
    line('Market', c => c.market);
    line('Content', c => [c.format, c.language].filter(Boolean).join(' · '));
    line('Followers', c => c.followerLabel);
    line('Median views', c => c.medianViews == null ? '' : c.medianViews.toLocaleString('en-US') + ' (' + c.viewSample + ' posts)');
    line('Relevant posts', c => c.sample);
    line('Customer interest', c => c.interest);
    line('Public contact', c => c.cells?.[8] ? 'Available' : '');
    line('Evidence', c => c.gap || c.why);
    grid.append(h('small', { text: '— means unavailable. Counts reflect the posts reviewed.' }));
  }
  function update(cards) {
    const keep = slots.map(s => s.value).filter(key => cards.some(c => c.key === key));
    creators = cards;
    for (const [i, slot] of slots.entries()) {
      const key = !keep.length && i < 2 ? creators[i]?.key : keep[i];
      slot.replaceChildren(h('option', { value: '', text: i === 2 ? 'Add a third creator' : 'Choose a creator' }),
        ...creators.map(c => h('option', { value: c.key, text: [c.name, c.platform].filter(Boolean).join(' · '), selected: key === c.key })));
      slot.hidden = i === 2 && creators.length < 3;
    }
    draw();
  }
  return { root, update };
}

export function creatorFilters(refilter) {
  const text = h('input', { type: 'search', placeholder: 'Name, market, format or language', 'aria-label': 'Search leads' });
  const platform = h('select', { 'aria-label': 'Platform' },
    ['', 'Instagram', 'TikTok', 'YouTube', 'Other'].map(value => h('option', { value, text: value || 'All platforms' })));
  const bound = (name) => h('input', { type: 'number', min: '0', placeholder: name, 'aria-label': name + ' followers' });
  const min = bound('Minimum');
  const max = bound('Maximum');
  const contact = h('input', { type: 'checkbox' });
  const interest = h('input', { type: 'checkbox' });
  const clear = h('button', { type: 'button', text: 'Clear filters', onclick: () => {
    text.value = platform.value = min.value = max.value = '';
    contact.checked = interest.checked = false;
    refilter();
  } });
  const filters = h('div', { class: 'creator-fields', hidden: true, oninput: refilter },
    text, platform, h('div', {}, 'Followers', h('div', { class: 'creator-bounds' }, min, max)),
    h('label', {}, contact, ' Public contact available'),
    h('label', {}, interest, ' Customer interest on 2+ posts'), clear);
  const compare = comparison();
  const toggle = (label, panel) => h('button', { type: 'button', text: label, 'aria-expanded': 'false',
    onclick: e => {
      panel.hidden = !panel.hidden;
      e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) refilter();
    } });
  const refine = toggle('Filters', filters);
  const compareButton = toggle('Compare', compare.root);
  const notice = h('div', { class: 'skill-subtitle', role: 'status' });
  const root = h('div', { class: 'creator-refine' }, h('div', { class: 'creator-actions' }, refine, compareButton),
    filters, notice, compare.root);

  function matches(c) {
    if (platform.value && (c.platform || 'Other') !== platform.value) return false;
    if (min.value && !(c.followers >= min.valueAsNumber)) return false;
    if (max.value && !(c.followers <= max.valueAsNumber)) return false;
    if (contact.checked && !c.cells?.[8]) return false;
    if (interest.checked && !(c.interestedPosts >= 2)) return false;
    const terms = text.value.toLowerCase().trim().split(/\s+/);
    const haystack = [c.name, c.market, c.why, c.format, c.language].join(' ').toLowerCase();
    return terms.every(t => haystack.includes(t));
  }
  function refresh(visible) {
    const active = [text.value.trim(), platform.value, min.value, max.value, contact.checked, interest.checked].filter(Boolean).length;
    refine.textContent = active ? 'Filters · ' + active : 'Filters';
    notice.textContent = !visible.length ? 'No matches. Adjust or clear the filters.' : active ? 'Exports include all qualifying creators.' : '';
    const creators = visible.filter(c => c.type === 'creator');
    compareButton.disabled = creators.length < 2;
    if (compareButton.disabled) {
      compare.root.hidden = true;
      compareButton.setAttribute('aria-expanded', 'false');
    }
    if (!compare.root.hidden) compare.update(creators);
  }
  return { root, matches, refresh };
}
