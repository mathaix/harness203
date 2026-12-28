import { h } from '../lib.js';

// Local snapshots share the layout with players, never the playback API.
export function dataCard({ title, text, bars, table }) {
  const card = h('section', { class: 'data-card', 'aria-label': title, tabindex: 0 }, h('h2', { text: title }));
  if (text) card.append(h('p', { text }));
  if (table) card.append(h('table', {}, table.map((row, i) =>
    h('tr', {}, row.map(value => h(i ? 'td' : 'th', { text: value }))))));
  if (bars) {
    const max = Math.max(...bars) || 1;
    const chart = h('ol', {});
    for (const value of bars) {
      const bar = h('span', {});
      bar.style.width = value / max * 100 + '%';
      chart.append(h('li', {}, h('div', {}, bar), h('b', { text: value })));
    }
    card.append(chart);
  }
  return card;
}
