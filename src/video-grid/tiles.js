import { h, icon } from '../panel/dom.js';
import { manualPlayback } from '../../tools/browser-layout/videos.js';
import { player } from './players.js';

const states = {
  loading: 'Loading…', ready: 'Ready', playing: 'Playing', buffering: 'Buffering', paused: 'Paused',
  ended: 'Ended', error: 'Unavailable', blocked: 'Press play',
};

// Keep the iframe attached for the entire life of its source. Listeners
// read the current index, including after a removal or an undo.
export function gridTiles(board, tiles, { nameOf, replaceButton, feature, select, changed }) {
  function insert(source, index) {
    const manual = manualPlayback(source);
    const xPost = source.provider === 'X';
    const frame = h('iframe', { allow: 'autoplay; fullscreen; picture-in-picture', allowfullscreen: true,
      sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox' });
    const listen = h(manual ? 'span' : 'button', { class: 'listen' }, h('span', { class: 'number' }), h('bdi'));
    if (!manual) listen.onclick = () => select(index);
    const status = h('span', { class: 'state', text: manual ? 'Manual' : states.loading });
    const link = h('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer',
      text: xPost ? 'Open in X ↗' : source.provider + ' ↗' });
    const star = h('button', { class: 'feature', title: 'Feature this video', 'aria-pressed': 'false',
      onclick: () => feature(index) }, icon('feature'));
    const actions = h('div', { class: 'actions' }, link, star);
    const footer = h('footer', { tabindex: -1 }, listen, status, actions);
    const article = h('article', xPost ? { class: 'x-post' } : {}, frame, footer);
    status.hidden = xPost;
    function renumber(next) {
      index = next;
      const title = nameOf(source, index);
      frame.title = title;
      star.setAttribute('aria-label', 'Feature ' + title);
      listen.firstChild.textContent = String(index + 1).padStart(2, '0');
      listen.lastChild.textContent = title;
      if (!manual) {
        listen.title = 'Listen to ' + title;
        listen.setAttribute('aria-label', listen.title);
      }
      link.setAttribute('aria-label', 'Open ' + title + ' on ' + source.provider);
      actions.querySelector('.replace')?.remove();
      actions.append(replaceButton(footer, index, title));
    }
    renumber(index);
    const previous = tiles[index];
    if (previous) {
      previous.player.dispose();
      previous.article.replaceWith(article);
    } else board.insertBefore(article, board.children[index] ?? null);
    const tile = { youtube: source.provider === 'YouTube', state: manual ? 'manual' : 'loading', article, listen, feature: star, renumber };
    tiles[index] = tile;
    tile.player = player(frame, source, (state, label = states[state]) => {
      if (state === tile.state && status.textContent === label) return;
      tile.state = status.dataset.state = state;
      status.textContent = label;
      listen.disabled = state === 'error';
      changed(tile, index);
    });
  }

  // Reparenting even a retained article would reload its iframe. Delete
  // outgoing players first, then insert only the gaps in document order.
  function reconcile(previous, { slots, sources }) {
    const kept = slots.map((slot, i) => previous[slot] === sources[i] ? tiles[slot] : null);
    for (const tile of tiles) if (!kept.includes(tile)) {
      tile.player.dispose();
      tile.article.remove();
    }
    tiles.splice(0, tiles.length, ...kept);
    sources.forEach((source, i) => {
      if (tiles[i]) tiles[i].renumber(i);
      else insert(source, i);
    });
  }
  return { insert, reconcile };
}
