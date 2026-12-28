// Routines in the panel: recording one, reviewing and editing it, replaying it, and listing them.
import { getConn, onAgentEvent } from './agent.js';
import { executeAction } from './executor.js';
import { approve, DeclinedError } from './approve.js';
import { addNote, append, scrollDown } from './chat.js';
import { $, clip, h, icon, plural, uid } from './dom.js';
import { downloadKept } from './saved-file.js';
import { draftRoutine } from './engine.js';
import { exportRoutine, importRoutine, parseDraft, parseStep, removeRoutine, saveRoutine, sentences } from './routines.js';
import { state } from './state.js';
import { bindTarget, currentTab, landed, page, StaleTargetError } from './tab.js';
import { hostOf, siteOf } from './urls.js';
import { closeMenus, onView, showView } from './views.js';

export function renderRecBar() {
  $('recbar').hidden = !state.rec;
  if (!state.rec) return;
  const n = state.rec.steps.filter((s) => s.do !== 'arrive').length;
  $('rec-count').textContent = n ? `Recording · ${plural(n, 'step')}` : 'Recording · now do the steps on the page';
}

async function startRecording() {
  closeMenus();
  showView('chat');
  if (state.rec || state.busy) return;
  try {
    const p = await page({ type: 'ping' });
    await page({ type: 'rec:start' });
    state.rec = { steps: [], tabId: (await currentTab()).id, url: p.url, startUrl: p.url, startTitle: p.title };
  } catch (e) {
    return addNote(String(e.message || e), 'error');
  }
  renderRecBar();
}

function stopRecording(keep) {
  const rec = state.rec;
  if (!rec) return;
  state.rec = null;
  renderRecBar();
  chrome.tabs.sendMessage(rec.tabId, { type: 'rec:stop' }, { frameId: 0 }).catch(() => {});
  if (!keep) return;
  if (!rec.steps.some((s) => s.do !== 'arrive')) return void addNote('Nothing was recorded. Press Record a new routine, do the steps on the page, then press Finish.');
  reviewRoutine({ id: uid(), name: '', description: '', steps: sentences(rec.steps), recorded: rec.steps, site: siteOf(rec.startUrl), startUrl: rec.startUrl, startTitle: rec.startTitle, createdAt: Date.now() });
}

// A form for a routine's name, purpose and steps. Used to review a new recording and to edit a saved routine.
function routineEditor(routine, { title, saveLabel, cancelLabel, onSave, onCancel }) {
  const name = h('input', { name: 'name', placeholder: 'A short name, such as “Export the guest list”', maxlength: 60 });
  const about = h('input', { name: 'description', placeholder: 'What it does, and when to use it', maxlength: 300 });
  const steps = h('textarea', { name: 'steps', spellcheck: 'false' });
  const status = h('div', { class: 'test' });
  const fill = (s) => {
    name.value = s.name;
    about.value = s.description;
    steps.value = s.steps.join('\n');
    steps.rows = Math.min(Math.max(s.steps.length + 1, 4), 14);
  };
  fill(routine);
  const form = h(
    'form',
    {
      class: 'reviewcard',
      autocomplete: 'off',
      onsubmit: async (e) => {
        e.preventDefault();
        const lines = steps.value.split('\n').map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
        if (!lines.length) {
          status.className = 'test bad';
          status.textContent = 'A routine needs at least one step.';
          return;
        }
        await onSave({ ...routine, name: name.value.trim() || 'Untitled routine', description: about.value.trim(), steps: lines });
      },
    },
    title ? h('div', { class: 'cardtitle' }, icon('record'), title) : null,
    h('label', {}, 'Name', name),
    h('label', {}, 'What it does', about),
    h('label', {}, 'Steps, one per line', steps),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primary save', text: saveLabel }), h('button', { type: 'button', class: 'ghost discard', text: cancelLabel, onclick: onCancel })),
    status,
  );
  return { form, fill, status, fields: [name, about, steps] };
}

// Show a new recording for review. The model is asked to name it and tidy the
// steps; whatever the user has typed in the meantime is never overwritten.
function reviewRoutine(routine) {
  const ed = routineEditor(routine, {
    title: 'New routine from your recording',
    saveLabel: 'Save routine',
    cancelLabel: 'Discard',
    onSave: async (s) => {
      await saveRoutine(s);
      ed.form.replaceWith(h('div', { class: 'note', text: `Saved the routine “${s.name}”. To run it, press Routines under the message box.` }));
    },
    onCancel: () => ed.form.remove(),
  });
  append(ed.form);
  let conn;
  try {
    conn = getConn();
  } catch {}
  if (!conn) return;
  let touched = false;
  for (const el of ed.fields) el.addEventListener('input', () => (touched = true));
  ed.status.textContent = 'Asking the model to name it and tidy the steps…';
  (async () => {
    try {
      const draft = parseDraft(await draftRoutine(conn, { lines: routine.steps, url: routine.startUrl, title: routine.startTitle }));
      if (touched || !ed.form.isConnected) return void (ed.status.textContent = '');
      ed.fill(draft);
      ed.status.className = 'test ok';
      ed.status.textContent = 'Named and tidied by the model. Read the steps, change what you like, then save.';
      scrollDown();
    } catch (e) {
      ed.status.className = 'test';
      ed.status.textContent = `These are your steps exactly as recorded. The model could not tidy them (${clip(String(e?.message || e), 120)}).`;
    }
  })();
}

// Carry out a routine's steps directly on the page, with no model, for as long as each
// step is written the way the recorder writes it and what it names can be found.
// Returns how far it got, and why it stopped if it did.
export async function replayRoutine(routine, values, signal) {
  const total = routine.steps.length;
  for (let done = 0; done < total; done++) {
    if (signal.aborted) return { done, total, cancelled: true };
    const step = parseStep(routine.steps[done]);
    if (!step) return { done, total, why: 'words' };
    if (step.do === 'arrive') {
      await landed();
      continue;
    }
    const text = step.blank ? values?.[step.blank] : step.text;
    if ((step.do === 'type' || step.do === 'choose') && (text == null || (step.blank && text === ''))) return { done, total, why: 'value' };
    const hint = (routine.recorded ?? []).find((r) => r.what === step.what && r.selector && r.do === step.do)?.selector;
    const tool = step.do === 'click' ? 'click' : step.do === 'enter' ? 'press_key' : 'type';
    let found, bound;
    try {
      bound = await bindTarget(tool, {}, signal);
      found = await page({ type: 'routine:find', kind: step.kind, saying: step.saying, selector: hint, expected: bound.expected }, bound);
    } catch (error) {
      if (signal.aborted) return { done, total, cancelled: true };
      if (error instanceof StaleTargetError) return { done, total, stale: true };
      return { done, total, why: 'page' };
    }
    if (!found.target) return { done, total, why: 'missing', what: step.what };
    const target = found.target;
    const args = tool === 'click' ? { target } : tool === 'press_key' ? { target, key: 'Enter' } : { target, text };
    // Shown and recorded exactly like a step the model takes.
    const id = 'routine-' + uid();
    const end = (isError, out, summary) => onAgentEvent({ type: 'tool_execution_end', toolCallId: id, toolName: tool, isError, result: { content: [{ type: 'text', text: out }], details: { summary } } });
    onAgentEvent({ type: 'tool_execution_start', toolCallId: id, toolName: tool, args });
    try {
      // Recorded steps always use DOM events, even on real-input sites.
      const res = await executeAction({ tool, args, target: bound, signal, approve, domOnly: true });
      end(false, res.result, res.summary || '');
    } catch (e) {
      const message = String(e?.message || e);
      end(true, message, '');
      if (signal.aborted) return { done, total, cancelled: true };
      if (e instanceof DeclinedError) return { done, total, declined: true };
      if (e instanceof StaleTargetError) return { done, total, stale: true };
      return { done, total, why: 'failed' };
    }
  }
  return { done: total, total };
}

const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports('position-area', 'block-start');

// `onRun` is given the routine the user picks.
function populateRoutinesMenu(onRun) {
  const menu = $('routines-menu');
  const here = siteOf(state.tab?.url);
  const routines = state.routines.toSorted((a, b) => (b.site === here) - (a.site === here) || a.name.localeCompare(b.name));
  menu.replaceChildren(
    ...(routines.length
      ? [h('div', { class: 'group-name', text: 'Run a routine' }), ...routines.map((s) => h('button', { type: 'button', role: 'menuitem', 'data-routine': s.id, title: [s.description, ...s.steps.map((t, i) => `${i + 1}. ${t}`)].filter(Boolean).join('\n'), onclick: () => onRun(s) }, icon('play', 'small'), h('span', { text: s.name })))]
      : [h('div', { class: 'menuhint', text: 'A routine is a series of steps you show once on a page, saved so it can be repeated.' })]),
    h('button', { type: 'button', role: 'menuitem', class: 'manage record', onclick: startRecording }, icon('record', 'small'), h('span', { text: 'Record a new routine' })),
    // replaceChildren, unlike h(), prints an empty slot as the word "null", so the button is spread in only when it is there.
    ...(routines.length
      ? [h(
          'button',
          {
            type: 'button',
            role: 'menuitem',
            class: 'edit',
            onclick: () => {
              showView('settings');
              $('routines-list').scrollIntoView({ block: 'center' });
            },
          },
          icon('settings', 'small'),
          h('span', { text: 'Edit or remove routines' }),
        )]
      : []),
  );
  if (!supportsAnchor) menu.style.bottom = window.innerHeight - $('routines').getBoundingClientRect().top + 6 + 'px';
}

export function renderRoutines() {
  const row = (s) => {
    const el = h(
      'div',
      { class: 'row routine' },
      h('div', { class: 'main' }, h('div', { class: 'title', text: s.name }), h('div', { class: 'sub', text: `${s.description || s.steps[0]} · ${plural(s.steps.length, 'step')}${s.site ? ' · ' + hostOf(s.site) : ''}` })),
      h('button', {
        type: 'button',
        class: 'ghost',
        text: 'Edit',
        'aria-label': `Edit ${s.name}`,
        onclick: () => {
          const ed = routineEditor(s, { saveLabel: 'Save', cancelLabel: 'Cancel', onSave: saveRoutine, onCancel: renderRoutines });
          el.replaceWith(ed.form);
        },
      }),
      h('button', { type: 'button', class: 'ghost share', text: 'Share', 'aria-label': `Share ${s.name}`, title: 'Save this routine as a file you can give to someone else', onclick: () => downloadKept(`${s.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'routine'}.harness203-routine.json`, exportRoutine(s), 'application/json', { apart: true }) }),
      h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove ${s.name}`, onclick: () => removeRoutine(s.id) }),
    );
    return el;
  };
  $('routines-list').replaceChildren(...state.routines.map(row));
}

// A routine file from someone else is shown for reading before it is kept.
async function importRoutineFile(file) {
  const out = $('routine-import-status');
  out.className = 'test';
  out.textContent = '';
  let routine;
  try {
    routine = importRoutine(await file.text());
  } catch (e) {
    out.className = 'test bad';
    out.textContent = String(e?.message || e);
    return;
  }
  const ed = routineEditor(routine, {
    title: 'Routine from a file. Read the steps before you keep it.',
    saveLabel: 'Keep this routine',
    cancelLabel: 'Discard',
    onSave: async (s) => {
      await saveRoutine(s);
      ed.form.remove();
      out.className = 'test ok';
      out.textContent = `Added “${s.name}”. To run it, press Routines under the message box.`;
    },
    onCancel: () => ed.form.remove(),
  });
  $('routine-import-review').replaceChildren(ed.form);
  ed.form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
}

export function wireRoutines(onRun) {
  $('routines-menu').addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    $('slash-menu').hidden = true;
    $('slash-btn')?.setAttribute('aria-expanded', 'false');
    populateRoutinesMenu(onRun);
  });
  $('routines-menu').addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    $('routines').setAttribute('aria-expanded', String(open));
    if (open) $('routines-menu').querySelector('button')?.focus();
  });
  $('routines-menu').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const btns = [...$('routines-menu').querySelectorAll('button')];
    if (!btns.length) return;
    const i = btns.indexOf(document.activeElement);
    const next = i < 0 ? (e.key === 'ArrowDown' ? 0 : btns.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length;
    e.preventDefault();
    btns[next].focus();
  });
  $('rec-finish').addEventListener('click', () => stopRecording(true));
  $('rec-cancel').addEventListener('click', () => stopRecording(false));
  // A recording carries on across page loads: note where it went, and start the page's recorder again.
  chrome.tabs.onUpdated.addListener((id, info, tab) => {
    if (!state.rec || id !== state.rec.tabId || info.status !== 'complete') return;
    if (tab.url && tab.url !== state.rec.url) {
      state.rec.url = tab.url;
      state.rec.steps.push({ do: 'arrive', url: tab.url, title: tab.title ?? '' });
      renderRecBar();
    }
    chrome.tabs.sendMessage(id, { type: 'rec:start' }, { frameId: 0 }).catch(() => {});
  });

  $('routine-import').addEventListener('click', () => $('routine-file').click());
  $('routine-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) importRoutineFile(file);
  });
}

onView('settings', renderRoutines);
