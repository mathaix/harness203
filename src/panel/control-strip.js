// Move the same DOM between two extension documents. The original panel
// owns the listeners and the live group. No controller messaging API.
import { $, h } from './dom.js';
import { workspaceRow } from './control-spec.js';

export function controlStrip(spec, controls, message) {
  const root = h('div', { class: 'view-controls', role: 'group', 'aria-label': spec?.title ?? 'Live views' });
  let stack = $('view-groups');
  if (!stack) {
    stack = h('div', { id: 'view-groups' });
    $('composer').before(stack);
  }
  stack.append(root);
  const body = h('div', { class: 'view-rows' });
  for (const row of spec?.rows ?? [workspaceRow]) {
    body.append(h('div', { class: 'view-row' }, row.map(({ action, label }) => {
      const el = controls[action];
      if (label) el.textContent = label;
      el.dataset.action = action;
      return el;
    })));
  }
  body.append(message);
  if (spec) {
    const title = h('button', { type: 'button', class: 'view-title', text: spec.title, 'aria-expanded': 'true' });
    title.onclick = () => {
      // Stop keyboard and pointer input as soon as the rows start folding.
      body.inert = !body.inert;
      title.setAttribute('aria-expanded', String(!body.inert));
    };
    root.append(h('div', { class: 'view-row' }, title, spec.detachable && detachButton(root, body, title, message)));
  }
  root.append(body);
  return root;
}

function detachButton(root, body, title, message) {
  const button = h('button', { type: 'button', class: 'view-dock', text: 'Detach' });
  const bringBack = h('button', { type: 'button', class: 'view-dock', text: 'Dock here', onclick: () => dock(true) });
  const stub = h('div', { class: 'view-controls view-row' }, h('strong', { text: title.textContent }), bringBack);
  let popup;
  function dock(close) {
    if (!popup) return;
    const detached = popup;
    popup = null;
    detached.removeEventListener('pagehide', restore);
    window.removeEventListener('pagehide', dispose);
    root.removeEventListener('dispose', dispose);
    stub.replaceWith(root);
    button.textContent = 'Detach';
    if (close) detached.close();
  }
  const restore = () => dock(false);
  const dispose = () => dock(true);
  button.onclick = async () => {
    if (popup) return dock(true);
    button.disabled = true;
    try {
      const url = chrome.runtime.getURL('controller.html#' + crypto.randomUUID());
      const win = await chrome.windows.create({ type: 'popup', url, width: 390, height: 220 });
      for (let i = 0; i < 60; i++) {
        const view = chrome.extension.getViews({ windowId: win.id }).find(v => v.location.href === url && v.document.readyState === 'complete');
        if (view) {
          if (!root.isConnected || root.inert) return view.close();
          popup = view;
          popup.addEventListener('pagehide', restore);
          window.addEventListener('pagehide', dispose);
          root.addEventListener('dispose', dispose);
          root.replaceWith(stub);
          popup.document.body.append(root);
          popup.document.title = title.textContent + ' · Harness203';
          button.textContent = 'Dock';
          if (body.inert) title.click();
          button.focus();
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      const tab = await chrome.tabs.get(win.tabs[0].id);
      if (tab.url === url) await chrome.tabs.remove(tab.id);
      throw new Error();
    } catch {
      message.textContent = 'Could not detach controls. Try again.';
    } finally {
      button.disabled = false;
    }
  };
  return button;
}
