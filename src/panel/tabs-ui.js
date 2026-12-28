// Attached-tabs picker (#tabs-menu), bottom-bar indicator (#tabinfo), and removable tab chips.
import { $, clip, h, icon, plural } from './dom.js';
import { state } from './state.js';
import { attachTab, detachTab, listAttachableTabs, MAX_ATTACHED_TABS, onAttachedTabsChange } from './tab.js';
import { hostOf } from './urls.js';

function activeHost() {
  const url = state.tab?.url || '';
  if (!url) return 'this page';
  try {
    return new URL(url).host || url.split(':')[0];
  } catch {
    return url.split(':')[0] || 'this page';
  }
}

export function renderTabInfo() {
  const btn = $('tabinfo');
  if (!btn) return;
  const url = state.tab?.url || '';
  const extra = state.attachedTabs.size;
  btn.classList.toggle('has-extra', extra > 0);
  if (extra === 0) {
    btn.replaceChildren(
      h('span', { class: 'tabinfo-host', text: activeHost() }),
      h('span', { class: 'tabinfo-sep', text: '·', 'aria-hidden': 'true' }),
      h('span', { class: 'tabinfo-plus', text: '+ Tabs' }),
    );
    btn.title = url
      ? `${url}\nThis conversation belongs to this tab, and stays with it from page to page. Click + Tabs to attach other open tabs.`
      : 'Click + Tabs to attach other open tabs.';
    return;
  }
  const total = extra + 1;
  const names = [...state.attachedTabs.values()].map((t) => `${t.title || hostOf(t.url)} (${hostOf(t.url)})`).join(', ');
  btn.replaceChildren(
    h('span', { class: 'tabinfo-count', text: `${plural(total, 'tab')} ▾` }),
  );
  btn.title = `Active: ${activeHost()}. Attached: ${names}`;
}

export function renderTabChips(onChange) {
  return [...state.attachedTabs.values()].map((entry) => {
    const label = entry.title || hostOf(entry.url) || `Tab ${entry.tabId}`;
    return h(
      'span',
      { class: 'chip tab-chip', 'data-tab-id': String(entry.tabId), title: `${label} (${hostOf(entry.url)}) · Attached tab` },
      icon('tab', 'small'),
      h('span', { class: 'chip-label', text: clip(label, 28) }),
      h(
        'button',
        {
          type: 'button',
          title: 'Detach this tab',
          'aria-label': `Detach tab ${label}`,
          onclick: () => {
            detachTab(entry.tabId);
            onChange();
          },
        },
        icon('x', 'small'),
      ),
    );
  });
}

let menuTurn = 0;

export async function renderTabsMenu(onChange, focusTabId = null) {
  const menu = $('tabs-menu');
  if (!menu) return;
  const turn = ++menuTurn;
  let tabs = [];
  try {
    tabs = await listAttachableTabs();
  } catch {}
  if (turn !== menuTurn) return;

  const atLimit = state.attachedTabs.size >= MAX_ATTACHED_TABS;
  const nodes = [
    h(
      'div',
      { class: 'tabs-head' },
      h('span', { class: 'group-name', text: 'Attach open tabs' }),
      h('span', { class: 'tabs-count', text: `${state.attachedTabs.size} / ${MAX_ATTACHED_TABS}` }),
    ),
  ];

  if (!tabs.length) {
    nodes.push(h('div', { class: 'tabs-empty', text: 'No other web tabs open in this window.' }));
  } else {
    for (const t of tabs) {
      const checked = state.attachedTabs.has(t.tabId);
      const disabled = !checked && atLimit;
      nodes.push(
        h(
          'button',
          {
            type: 'button',
            role: 'menuitemcheckbox',
            'aria-checked': String(checked),
            class: checked ? 'tab-opt on' : 'tab-opt',
            'data-tab-id': String(t.tabId),
            disabled,
            title: disabled ? `At most ${MAX_ATTACHED_TABS} tabs can be attached at once` : `${t.title}\n${t.url}`,
            onclick: () => {
              if (state.attachedTabs.has(t.tabId)) detachTab(t.tabId);
              else attachTab(t);
              onChange();
              renderTabsMenu(onChange, t.tabId);
            },
          },
          h('span', { class: 'tab-check', 'aria-hidden': 'true' }, checked ? icon('check', 'small') : null),
          h(
            'span',
            { class: 'tab-meta' },
            h('span', { class: 'tab-title', text: clip(t.title || t.host, 44) }),
            h(
              'span',
              { class: 'tab-host' },
              h('span', { text: t.host }),
              t.discarded ? h('span', { class: 'tab-sleep', text: 'sleeping' }) : null,
            ),
          ),
        ),
      );
    }
  }

  nodes.push(h('div', { class: 'tabs-foot', text: 'Read or search these tabs. Actions use each site’s approval settings.' }));
  menu.replaceChildren(...nodes);
  if (focusTabId != null) {
    menu.querySelector(`button.tab-opt[data-tab-id="${focusTabId}"]`)?.focus();
  }
}

export function openTabsMenu() {
  const menu = $('tabs-menu');
  if (!menu) return;
  if (!menu.matches(':popover-open')) menu.showPopover();
}

export function wireTabs({ onChange, onDetachNote }) {
  const menu = $('tabs-menu');
  const trigger = $('tabinfo');
  if (menu) {
    menu.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return;
      $('slash-menu').hidden = true;
      $('slash-btn')?.setAttribute('aria-expanded', 'false');
      renderTabsMenu(onChange);
    });
    menu.addEventListener('toggle', (e) => {
      const open = e.newState === 'open';
      trigger?.setAttribute('aria-expanded', String(open));
    });
    menu.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = [...menu.querySelectorAll('button.tab-opt:not(:disabled)')];
      if (!items.length) return;
      e.preventDefault();
      const idx = items.indexOf(document.activeElement);
      let next = 0;
      if (e.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length;
      else if (e.key === 'ArrowUp') next = idx <= 0 ? items.length - 1 : idx - 1;
      else if (e.key === 'End') next = items.length - 1;
      items[next].focus();
    });
    // Opened before this ran, so nothing filled it.
    if (menu.matches(':popover-open')) renderTabsMenu(onChange);
  }

  onAttachedTabsChange((ev) => {
    if (ev?.note) onDetachNote?.(ev.note);
    onChange();
    if (menu?.matches(':popover-open')) renderTabsMenu(onChange);
  });
}
