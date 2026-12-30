// The panel's views (chat, history, skills, tools, hooks, docs, settings) and its pop-up menus.
import { $, icon } from './dom.js';

const VIEWS = ['terms', 'chat', 'history', 'skills', 'tools', 'hooks', 'docs', 'settings'];
const drawn = {}; // view -> what to draw when it is shown

// Have `draw` run each time the view is shown.
export const onView = (name, draw) => (drawn[name] ??= []).push(draw);

export const inView = (name) => document.body.dataset.view === name;

// Keep one entry per section. Returning to Chat starts a fresh path, and
// visiting an earlier section cuts off the loop (Tools → Docs → Tools).
const trail = [];
const section = (name) => $(name + '-view');

// Back uses the editor's own Cancel action. If several drafts are open in
// Settings, leave the explicit Cancel buttons to decide which one to close.
const editors = [
  ['server-form', 'Connection', '#server-cancel'],
  ['provider-form', 'Model provider', '#provider-cancel'],
  ['destination-form', 'Destination', '#destination-cancel'],
  ['agentskill-review', 'Skill review', '.discard'],
  ['routines-list', 'Edit routine', '.discard'],
  ['routine-import-review', 'Import routine', '.discard'],
  ['hook-edit', 'Hook', '#hook-cancel'],
];

function editor(name) {
  const view = section(name);
  let current;
  for (const [id, title, selector] of editors) {
    const container = $(id);
    if (!view.contains(container)) continue;
    for (const cancel of container.querySelectorAll(selector)) {
      if (!cancel.checkVisibility()) continue;
      if (current) return;
      current = { title: container.dataset.title ?? title, cancel };
    }
  }
  return current;
}

function updateBack() {
  const name = document.body.dataset.view;
  const back = section(name)?.querySelector(':scope > .viewhead [data-back]');
  if (!back) return;
  if (name === 'settings' && section(name).classList.contains('first-connect')) {
    section(name).querySelector('.viewhead h2').textContent = 'Connect a model';
    back.textContent = 'Skip for now';
    return;
  }
  const active = editor(name);
  const heading = section(name).querySelector('.viewhead h2');
  const title = active?.title ?? (name === 'tools' ? 'Integrations' : $('nav-' + name).getAttribute('aria-label'));
  if (heading.textContent !== title) heading.textContent = title;
  const parent = active ? name : trail.at(-1)?.name;
  const label = parent ? $('nav-' + parent).getAttribute('aria-label') : 'chat';
  if (back.textContent !== 'Back to ' + label) back.replaceChildren(icon('back', 'small'), 'Back to ' + label);
}

function back() {
  const name = document.body.dataset.view;
  if (name === 'settings' && section(name).classList.contains('first-connect')) {
    $('provider-cancel').click();
    return showView('chat');
  }
  const cancel = editor(name)?.cancel;
  if (cancel) {
    cancel.click();
    if (name !== 'tools') section(name).querySelector('[data-back]').focus({ preventScroll: true });
    return;
  }
  const previous = trail.pop();
  showView(previous?.name ?? 'chat', true);
  if (previous) {
    section(previous.name).scrollTop = previous.scroll;
    section(previous.name).querySelector('[data-back]')?.focus({ preventScroll: true });
  }
}

// keepMenus: the panel's start calls this after the buttons already work, so a menu the user has opened stays.
export function showView(name, returning = false, keepMenus = false) {
  const from = document.body.dataset.view;
  if (import.meta.cloudEnabled && document.body.classList.contains('model-needed') && name === 'chat') name = 'settings';
  if (name === 'chat' || name === 'terms') trail.length = 0;
  else if (!returning && from && from !== name && from !== 'terms' && from !== 'chat') {
    const index = trail.findIndex((entry) => entry.name === name);
    if (index >= 0) trail.length = index;
    else trail.push({ name: from, scroll: section(from).scrollTop });
  }
  if (from && from !== name) section(from).dispatchEvent(new CustomEvent('viewleave', { detail: name }));
  for (const v of VIEWS) {
    $(`${v}-view`).hidden = v !== name;
    const nav = $(`nav-${v}`);
    if (nav) {
      if (v === name) nav.setAttribute('aria-current', 'page');
      else nav.removeAttribute('aria-current');
    }
  }
  document.body.dataset.view = name;
  const menuOpen = keepMenus && MENUS.some((id) => $(id)?.matches(':popover-open'));
  if (!menuOpen) closeMenus();
  for (const draw of drawn[name] ?? []) draw();
  updateBack();
  if (menuOpen) return;
  if (name === 'chat') $('input').focus();
  else if (name === 'settings' && from === 'account' && document.body.classList.contains('model-needed')) {
    $('nav-settings').focus();
  }
  else if (name === 'terms') $('terms-view')?.querySelector('h2')?.focus();
}

export function wireNavigation() {
  if (import.meta.cloudEnabled) VIEWS.push('account');
  for (const name of VIEWS) {
    $('nav-' + name)?.addEventListener('click', () => {
      if (import.meta.cloudEnabled && name === 'settings' && inView('settings') && document.body.classList.contains('model-needed')) return;
      if (!inView(name) || name === 'chat') showView(name);
      else if (editor(name) || section(name).classList.contains('first-connect')) back();
      else showView('chat');
    });
  }
  for (const button of document.querySelectorAll('[data-back]')) button.addEventListener('click', back);
  // Inline editors either toggle a form or insert a review card.
  const observer = new MutationObserver(updateBack);
  for (const [id] of editors) observer.observe($(id), { childList: true, attributeFilter: ['hidden'] });
  observer.observe($('destinations-group'), { attributeFilter: ['open'] });
}

export function openDocs(sectionId) {
  showView('docs');
  if (sectionId) $(sectionId)?.scrollIntoView({ block: 'start' });
}

const MENUS = ['model-menu', 'routines-menu', 'tabs-menu'];

export function wireMenu(triggerId, populate, focus) {
  const trigger = $(triggerId);
  const menu = trigger.popoverTargetElement;
  function prepare(event) {
    $('slash-menu').hidden = true;
    $('slash-btn')?.setAttribute('aria-expanded', 'false');
    populate(event);
  }
  function sync() {
    const open = menu.matches(':popover-open');
    trigger.setAttribute('aria-expanded', String(open));
    if (open) focus?.(menu);
  }
  menu.addEventListener('beforetoggle', event => {
    if (event.newState === 'open') prepare(event);
  });
  menu.addEventListener('toggle', sync);
  // Chrome can open the popover while the panel is still reading saved settings.
  // Both events may have already fired by the time we get here.
  if (menu.matches(':popover-open')) {
    prepare();
    sync();
  }
}

export function closeMenus() {
  for (const id of MENUS) {
    const el = $(id);
    if (el?.matches(':popover-open')) el.hidePopover();
  }
  $('slash-menu').hidden = true;
  $('slash-btn')?.setAttribute('aria-expanded', 'false');
  $('input')?.setAttribute('aria-expanded', 'false');
  $('input')?.removeAttribute('aria-activedescendant');
}
