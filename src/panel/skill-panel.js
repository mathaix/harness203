// Layouts bind plain text to fixed components. Only extension code can
// supply the optional media adapter, links or the existing table controls.
import { clip, h } from './dom.js';

function item(spec, row, open, media) {
  const field = (name) => name && Object.hasOwn(row, name) ? row[name] : '';
  const title = field(spec.heading);
  const summary = field(spec.summary) || '';
  const short = clip(summary, 132);
  const extra = media?.render(row) ?? {};
  const details = Object.entries(spec.details ?? {}).flatMap(([key, label]) =>
    field(key) ? [h('p', {}, h('strong', { text: label }), ' · ' + field(key))] : []);
  const subtitle = [extra.platform, field(spec.subtitle)].filter(Boolean).join(' · ');
  return h('article', { class: media ? 'skill-pick creator-pick' : 'skill-pick', 'data-type': field(spec.groupBy) },
    h('div', { class: 'skill-identity' }, extra.avatar, h('div', {},
      field(spec.badge) && h('strong', { class: 'skill-label', text: field(spec.badge) }),
      h('h3', { text: title }),
      subtitle && h('div', { class: 'skill-subtitle', text: subtitle }))),
    extra.gallery,
    short && h('p', { text: short }),
    field(spec.status) && h('div', { class: 'skill-evidence', text: field(spec.status) }),
    extra.sources,
    (details.length > 0 || extra.contact || short !== summary) && h('details', { open },
      h('summary', { text: extra.expand || spec.expand || 'Details' }),
      short !== summary && h('p', { text: summary }), extra.contact, details));
}

export function skillView(spec, createMedia) {
  const root = h('div', { class: createMedia ? 'skill-results creator-results' : 'skill-results', role: 'region', 'aria-label': spec.title });
  const media = createMedia?.(root, () => show(selected));
  const filters = h('div', { class: 'skill-filters', role: 'group', 'aria-label': 'Filter ' + spec.title });
  const list = h('div');
  const exportArea = h('div');
  const count = h('h2', { 'aria-live': 'polite' });
  root.append(count, filters);
  if (media) root.append(media.controls);
  root.append(list, exportArea);
  let selected = '';
  let entries = new Map();

  function show(group) {
    selected = group;
    for (const button of filters.children) button.setAttribute('aria-pressed', String(button.value === group));
    const visible = [];
    for (const { node, row } of entries.values()) {
      node.hidden = (!!group && node.dataset.type !== group) || media?.matches?.(row) === false;
      if (!node.hidden) visible.push(row);
    }
    const label = group && Object.hasOwn(spec.filters ?? {}, group) ? spec.filters[group] : group;
    count.textContent = (label || spec.title) + ' · ' + visible.length;
    media?.refresh(visible);
    exportArea.hidden = !!(group && spec.exportGroup && group !== spec.exportGroup);
  }

  // Keys belong to the caller. Reordering or changing one result must
  // preserve other open cards and their in-flight previews.
  function update(records, table) {
    const next = new Map();
    const groups = new Set();
    for (const [key, row] of records) {
      const previous = entries.get(key);
      const signature = JSON.stringify(row);
      if (previous?.signature === signature) next.set(key, previous);
      else {
        const open = previous?.node.querySelector('details')?.open;
        next.set(key, { signature, row, node: item(spec, row, open, media) });
      }
      if (spec.groupBy && Object.hasOwn(row, spec.groupBy) && row[spec.groupBy]) groups.add(row[spec.groupBy]);
    }
    for (const [key, entry] of entries) if (next.get(key) !== entry) entry.node.remove();
    let cursor = list.firstChild;
    for (const { node } of next.values()) {
      if (node !== cursor) list.insertBefore(node, cursor);
      cursor = node.nextSibling;
    }
    entries = next;
    media?.prune(list);
    if (table !== undefined) {
      exportArea.replaceChildren();
      if (table) {
        if (spec.exportTitle) exportArea.append(h('strong', { text: spec.exportTitle }));
        exportArea.append(table);
      }
    }
    const options = spec.filters ? Object.entries(spec.filters)
      : groups.size <= 8 ? [...groups].map((key) => [key, clip(key, 40)]) : [];
    filters.hidden = !options.length;
    if (!filters.children.length || !spec.filters) {
      filters.replaceChildren(...[['', 'All'], ...options].map(([value, text]) =>
        h('button', { type: 'button', value, text, onclick: () => show(value) })));
    }
    for (const button of filters.children) button.disabled = !!button.value && !groups.has(button.value);
    show(groups.has(selected) && options.some(([value]) => value === selected) ? selected : '');
  }
  return { root, update };
}

// A generic panel is a second view of one ordinary table. Column edits
// refresh both views. An unrelated table keeps its usual presentation.
export function tablePanel(spec, table, controls, entry) {
  if (!table.columns.includes(spec.heading)) return controls;
  const view = skillView(spec);
  const records = () => table.rows.map((cells, i) => [i, Object.fromEntries(table.columns.map((key, j) => [key, cells[j]]))]);
  view.update(records(), controls);
  if (entry) {
    const draw = entry.redraw;
    entry.redraw = () => { draw?.(); view.update(records()); };
  }
  return view.root;
}
