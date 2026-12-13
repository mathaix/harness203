// Keep the owner's filter and expanded details when another batch comes in.
import { photoSource, loadPhoto } from './creator-photos.js';
import { clip, h } from './dom.js';

const groups = { all: 'All', creator: 'Creators', partner: 'Partners', excluded: 'Excluded' };
const link = (href, text) => h('a', { href, text, target: '_blank', rel: 'noopener noreferrer' });

function leadCard(card, open, photos) {
  const { type, name, towns, why, url, gap, evidence, posts, next, pitch, cells } = card;
  const label = type === 'partner' ? 'Local partner' : type === 'excluded' ? 'Excluded' :
    gap ? 'Unverified creator' : card.recommend ? 'Recommended creator' : 'Creator';
  const initials = name.match(/[\p{L}\p{N}]+/gu)?.slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || '?';
  const platform = photoSource(url)?.platform;
  const avatar = h('span', { class: 'creator-avatar', 'aria-hidden': 'true', text: initials });
  const thumbnails = h('div', { class: 'creator-posts' });
  const postLinks = (posts ?? []).map((post, i) => link(post, 'Post ' + (i + 1)));
  if (type !== 'excluded') {
    photos.register(url, false, avatar, '');
    posts?.forEach((post, i) => {
      const target = link(post, '');
      thumbnails.append(target);
      photos.register(post, true, target, 'Open post ' + (i + 1), postLinks[i]);
    });
  }
  const short = clip(why, 132);
  return h('article', { class: 'creator-pick', 'data-type': type },
    h('div', { class: 'creator-identity' }, avatar, h('div', {},
      h('strong', { class: 'creator-label', text: label }),
      h('h3', { text: name }),
      h('div', { class: 'creator-town', text: [platform, towns].filter(Boolean).join(' · ') }))),
    thumbnails,
    h('p', { text: short }),
    h('div', { class: 'creator-evidence', text: gap || evidence || '' }),
    h('div', { class: 'sources' }, url && link(url, 'View profile'), postLinks),
    (next || pitch || cells || short !== why) && h('details', { open },
      h('summary', { text: type === 'excluded' ? 'When to reconsider' : 'Evidence and next steps' }),
      short !== why && h('p', { text: why }),
      cells?.[10] && h('p', { text: 'Reach · ' + cells[10] }),
      cells && h('p', { text: 'Relevant posts reviewed · ' + cells[5] }),
      cells?.[8] && h('p', {}, cells[8] + ' ', link(cells[9], 'Contact source')),
      next && h('p', {}, h('strong', { text: 'Check next' }), ' · ' + next),
      pitch && h('p', {}, h('strong', { text: 'Collaboration idea' }), ' · ' + pitch)));
}

// Each shortlist owns its downloads. An updated batch can reuse an image
// or join a pending request without holding up the model or the other cards.
function photoControls(turnSignal, root) {
  const cache = new Map();
  const slots = new Map();
  const active = new Set();
  const cancel = new AbortController();
  const signal = AbortSignal.any([turnSignal, cancel.signal]);
  const button = h('button', { type: 'button', class: 'creator-load', text: 'Cancel loading photos', hidden: true,
    onclick: () => cancel.abort() });
  const status = h('div', { class: 'creator-town', role: 'status' });
  const controls = h('div', {}, button, status);
  // New chat can remove the list after the model finishes, while previews
  // are still loading. Watch for removal only while requests are in flight.
  const removal = new MutationObserver(() => {
    if (!controls.isConnected) cancel.abort();
  });

  function register(href, post, target, alt, fallback) {
    const source = photoSource(href, post);
    if (!source) return;
    if (!slots.has(href)) slots.set(href, { source, display: [] });
    const show = (src) => {
      target.replaceChildren(h('img', { src, alt }));
      if (fallback) fallback.hidden = true;
    };
    slots.get(href).display.push({ target, show });
    if (cache.get(href)) show(cache.get(href));
  }

  function refresh() {
    if (signal.aborted || !controls.isConnected) {
      removal.disconnect();
      button.hidden = true;
      return;
    }
    const visible = [...slots].filter(([, slot]) => slot.display.some(({ target }) => !target.closest('article').hidden));
    for (const [href, { source }] of visible) {
      if (active.size >= 3) break;
      if (cache.has(href) || active.has(href)) continue;
      active.add(href);
      loadPhoto(source, signal).then((src) => {
        active.delete(href);
        if (!signal.aborted && controls.isConnected) {
          cache.set(href, src);
          if (src) for (const { show } of slots.get(href)?.display ?? []) show(src);
        }
        refresh();
      });
    }
    button.hidden = !active.size;
    if (active.size) removal.observe(root.parentElement, { childList: true });
    else removal.disconnect();
    status.textContent = visible.length && visible.every(([href]) => cache.get(href) === null) ? 'Public photos unavailable' : '';
  }
  signal.addEventListener('abort', refresh, { once: true });
  return { controls, register, refresh, clear: () => slots.clear() };
}

export function creatorView(turnSignal) {
  let selected = 'all';
  const filters = h('div', { class: 'creator-filters', role: 'group', 'aria-label': 'Filter local leads' });
  const root = h('div', { class: 'creator-results', role: 'region', 'aria-label': 'Local leads' });
  const photos = photoControls(turnSignal, root);
  const list = h('div');
  const exportArea = h('div');
  const count = h('h2', { 'aria-live': 'polite' });
  root.append(count, filters, photos.controls, list, exportArea);
  let entries = new Map();

  function show(group) {
    selected = group;
    for (const button of filters.children) button.setAttribute('aria-pressed', String(button.value === group));
    let visible = 0;
    for (const node of entries.values()) {
      node.hidden = group !== 'all' && node.dataset.type !== group;
      if (!node.hidden) visible++;
    }
    count.textContent = (group === 'all' ? 'Local leads' : groups[group]) + ' · ' + visible;
    photos.refresh();
    exportArea.hidden = group === 'partner' || group === 'excluded';
  }

  for (const [value, text] of Object.entries(groups)) {
    filters.append(h('button', { type: 'button', value, text, onclick: () => show(value) }));
  }
  function update(cards, table) {
    photos.clear();
    const next = new Map();
    for (const card of cards) next.set(card.key, leadCard(card, entries.get(card.key)?.querySelector('details')?.open, photos));
    entries = next;
    list.replaceChildren(...entries.values());
    exportArea.replaceChildren();
    if (table) exportArea.append(h('strong', { text: 'Creators with supporting posts' }), table);
    for (const button of filters.children) {
      button.disabled = button.value !== 'all' && !cards.some((card) => card.type === button.value);
    }
    show(cards.some((card) => card.type === selected) ? selected : 'all');
  }
  return { root, update };
}
