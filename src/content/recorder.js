// Recording a routine: the user's own clicks, typing and choices, sent to the panel as steps.
import { cssPath, human, isOwn, norm, send } from './dom.js';
import { ui } from './ui.js';
import { clip, h } from '../lib.js';

// While the user records a routine, their own clicks, typing and choices are
// sent to the panel as steps. Nothing is recorded at any other time, and
// what is typed into a password or payment field is never recorded.

export let recording = null;

const isTextBox = (el) => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type));

function isPrivate(el) {
  if (el.type === 'password') return true;
  const hint = `${el.getAttribute('autocomplete') ?? ''} ${el.name ?? ''} ${el.id ?? ''}`;
  return /cc-|card|cvv|cvc|password|passwd|one-time|otp|ssn|secret|token/i.test(hint);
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
    if (!(e.target instanceof Element) || isOwn(e.target)) return;
    const el = e.target.closest('a, button, [role="button"], [role="link"], [role="tab"], [role="menuitem"], input, select, textarea, label, summary') || e.target;
    if (isTextBox(el) || el instanceof HTMLSelectElement) return; // typing and choosing are reported on their own
    emit({ do: 'click', ...where(el) });
  };
  const onChange = (e) => {
    const el = e.target;
    if (!(el instanceof Element) || isOwn(el)) return;
    if (el instanceof HTMLSelectElement) emit({ do: 'choose', ...where(el), text: clip(norm(el.selectedOptions[0]?.textContent ?? el.value), 120) });
    else if (isTextBox(el)) flush(el);
  };
  const onKey = (e) => {
    const el = e.target;
    if (e.key !== 'Enter' || !(el instanceof HTMLInputElement) || !isTextBox(el) || isOwn(el)) return;
    flush(el); // the text first, then the key
    emit({ do: 'enter', ...where(el) });
  };
  addEventListener('click', onClick, true);
  addEventListener('change', onChange, true);
  addEventListener('keydown', onKey, true);

  const badge = h('div', { class: 'rec', role: 'status', 'aria-live': 'polite' }, h('i'), h('b', { text: 'Recording your steps' }), h('span', { text: 'Press Finish in the Harness203 panel when done' }));
  ui().append(badge);
  recording = {
    stop() {
      removeEventListener('click', onClick, true);
      removeEventListener('change', onChange, true);
      removeEventListener('keydown', onKey, true);
      badge.remove();
    },
  };
}

export const isRecording = () => !!recording;

export function stopRecording() {
  recording?.stop();
  recording = null;
}
