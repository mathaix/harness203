// Review the isolated journal's CSS before making a site grant. The model
// never receives saved styles or a tool to create or change them.
import { $, h, plural } from './dom.js';
import { changeStyle, isAttachableUrl, validStyle } from './grants.js';
import { read } from './store.js';
import { currentTab, page } from './tab.js';
import { inView, onView, showView } from './views.js';
import { hookScope } from './hook-scope.js';
import { matchesStyle } from '../style-hooks.js';

let active = [];
let draw = 0;

export function showStyleActions({ canKeep, applied = [] } = {}) {
  $('keep-style').hidden = !canKeep;
  $('manage-styles').hidden = !applied.length;
  $('manage-styles').textContent = plural(applied.length, 'active hook');
  if (active.join() === applied.join()) return;
  active = applied;
  if (inView('hooks')) renderStyles();
}

async function update(rule, fields) {
  $('styles-error').textContent = '';
  try {
    await changeStyle(rule, fields);
  } catch (error) {
    $('styles-error').textContent = error.message;
    renderStyles();
  }
}

async function styleRow(rule) {
  const valid = await validStyle(rule);
  const applied = valid && rule.enabled && active.includes(rule.sha256);
  const status = !valid ? 'Changed outside the editor. Remove and save again.' :
    !rule.enabled ? 'Off' : applied ? 'Applied to this page' : 'On';
  return h('div', { class: 'saved-style' },
    h('strong', { text: rule.name }),
    h('span', { text: rule.origin + rule.path }),
    h('div', { class: 'actions' },
      h('span', { class: applied ? 'applied' : '', text: status }),
      valid && h('button', { type: 'button', class: 'ghost', text: rule.enabled ? 'Turn off' : 'Turn on',
        onclick: () => update(rule, { enabled: !rule.enabled }) }),
      valid && h('button', { type: 'button', class: 'ghost', text: 'Edit', onclick: () => editStyle(rule) }),
      h('button', { type: 'button', class: 'ghost danger', text: 'Delete', onclick: () => update(rule, null) })));
}

export async function renderStyles() {
  const turn = ++draw;
  const rules = await read('styleHooks', []);
  const rows = await Promise.all((Array.isArray(rules) ? rules : []).filter((rule) => rule?.id).map(styleRow));
  if (turn !== draw) return;
  $('style-list').replaceChildren(...rows);
}

function editStyle(rule, draft, afterSave) {
  const dialog = $('style-editor');
  const origin = rule?.origin ?? new URL(draft.expected.url).origin;
  $('style-title').textContent = rule ? 'Edit style hook' : 'New style hook';
  $('style-origin').textContent = origin;
  $('style-info').textContent = rule && !rule.enabled ? 'This hook is off. Choose Turn on after saving to apply it.' :
    'This style applies immediately and again when you load a matching page or navigate to it.';
  $('style-name').value = rule?.name ?? draft.name ?? 'Style for ' + new URL(origin).hostname;
  const path = rule?.path ?? new URL(draft.expected.url).pathname;
  const selectedPath = hookScope('style', origin, path, !!rule);
  $('style-css').value = rule?.css ?? draft.css;
  $('style-error').textContent = '';
  const save = $('style-save');
  save.textContent = rule ? 'Save changes' : 'Save and apply';
  $('style-form').onsubmit = async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      const path = selectedPath();
      const fields = { origin, path, name: $('style-name').value, css: $('style-css').value };
      if (draft) {
        if (!matchesStyle(fields, draft.expected.url)) throw new Error('Choose a path that includes this page.');
        const fresh = await page({ type: 'styles:draft', expected: draft.expected }, draft);
        if (draft.fromChat && fresh.css !== draft.css) throw new Error('The page styles changed. Cancel and open the editor again.');
      }
      await changeStyle(rule, fields);
      dialog.close();
      if (draft) await afterSave();
    } catch (error) {
      $('style-error').textContent = error.message;
    } finally {
      save.disabled = false;
    }
  };
  dialog.showModal();
  $('style-name').select();
}

export function wireStyles(refreshTab, addNote) {
  onView('hooks', renderStyles);
  $('style-editor').onclose = () => {
    if ($('style-editor').open) return;
    $('style-form').onsubmit = null;
    $('style-form').reset();
  };
  $('style-cancel').onclick = () => $('style-editor').close();
  $('manage-styles').onclick = $('doc-open-hooks').onclick = () => showView('hooks');
  $('new-style').onclick = () => startNew();
  $('style-example').onclick = () => startNew({
    name: 'Larger paragraphs',
    css: 'p {\n  font-size: 20px !important;\n  line-height: 1.6 !important;\n}',
  });
  $('keep-style').onclick = () => startNew({ fromChat: true });

  async function startNew({ fromChat = false, name, css: initial = '' } = {}) {
    $('styles-error').textContent = '';
    try {
      const { id: tabId, url } = await currentTab();
      if (!isAttachableUrl(url)) throw new Error('Open a regular web page to create a style hook.');
      const { expected, css } = await page({ type: 'styles:draft' }, { tabId });
      if (fromChat && !css) return refreshTab();
      if (!inView(fromChat ? 'chat' : 'hooks')) return;
      editStyle(null, { tabId, expected, fromChat, name, css: fromChat ? css : initial }, async () => {
        // Only Keep replaces temporary sheets. A manual hook is independent.
        const message = fromChat ? { type: 'styles:kept', expected, css } : { type: 'styles:refresh', expected };
        await page(message, { tabId }).catch(() => {});
        await refreshTab();
        if (fromChat) addNote('Style hook saved. Manage it in Hooks. Undo lasts until the next visit.');
      });
    } catch (error) {
      if (fromChat) addNote(error.message, 'error');
      else $('styles-error').textContent = error.message;
    }
  }
}
