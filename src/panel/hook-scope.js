// The two editors use the same exact site and optional section boundary.
import { $ } from './dom.js';
import { stylePath } from '../style-hooks.js';

export function hookScope(prefix, origin, path, section, onScope) {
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
    let scope;
    try {
      scope = selectedPath();
      hint.textContent = 'Applies to ' + scope + ' and its subpages.';
    } catch (error) {
      hint.textContent = error.message;
    }
    onScope?.(scope);
  }
  range.onchange = input.oninput = showScope;
  showScope();
  return selectedPath;
}
