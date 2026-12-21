// Only the approved creator run supplies preview requests and public links.
import { photoSource, loadPhoto } from './creator-photos.js';
import { h } from './dom.js';
import { skillView } from './skill-panel.js';
import { creatorFilters } from './creator-filters.js';

const link = (href, text) => h('a', { href, text, target: '_blank', rel: 'noopener noreferrer' });

function creatorMedia(card, photos, spec) {
  const { name, type, url, posts, cells } = card;
  const initials = name.match(/[\p{L}\p{N}]+/gu)?.slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || '?';
  const avatar = h('span', { class: 'creator-avatar', 'aria-hidden': 'true', text: initials });
  const gallery = h('div', { class: 'creator-posts' });
  const postLinks = (posts ?? []).map((post, i) => link(post, 'Post ' + (i + 1)));
  if (spec.photos && type !== 'excluded') {
    photos.register(url, false, avatar, '');
    if (spec.links) posts?.forEach((post, i) => {
      const target = link(post, '');
      gallery.append(target);
      photos.register(post, true, target, 'Open post ' + (i + 1), postLinks[i]);
    });
  }
  return {
    avatar, gallery, platform: card.platform,
    sources: spec.links && h('div', { class: 'sources' }, url && link(url, 'View profile'), postLinks),
    contact: spec.links && cells?.[8] && h('p', {}, cells[8] + ' ', link(cells[9], 'Contact source')),
    expand: type === 'excluded' && 'When to reconsider',
  };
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
  const status = h('div', { class: 'skill-subtitle', role: 'status' });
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
  // Drop only the targets that were replaced. A pending download can
  // still belong to an unchanged card or to a new card for the same URL.
  function prune(list) {
    for (const [href, slot] of slots) {
      slot.display = slot.display.filter(({ target }) => list.contains(target));
      if (!slot.display.length) slots.delete(href);
    }
  }
  return { controls, register, refresh, prune };
}

export function creatorView({ signal, panel }) {
  const view = skillView(panel, (root, refilter) => {
    const photos = photoControls(signal, root);
    const filters = creatorFilters(refilter);
    return {
      controls: h('div', {}, filters.root, photos.controls),
      matches: filters.matches,
      refresh(visible) { filters.refresh(visible); photos.refresh(); },
      prune: photos.prune,
      render: (card) => creatorMedia(card, photos, panel),
    };
  });
  return {
    root: view.root,
    update(cards, table) {
      const records = cards.map((card) => {
        const badge = card.type === 'partner' ? 'Partner' : card.type === 'excluded' ? 'Excluded' :
          card.gap ? 'Unverified creator' : card.recommend ? 'Recommended creator' : 'Creator';
        const platform = card.url ? photoSource(card.url)?.platform : photoSource(card.posts[0], true)?.platform;
        const reach = card.cells?.[10] || (card.followerLabel ? card.followerLabel + ' followers' : '');
        return [card.key, { ...card, badge, platform, status: card.gap || card.evidence, reach, sample: card.cells?.[5] }];
      });
      view.update(records, table ?? null);
    },
  };
}
