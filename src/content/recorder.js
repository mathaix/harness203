// Recording a routine: the user's own clicks, typing and choices, sent to the panel as steps.
import { cssPath, deepClosest, frameDocOf, human, isInput, isOwn, isSelect, isTextArea, norm, queryAllDeep, send } from './dom.js';
import { ui } from './ui.js';
import { clip, h } from '../lib.js';

// While the user records a routine, their own clicks, typing and choices are
// sent to the panel as steps. Nothing is recorded at any other time, and
// what is typed into a password or payment field is never recorded.

export let recording = null;

const isTextBox = (el) => isTextArea(el) || (isInput(el) && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type));

function isPrivate(el) {
  if (el.type === 'password') return true;
  const hint = `${el.getAttribute('autocomplete') ?? ''} ${el.name ?? ''} ${el.id ?? ''}`;
  return /cc-|card|cvv|cvc|password|passwd|one-time|otp|ssn|secret|token/i.test(hint);
}

// Use composedPath()[0] so events originating inside open shadow roots report the real element.
function eventTarget(e) {
  const raw = e.composedPath?.()[0] ?? e.target;
  return raw && raw.nodeType === 1 ? raw : null;
}

export function startRecording() {
  if (recording) return;
  const typed = new WeakMap(); // field -> the value already reported
  const emit = (step) => send({ type: 'rec:step', step });
  const where = (el) => ({ what: human(el), selector: cssPath(el) });

  const flush = (el) => {
    if (typed.get(el) === el.value) return;
    typed.set(el, el.value);
    emit(isPrivate(el) ? { do: 'type', ...where(el), secret: true } : { do: 'type', ...where(el), text: clip(el.value, 500) });
  };
  const onClick = (e) => {
    const raw = eventTarget(e);
    if (!raw || isOwn(raw)) return;
    const el = deepClosest(raw, 'a, button, [role="button"], [role="link"], [role="tab"], [role="menuitem"], input, select, textarea, label, summary') || raw;
    if (isTextBox(el) || isSelect(el)) return; // typing and choosing are reported on their own
    emit({ do: 'click', ...where(el) });
  };
  const onChange = (e) => {
    const el = eventTarget(e);
    if (!el || isOwn(el)) return;
    if (isSelect(el)) emit({ do: 'choose', ...where(el), text: clip(norm(el.selectedOptions[0]?.textContent ?? el.value), 120) });
    else if (isTextBox(el)) flush(el);
  };
  const onKey = (e) => {
    const el = eventTarget(e);
    if (e.key !== 'Enter' || !isInput(el) || !isTextBox(el) || isOwn(el)) return;
    flush(el); // the text first, then the key
    emit({ do: 'enter', ...where(el) });
  };

  // Listen on the main window and any currently accessible same-origin iframe documents.
  const targets = [window];
  for (const frame of queryAllDeep(document, 'iframe')) {
    const fd = frameDocOf(frame);
    if (fd) targets.push(fd);
  }
  for (const t of targets) {
    t.addEventListener('click', onClick, true);
    t.addEventListener('change', onChange, true);
    t.addEventListener('keydown', onKey, true);
  }

  const badge = h('div', { class: 'rec', role: 'status', 'aria-live': 'polite' }, h('i'), h('b', { text: 'Recording your steps' }), h('span', { text: 'Press Finish in the Harness203 panel when done' }));
  ui().append(badge);
  recording = {
    stop() {
      for (const t of targets) {
        try {
          t.removeEventListener('click', onClick, true);
          t.removeEventListener('change', onChange, true);
          t.removeEventListener('keydown', onKey, true);
        } catch {}
      }
      badge.remove();
    },
  };
}

export const isRecording = () => !!recording;

export function stopRecording() {
  recording?.stop();
  recording = null;
}
