// Review the isolated journal's CSS before making a site grant. The model
// never receives saved styles or a tool to create or change them.
import { skillTitle } from './agentskills.js';
import { namesOf } from './hook-plan.js';
import { $, h, plural } from './dom.js';
import { changeStyle, isAttachableUrl, validStyle } from './grants.js';
import { read } from './store.js';
import { currentTab, page } from './tab.js';
import { inView, onView, showView } from './views.js';
import { hookScope } from './hook-scope.js';
import { hookRow, placeRows } from './hook-row.js';
import { sayHookSaved } from './hook-form.js';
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
  return hookRow(rule, { title: rule.name, detail: 'Changes how the page looks', status, on: valid && rule.enabled, good: applied,
    toggle: () => valid ? update(rule, { enabled: !rule.enabled }) : renderStyles(),
    edit: valid && (() => editStyle(rule)), remove: () => update(rule, null) });
}

export async function renderStyles() {
  const turn = ++draw;
  const rules = await read('styleHooks', []);
  const list = (Array.isArray(rules) ? rules : []).filter((rule) => rule?.id);
  const rows = await Promise.all(list.map(styleRow));
  if (turn !== draw) return;
  placeRows(list, rows, $('style-list'), $('style-others'));
}

// Only offer to turn off hooks that actually contributed CSS to this draft.
function sourceChoices(rules) {
  const box = $('style-sources');
  box.hidden = !rules.length;
  if (!rules.length) {
    box.replaceChildren();
    box.onchange = null;
    return { selected: () => [] };
  }
  const choices = rules.map(rule => {
    const input = h('input', { type: 'checkbox', 'aria-describedby': 'style-cost' });
    const title = skillTitle(namesOf(rule)[0]);
    const scope = rule.path === '/' ? 'this site' : rule.path + ' and subpages';
    const label = h('label', {}, input, h('span', {}, 'Turn off automatic runs of ', h('strong', { text: title }), ' on ' + scope));
    return { input, label, revision: rule.sha256, path: rule.path };
  });
  const cost = h('p', { id: 'style-cost', class: 'hint', 'aria-live': 'polite' });
  const selected = () => choices.filter(c => c.input.checked).map(c => c.revision);
  function explain() {
    cost.textContent = selected().length === choices.length
      ? 'Chrome will reuse this style without calling your model.'
      : choices.length === 1 ? 'This skill will still run and can use model credits.'
      : 'Unchecked hooks will still run and can use model credits.';
  }
  box.replaceChildren(...choices.map(c => c.label), cost);
  box.onchange = explain;
  // A narrower style must not turn off a site-wide skill by default.
  // Changing the scope leaves the choice open for an explicit override.
  function onScope(path) {
    for (const choice of choices) choice.input.checked = choice.path === path;
    explain();
  }
  return { selected, onScope };
}

function editStyle(rule, draft, afterSave) {
  const dialog = $('style-editor');
  const origin = rule?.origin ?? new URL(draft.expected.url).origin;
  const sources = draft?.rules ?? [];
  $('style-title').textContent = rule ? 'Edit this look' : draft.fromChat ? 'Keep this style' : 'Change how it looks';
  $('style-origin').textContent = origin;
  $('style-example').hidden = !!rule || draft.fromChat;
  $('style-info').textContent = rule && !rule.enabled ? 'This hook is off. Choose Turn on after saving to apply it.' :
    'Chrome applies this style on every visit, even with the panel closed.';
  const defaultName = sources.length === 1 ? skillTitle(namesOf(sources[0])[0]) + ' style' : 'Style for ' + new URL(origin).hostname;
  $('style-name').value = rule?.name ?? defaultName;
  // Scope a combined style to the narrowest contributing section.
  const path = rule?.path ?? sources[0]?.path ?? new URL(draft.expected.url).pathname;
  const { selected: turnOff, onScope } = sourceChoices(sources);
  const selectedPath = hookScope('style', origin, path, !!rule || !!sources.length, onScope);
  $('style-css').rows = draft?.fromChat ? 3 : 5;
  $('style-css').value = rule?.css ?? draft.css;
  $('style-error').textContent = '';
  const save = $('style-save');
  save.textContent = rule ? 'Save changes' : sources.length ? 'Save style' : 'Save and apply';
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
        if (draft.fromChat && (fresh.css !== draft.css || fresh.sources.join() !== draft.sources.join())) {
          throw new Error('The page styles changed. Cancel and open the editor again.');
        }
      }
      const selected = turnOff();
      await changeStyle(rule, fields, selected);
      dialog.close();
      if (draft) await afterSave(selected.length);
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
  $('manage-styles').onclick = () => showView('hooks');
  $('doc-open-hooks').onclick = () => showView('hooks');
  $('new-style').onclick = () => startNew();
  $('style-example').onclick = () => {
    $('style-name').value = 'Larger paragraphs';
    $('style-css').value = 'p {\n  font-size: 20px !important;\n  line-height: 1.6 !important;\n}';
  };
  $('keep-style').onclick = () => startNew({ fromChat: true });

  async function startNew({ fromChat = false } = {}) {
    $('styles-error').textContent = $('hook-saved').textContent = '';
    try {
      const { id: tabId, url } = await currentTab();
      if (!isAttachableUrl(url)) throw new Error('Open a web page to change how it looks.');
      const { expected, css, sources } = await page({ type: 'styles:draft' }, { tabId });
      if (fromChat && !css) return refreshTab();
      const rules = fromChat && sources.length ? (await read('skillHooks', []))
        .filter(r => r?.enabled && sources.includes(r.sha256) && matchesStyle(r, expected.url))
        .sort((a, b) => b.path.length - a.path.length) : [];
      if (!inView(fromChat ? 'chat' : 'hooks')) return;
      editStyle(null, { tabId, expected, fromChat, sources, rules, css: fromChat ? css : '' }, async disabled => {
        // Only Keep replaces temporary sheets. A manual hook is independent.
        const message = fromChat ? { type: 'styles:kept', expected, css, sources } : { type: 'styles:refresh', expected };
        await page(message, { tabId }).catch(() => {});
        await refreshTab();
        if (!fromChat) sayHookSaved('style');
        else {
          const result = rules.length === 1
            ? skillTitle(namesOf(rules[0])[0]) + (disabled ? ' will no longer run automatically.' : ' will still run automatically.')
            : disabled ? 'Turned off ' + plural(disabled, 'automatic hook') + '.' : 'Undo lasts until the next visit.';
          const note = addNote('Style saved. ' + result + ' ');
          note.append(h('button', { type: 'button', class: 'link', text: 'Manage hooks', onclick: () => showView('hooks') }));
        }
      });
    } catch (error) {
      if (fromChat) addNote(error.message, 'error');
      else $('styles-error').textContent = error.message;
    }
  }
}
