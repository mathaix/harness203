// Cards of HTML the model shows in the chat.
import DOMPurify from 'dompurify';
import { clip, h } from './dom.js';

// HTML the model writes for the chat is untrusted, like HTML for a page: it may have been
// steered by what the model read. Only plain markup and inline styles get through; only
// embedded data: images stay; style that loads anything is dropped; links open in a new tab.
const CARD_PURIFY = {
  FORBID_TAGS: ['base', 'meta', 'link', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'option', 'video', 'audio', 'source', 'track', 'svg', 'math', 'template', 'noscript'],
  FORBID_ATTR: ['action', 'formaction', 'ping', 'srcdoc', 'srcset', 'background', 'poster'],
};

function cleanCard(html) {
  const clean = DOMPurify.sanitize(String(html ?? '').slice(0, 50_000), CARD_PURIFY);
  const doc = new DOMParser().parseFromString('<body>' + clean, 'text/html');
  // Nothing in a card may load from the network: a model steered by a page could put the
  // user's data into an image address. Only images embedded as data stay, and any style
  // that could fetch (url(), image-set(), @import, or CSS escapes that hide them) is dropped.
  for (const img of doc.querySelectorAll('img')) if (!/^data:image\/(png|jpe?g|gif|webp);/i.test(img.getAttribute('src') ?? '')) img.remove();
  for (const el of doc.querySelectorAll('[style]')) if (/(?:url|src)\s*\(|image-set|@import|expression\s*\(|\\/i.test(el.getAttribute('style'))) el.removeAttribute('style');
  for (const a of doc.querySelectorAll('a')) {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  }
  return doc.body.innerHTML;
}

export function showHtml({ html, title }) {
  const clean = cleanCard(html);
  if (!clean.trim()) throw new Error('Nothing was left to show once the HTML was cleaned. Use plain HTML with inline styles.');
  const name = clip(String(title ?? '').replace(/\s+/g, ' ').trim(), 80);
  return { result: `Shown in the chat${name ? ` as “${name}”` : ''}. The user can see it, so do not repeat it.`, summary: name ? `Showed “${name}”` : 'Showed a card', html: clean, title: name };
}

// The card lives in a shadow root, so its styles cannot reach the panel's and the panel's cannot reach it.
export function htmlCard(html, title) {
  const view = h('div', { class: 'htmlview' });
  view.attachShadow({ mode: 'open' }).innerHTML = `<style>.body{color-scheme:light;padding:12px;background:#fff;color:#1d1d1f;font:13px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}a{color:#0b57d0}img{max-width:100%}</style><div class="body">${html}</div>`;
  const copy = h('button', {
    type: 'button',
    class: 'copy',
    text: 'Copy HTML',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(html);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Copy failed';
      } finally {
        setTimeout(() => (copy.textContent = 'Copy HTML'), 1500);
      }
    },
  });
  return h('div', { class: 'htmlcard' }, h('div', { class: 'datahead' }, h('strong', { text: title || 'Card' }), copy), view);
}
