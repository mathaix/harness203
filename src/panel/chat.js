// What appears in the conversation: messages, notes, and one line per step the model takes.
import { tablePanel } from './skill-panel.js';
import { creatorView } from './creator-cards.js';
import { htmlCard } from './cards.js';
import { $, clip, h, icon, markdown } from './dom.js';
import { textOf } from './engine.js';
import { removeNote, saveNote } from './memory.js';
import { state } from './state.js';
import { OFF_LIMITS } from './tab.js';
import { tableCard } from './tables.js';
import { hostOf } from './urls.js';
import { stopTraceProgress } from './trace-chat.js';

export const messages = () => $('messages');

let onVisibleReply;
export function observeVisibleReplies(listener) { onVisibleReply = listener; }

const nearBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 48;

export function scrollDown(force = false) {
  const el = messages();
  if (force || nearBottom(el)) el.scrollTop = el.scrollHeight;
}

export function append(node, force = false) {
  const el = messages();
  const follow = force || nearBottom(el);
  $('empty')?.remove();
  el.append(node);
  const progress = $('thinking');
  if (progress?.classList.contains('trace-live') && progress !== node) el.append(progress);
  if (follow) el.scrollTop = el.scrollHeight;
  return node;
}

export function addUser(text, selections, skill) {
  const chips = selections.map((s) => h('span', { class: 'chip', text: s.label }));
  if (skill) chips.unshift(h('span', { class: 'chip skill-chip' }, icon('skill', 'small'), h('span', { class: 'chip-label', text: skill })));
  append(h('div', { class: 'msg user' }, chips.length ? h('div', { class: 'chips' }, chips) : null, h('div', { class: 'text', text })), true);
}

export function showThinking() {
  if ($('thinking')) return;
  append(h('div', { id: 'thinking', class: 'thinking', role: 'status', 'aria-live': 'polite' }, icon('clock', 'small'), 'Thinking…'), true);
}

export function clearThinking(force = false) {
  const thinking = $('thinking');
  if (!thinking || (!force && thinking.classList.contains('trace-live'))) return;
  stopTraceProgress();
  thinking.remove();
}

export function renderAssistant(message, done = false) {
  const text = textOf(message);
  if (!text.trim()) return;
  clearThinking();
  const el = messages();
  const follow = nearBottom(el);
  if (!state.bubble) state.bubble = append(h('div', { class: 'msg assistant' }), follow);
  markdown(text, state.bubble);
  if (done) {
    if (import.meta.cloudEnabled && !['error', 'aborted'].includes(message.stopReason)) onVisibleReply?.(text);
    const copy = h('button', {
      type: 'button',
      class: 'msg-copy',
      text: 'Copy',
      title: 'Copy this reply',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent = 'Copied';
        } catch {
          copy.textContent = 'Copy failed';
        } finally {
          setTimeout(() => (copy.textContent = 'Copy'), 1500);
        }
      },
    });
    append(h('div', { class: 'msg-actions', 'data-trace-id': state.trace?.id }, copy), follow);
  }
  if (follow) el.scrollTop = el.scrollHeight;
}

export function addNote(text, kind = 'info') {
  clearThinking();
  return append(h('div', { class: `note ${kind}`, role: kind === 'error' ? 'alert' : 'status', text }));
}

// Each step the model takes is one plain line: [icon, while running, when done, when it fails].
// The page script supplies a more exact sentence when it finishes ("Changed the text of the heading …").
const STEPS = {
  read_page: ['read', 'Reading the page', 'Read the page', "Couldn't read the page"],
  read_text: ['read', 'Reading the page', 'Read the page', "Couldn't read the page"],
  search_page: ['search', 'Searching the page', 'Searched the page', "Couldn't search the page"],
  page_map: ['read', 'Looking at how the page is built', 'Looked at how the page is built', "Couldn't map the page"],
  find_lists: ['search', 'Looking for lists', 'Looked for lists', "Couldn't look for lists"],
  find: ['search', 'Looking for it on the page', 'Looked for it on the page', "Couldn't look for that"],
  query: ['search', 'Looking through the page', 'Looked through the page', "Couldn't find that on the page"],
  edit: ['wand', 'Changing the page', 'Changed the page', "Couldn't make that change"],
  insert_html: ['wand', 'Adding to the page', 'Added to the page', "Couldn't add that"],
  insert_css: ['wand', 'Restyling the page', 'Restyled the page', "Couldn't restyle the page"],
  extract: ['table', 'Collecting rows', 'Collected rows', "Couldn't collect the rows"],
  scroll: ['scroll', 'Scrolling', 'Scrolled', "Couldn't scroll"],
  look: ['eye', 'Looking at the page', 'Looked at the page', "Couldn't look at the page"],
  browser_search: ['out', 'Searching in Chrome', 'Searched in Chrome', "Couldn’t complete the search"],
  visual_explainer: ['tab', 'Preparing an explainer', 'Prepared an explainer', "Didn’t open the explainer"],
  canvas_inspect: ['tab', 'Measuring the canvas', 'Measured the canvas', 'Couldn’t inspect the canvas'],
  canvas_patch: ['tab', 'Editing the canvas', 'Edited the canvas', 'Couldn’t edit the canvas'],
  canvas_undo: ['tab', 'Undoing the edit', 'Undid the edit', 'Couldn’t undo the edit'],
  video_scene: ['tab', 'Composing a scene', 'Composed a scene', "Didn't open the scene"],
  browser_layout: ['tab', 'Arranging views', 'Arranged views', "Didn't open the views"],
  open_page: ['out', 'Opening the page', 'Opened the page', "Didn't open the page"],
  go_back: ['back', 'Going back', 'Went back', "Couldn't go back"],
  wait: ['clock', 'Waiting for the page', 'Waited for the page', 'Stopped waiting: it did not show up'],
  click: ['cursor', 'Clicking', 'Clicked', "Didn't click"],
  hover: ['cursor', 'Pointing at it', 'Pointed at it', "Couldn't point at it"],
  press_key: ['type', 'Pressing a key', 'Pressed a key', "Didn't press the key"],
  type: ['type', 'Typing', 'Typed', "Didn't type"],
  ask_user: ['note', 'Waiting for your answer', 'Asked you', 'The question was closed'],
  run_script: ['wand', 'Running its script', 'Ran its script', 'The script did not finish'],
  remember: ['note', 'Preparing a note', 'Suggested a note', "Didn't save the note"],
  list_datasets: ['search', 'Listing saved data', 'Listed saved data', 'Could not list saved data'],
  read_evidence: ['search', 'Reading saved data', 'Read saved data', 'Could not read saved data'],
  find_similar: ['search', 'Finding similar passages', 'Checked for similar passages', 'Could not compare passages'],
  query_data: ['table', 'Checking saved rows', 'Checked saved rows', 'Could not check saved rows'],
  compare_data: ['table', 'Comparing saved rows', 'Compared saved rows', 'Could not compare saved rows'],
  search_evidence: ['search', 'Searching research in this chat', 'Searched saved research', 'Could not search saved research'],
  read_table: ['table', 'Reading the table', 'Read the table', "Couldn't read the table"],
  add_columns: ['table', 'Adding columns to the table', 'Added columns to the table', "Couldn't add the columns"],
  save_skill: ['book', 'Reviewing a skill', 'Reviewed a skill', "Couldn't offer the skill"],
  use_skill: ['book', 'Loading a skill', 'Using a skill', "Didn't use the skill"],
  make_table: ['table', 'Making a table', 'Made a table', "Couldn't make the table"],
  show_html: ['eye', 'Making a card', 'Showed a card', "Couldn't show the card"],
  save_screenshot: ['eye', 'Saving a screenshot', 'Saved a screenshot', "Didn't save the screenshot"],
  save_images: ['out', 'Saving pictures', 'Saved pictures', "Didn't save the pictures"],
  video: ['eye', 'Checking the video', 'Checked the video', "Couldn't use the video"],
  upload_file: ['out', 'Opening file picker', 'Opened file picker', "Couldn't open file picker"],
  click_at: ['cursor', 'Clicking', 'Clicked', "Didn't click"],
  read_console: ['trace', 'Reading page errors', 'Read page errors', "Couldn't read page errors"],
  read_network: ['trace', 'Reading network requests', 'Read network requests', "Couldn't read network requests"],
  read_security: ['trace', 'Reading security details', 'Read security details', "Couldn't read security details"],
};

export function stepFor(name) {
  if (STEPS[name]) return STEPS[name];
  const label = state.toolLabels.get(name) || 'a tool server';
  return ['plug', `Asking ${label}`, `Asked ${label}`, `${label[0].toUpperCase()}${label.slice(1)} didn't answer`];
}

export function addToolCard(ev) {
  clearThinking();
  const [glyph, running] = stepFor(ev.toolName);
  const tabId = /^t(\d+)$/i.exec(String(ev.args?.tab ?? '').trim())?.[1];
  const attached = tabId ? state.attachedTabs.get(Number(tabId)) : null;
  const destination = attached ? ` in ${attached.title || attached.origin} (${hostOf(attached.origin)})` : '';
  const what = h('span', { class: 'what', text: running + destination + (ev.toolName === 'extract' && ev.args?.scroll ? ', scrolling through the list' : '') });
  const status = h('span', { class: 'status' });
  const out = h('pre', { class: 'out', text: 'running…' });
  const card = h(
    'details',
    { class: 'tool running', 'data-tool': ev.toolName, 'data-attached': !!attached },
    h('summary', { tabindex: state.settings.dev ? null : '-1' }, icon(glyph, 'small'), what, status),
    h('pre', { class: 'in', text: JSON.stringify(ev.args ?? {}, null, 2) }),
    out,
  );
  state.cards.set(ev.toolCallId, { card, what, status, out });
  append(card);
}

// Keep the reviewed text and origin together even if the tab navigates.
function suggestSiteNote(card, { origin, text, accountId }) {
  card.card.dataset.note = '';
  card.status.replaceChildren();
  if (!state.settings.memory) {
    card.what.textContent = 'Site note dismissed.';
    return;
  }
  const dismiss = h('button', {
    type: 'button', class: 'ghost dismiss-note', text: 'Dismiss',
    onclick(event) {
      event.preventDefault();
      card.what.textContent = 'Site note dismissed.';
    },
  });
  const save = h('button', {
    type: 'button', class: 'save-note', text: 'Save for this site',
    async onclick(event) {
      event.preventDefault();
      if (!state.settings.memory) return;
      save.disabled = dismiss.disabled = true;
      try {
        const saved = await saveNote({ origin, text, accountId });
        card.what.textContent = saved.created ? `Remembered for ${hostOf(origin)}: “${saved.text}”` : `Already saved for ${hostOf(origin)}.`;
        card.status.replaceChildren(icon('check', 'small'));
        if (saved.created) offerNoteUndo(card, saved.id);
      } catch {
        save.disabled = dismiss.disabled = false;
        addNote('Could not save the site note. Try again.', 'error');
      }
    },
  });
  card.what.replaceChildren(
    h('span', { class: 'note-offer' },
      h('span', { class: 'note-site', text: `Suggested note for ${origin}` }),
      h('bdi', { text }),
      h('span', { class: 'note-actions' }, save, dismiss),
    ),
  );
}

// Only a newly created site note has an Undo action. A duplicate belongs
// to an earlier chat and must survive undoing this step.
function offerNoteUndo(card, id) {
  const undo = h('button', {
    class: 'link undo-note', text: 'Undo', 'aria-label': 'Undo saved site note',
    async onclick(event) {
      event.preventDefault();
      undo.disabled = true;
      try {
        await removeNote(id);
        card.what.textContent = 'Removed from site memory.';
        undo.remove();
      } catch {
        undo.disabled = false;
        addNote('Could not remove the site note. Try again.', 'error');
      }
    },
  });
  card.status.before(undo);
}

// Fold adjacent successes only. A reply, approval, failure or result card breaks the group.
function groupSteps(card) {
  // Keep the destination visible when the assistant reads or acts on another tab, and a
  // suggested site note in reach of its Save, Dismiss and Undo buttons.
  const stays = '[data-attached], [data-note], [open]';
  if (card.matches(stays)) return;
  const before = card.previousElementSibling;
  let group = before;
  if (before?.matches(`.tool.done:not(${stays})`)) {
    group = h('details', { class: 'completed-steps' }, h('summary'));
    before.before(group);
    group.append(before);
  }
  if (!group?.matches('.completed-steps')) return;
  group.append(card);
  group.firstElementChild.textContent = (group.childElementCount - 1) + ' steps completed';
}

export function finishToolCard(ev) {
  const c = state.cards.get(ev.toolCallId);
  if (!c) return;
  state.cards.delete(ev.toolCallId);
  const [, , done, failed] = stepFor(ev.toolName);
  const output = textOf(ev.result) || '(no output)';
  c.card.classList.remove('running');
  c.card.classList.add(ev.isError ? 'failed' : 'done');
  c.status.replaceChildren(icon(ev.isError ? 'x' : 'check', 'small'));
  if (ev.isError) c.what.textContent = failed + (/declined/i.test(output) ? ', because you declined' : output.includes(OFF_LIMITS) ? `. ${OFF_LIMITS}` : '');
  else c.what.textContent = ev.result?.details?.summary || done;
  const suggestion = ev.result?.details?.siteNote;
  if (!ev.isError && ev.toolName === 'remember' && suggestion) suggestSiteNote(c, suggestion);
  c.out.textContent = clip(output, 6000);
  if (!ev.isError) groupSteps(c.card);
  const { table, tableId, creatorCards, preview } = ev.result?.details ?? {};
  if (!ev.isError && creatorCards && state.creatorRun) {
    if (!creatorCards.length) return;
    const view = state.creatorRun.view ??= creatorView(state.creatorRun);
    const follow = nearBottom(messages());
    if (!view.root.isConnected) append(view.root);
    view.update(creatorCards, table && tableCard(table, tableId, preview));
    if (follow) view.root.scrollIntoView({ block: 'start' });
  } else if (!ev.isError && table?.rows?.length) {
    const controls = tableCard(table, tableId, preview);
    const spec = ev.toolName === 'make_table' && state.tablePanel;
    append(spec ? tablePanel(spec, table, controls, state.tables.get(tableId)) : controls);
  }
  if (!ev.isError && ev.result?.details?.html) append(htmlCard(ev.result.details.html, ev.result.details.title));
}

// A long final answer can put the shortlist many screens above the composer.
export function finishCreatorCards(view) {
  if (!view?.root.isConnected) return;
  const follow = nearBottom(messages());
  const count = view.root.querySelectorAll('.creator-pick').length;
  const jump = () => view.root.scrollIntoView({ block: 'start' });
  append(h('button', { type: 'button', class: 'creator-jump', text: count === 1 ? 'View 1 lead' : `View ${count} leads`, onclick: jump }));
  if (follow) jump();
}
