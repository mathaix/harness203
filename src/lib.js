// Helpers shared by the panel and the content script.

export const uid = () => Math.random().toString(36).slice(2, 10);
export const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// Text from a page, made safe to place inside a message to the model: every line is marked as a
// quote, so none of it can start a line the way our own markers ([Page], [Selection], …) do.
export const quoted = (s) => String(s ?? '').replace(/^/gm, '> ');

// Build interface from DOM calls only, never from markup strings.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
