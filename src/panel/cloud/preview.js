// A fixed sample. Previewing it never reads local work or contacts Cloud.
import { h } from '../dom.js';

const items = [
  ['Table', 'Kyoto stays', 'Nagi Inn · $148 per night\nKamo House · $185 per night\nSora Machiya · $220 per night'],
  ['Chat', 'Two nights in Kyoto', 'Which stay is near the temples?\n\nNagi Inn is in Higashiyama, a short walk from the temples.'],
  ['File', 'Weekend itinerary', 'Saturday · Check in at Nagi Inn and explore Higashiyama.\nSunday · Walk along the Kamo River.'],
  ['Routine', 'Compare hotel prices', 'Read each hotel’s nightly rate, sort by price and save a comparison table.'],
];

export function preview() {
  const results = h('div', { class: 'sample-results' });
  const count = h('p', { role: 'status' });
  function filter() {
    const query = search.value.trim().toLowerCase();
    const matches = items.filter(row => row.join(' ').toLowerCase().includes(query));
    results.replaceChildren(...matches.map(([type, title, text], i) =>
      h('details', { open: i === 0 }, h('summary', { text: title + ' · ' + type }), h('p', { text }))));
    count.textContent = matches.length ? matches.length + (matches.length === 1 ? ' sample item' : ' sample items') : 'No matches. Try “Kyoto”.';
  }
  const search = h('input', { type: 'search', placeholder: 'Search saved work', 'aria-label': 'Search saved work', oninput: filter });
  const dialog = h('dialog', { class: 'workspace-preview', 'aria-label': 'Workspace preview' },
    h('h2', { text: 'Workspace preview' }), search, count, results,
    h('button', { type: 'button', class: 'ghost', text: 'Close preview', onclick: () => dialog.close() }));
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  filter();
  dialog.showModal();
}
