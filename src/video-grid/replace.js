import { h, icon } from '../panel/dom.js';
import { videoSource } from '../../tools/browser-layout/videos.js';

// One editor per grid keeps concurrent submissions from overwriting the
// other tiles' YouTube rules. Only a submitted URL leaves the editor.
export function replacementEditor(sources, replace, repeated, incompatibility) {
  const input = h('input', { type: 'url', required: true, autocomplete: 'off', spellcheck: 'false',
    placeholder: 'Paste video link', 'aria-label': 'New video link' });
  const submit = h('button', { type: 'submit', text: 'Replace' });
  const cancel = h('button', { type: 'button', title: 'Cancel', 'aria-label': 'Cancel replacement', text: '×' });
  const form = h('form', { class: 'editor' }, input, submit, cancel);
  let current;
  function close() {
    if (!current || submit.disabled) return;
    form.remove();
    current.footer.hidden = false;
    current.button.focus({ preventScroll: true });
    current = null;
    input.value = '';
    input.setCustomValidity('');
  }
  cancel.onclick = close;
  form.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };
  input.oninput = () => input.setCustomValidity('');
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const source = videoSource(input.value.trim());
    const error = !source ? 'Use a direct YouTube, TikTok, Instagram or X post link.'
      : sources.some(s => s.provider === source.provider && s.id === source.id && s.url !== repeated)
        ? 'That video is already in the grid.' : incompatibility(source);
    if (error) {
      input.setCustomValidity(error);
      input.reportValidity();
      return;
    }
    input.readOnly = submit.disabled = cancel.disabled = true;
    try {
      await replace(current.index, source);
    } catch {
      input.setCustomValidity('Could not update this grid. Try again.');
    } finally {
      input.readOnly = submit.disabled = cancel.disabled = false;
    }
    if (input.reportValidity()) close();
  };

  return (footer, index, name) => {
    const button = h('button', { class: 'replace', title: 'Replace video', 'aria-label': 'Replace ' + name,
      onclick: () => {
        if (submit.disabled) return;
        close();
        current = { footer, index, button };
        footer.hidden = true;
        footer.after(form);
        input.focus();
      } }, icon('replace'));
    return button;
  };
}
