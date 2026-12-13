// Review the isolated journal's CSS before making a site grant. The model
// never receives saved styles or a tool to create or change them.
import { $, h, plural } from './dom.js';
import { changeStyle, validStyle } from './grants.js';
import { read } from './store.js';
import { currentTab, page } from './tab.js';
import { inView, onView, showView } from './views.js';
import { matchesStyle, stylePath } from '../style-hooks.js';

let active = [];
let draw = 0;

export function showStyleActions({ canKeep, applied = [] } = {}) {
  $('keep-style').hidden = !canKeep;
  $('manage-styles').hidden = !applied.length;
  $('manage-styles').textContent = plural(applied.length, 'saved style');
  if (active.join() === applied.join()) return;
  active = applied;
  if (inView('settings')) renderStyles();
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
  const status = !valid ? 'Changed outside the editor. Remove and save again.' :
    !rule.enabled ? 'Off' : active.includes(rule.sha256) ? 'Applied to this page' : 'On';
  return h('div', { class: 'saved-style' },
    h('strong', { text: rule.name }),
    h('span', { text: rule.origin + rule.path }),
    h('div', { class: 'actions' },
      h('span', { text: status }),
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
  if (!rows.length) rows.push(h('p', { class: 'hint', text: 'After a restyle, choose “Keep on this site” in Chat to use it on future visits.' }));
  $('style-list').replaceChildren(...rows);
}

function editStyle(rule, draft, afterSave) {
  const dialog = $('style-editor');
  const origin = rule?.origin ?? new URL(draft.expected.url).origin;
  $('style-title').textContent = rule ? 'Edit saved style' : 'Keep on this site';
  $('style-origin').textContent = origin;
  $('style-info').textContent = rule ? 'Changes apply to matching tabs when the style is on.' :
    'Only the CSS will repeat. It runs locally on each visit, even with the panel closed.';
  $('style-name').value = rule?.name ?? 'Style for ' + new URL(origin).hostname;
  $('style-path').value = rule?.path ?? '/';
  $('style-css').value = rule?.css ?? draft.css;
  $('style-error').textContent = '';
  const save = $('style-save');
  save.textContent = rule ? 'Save changes' : 'Save and apply';
  $('style-form').onsubmit = async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      const path = stylePath(origin, $('style-path').value.trim());
      const fields = { origin, path, name: $('style-name').value, css: $('style-css').value };
      if (draft) {
        if (!matchesStyle(fields, draft.expected.url)) throw new Error('Choose a path that includes this page.');
        const fresh = await page({ type: 'styles:draft', expected: draft.expected }, draft);
        if (fresh.css !== draft.css) throw new Error('The page styles changed. Cancel and open the editor again.');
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
  onView('settings', renderStyles);
  $('style-editor').onclose = () => {
    if ($('style-editor').open) return;
    $('style-form').onsubmit = null;
    $('style-form').reset();
  };
  $('style-cancel').onclick = () => $('style-editor').close();
  $('manage-styles').onclick = () => {
    showView('settings');
    $('styles-title').focus();
    $('styles-title').scrollIntoView({ block: 'start' });
  };
  $('keep-style').onclick = async () => {
    try {
      const { id: tabId } = await currentTab();
      const { expected, css } = await page({ type: 'styles:draft' }, { tabId });
      if (!css) return refreshTab();
      editStyle(null, { tabId, expected, css }, async () => {
        // A reload after saving has already discarded the temporary sheets.
        await page({ type: 'styles:kept', expected, css }, { tabId }).catch(() => {});
        await refreshTab();
        addNote('Style saved. Undo lasts until the next visit. Manage saved styles in Settings.');
      });
    } catch (error) {
      addNote(error.message, 'error');
    }
  };
}
