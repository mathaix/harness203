// The panel's views (chat, history, skills, tools, docs, settings) and its pop-up menus.
import { $ } from './dom.js';

const VIEWS = ['terms', 'chat', 'history', 'skills', 'tools', 'docs', 'settings'];
const drawn = {}; // view -> what to draw when it is shown

// Have `draw` run each time the view is shown.
export const onView = (name, draw) => (drawn[name] ??= []).push(draw);

export const inView = (name) => document.body.dataset.view === name;

export function showView(name) {
  for (const v of VIEWS) {
    $(`${v}-view`).hidden = v !== name;
    const nav = $(`nav-${v}`);
    if (nav) {
      if (v === name) nav.setAttribute('aria-current', 'page');
      else nav.removeAttribute('aria-current');
    }
  }
  document.body.dataset.view = name;
  closeMenus();
  for (const draw of drawn[name] ?? []) draw();
  if (name === 'chat') $('input').focus();
  else if (name === 'terms') $('terms-view')?.querySelector('h2')?.focus();
}

// A header button shows its view, or goes back to the chat if it is already showing.
export const toggleView = (name) => showView(inView(name) ? 'chat' : name);

export function openDocs(sectionId) {
  showView('docs');
  if (sectionId) $(sectionId)?.scrollIntoView({ block: 'start' });
}

export function closeMenus() {
  for (const id of ['model-menu', 'routines-menu', 'tabs-menu']) {
    const el = $(id);
    if (el?.matches(':popover-open')) el.hidePopover();
  }
  $('slash-menu').hidden = true;
  $('slash-btn')?.setAttribute('aria-expanded', 'false');
  $('input')?.setAttribute('aria-expanded', 'false');
  $('input')?.removeAttribute('aria-activedescendant');
}
