// The two editors use the same exact site and optional section boundary.
import { $ } from './dom.js';
import { stylePath } from '../style-hooks.js';

export function hookScope(prefix, origin, path, section) {
  const range = $(prefix + '-range');
  const input = $(prefix + '-path');
  const hint = $(prefix + '-scope');
  range.value = section && path !== '/' ? 'section' : 'site';
  input.value = path === '/' ? '' : path;
  function selectedPath() {
    if (range.value === 'site') return '/';
    const value = stylePath(origin, input.value.trim());
    if (value === '/') throw new Error('Enter a section such as /news or choose Whole site.');
    return value;
  }
  function showScope() {
    hint.hidden = input.parentElement.hidden = input.disabled = range.value === 'site';
    if (input.disabled) return;
    try {
      hint.textContent = 'Applies to ' + selectedPath() + ' and its subpages.';
    } catch (error) {
      hint.textContent = error.message;
    }
  }
  range.onchange = input.oninput = showScope;
  showScope();
  return selectedPath;
}
