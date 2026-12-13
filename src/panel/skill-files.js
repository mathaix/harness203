// The Skills view reads local source as text. It never loads a skill into
// the model, starts a helper or follows a path from an imported file.
import { h, icon, plural } from './dom.js';

async function sources(skill, builtin) {
  if (!builtin) {
    const { skillMarkdown } = await import('./skill-file.js');
    return { 'SKILL.md': skillMarkdown(skill) };
  }
  const response = await fetch(chrome.runtime.getURL('skill-source/' + skill.name + '.json'));
  if (!response.ok) throw new Error('Missing package');
  return response.json();
}

export function skillFiles(skill, builtin, previous) {
  const paths = builtin ? Object.keys(skill.files ?? {}) : [];
  const expanded = new Set([...previous?.querySelectorAll('details[open]') ?? []].map((el) => el.dataset.path));
  let contents;
  function file(path) {
    const label = path.split('/').at(-1);
    const source = h('div', { class: 'skill-source' });
    const preview = h('details', { 'data-path': path, open: expanded.has(path) },
      h('summary', { 'data-file': path }, icon('chevron', 'small'), label),
      source);
    preview.addEventListener('toggle', async () => {
      if (!preview.open || source.childElementCount) return;
      const pre = h('pre', { tabindex: 0, 'aria-label': path, text: 'Loading…' });
      source.replaceChildren(pre);
      try {
        contents ??= sources(skill, builtin);
        const files = await contents;
        if (typeof files[path] !== 'string') throw new Error('Missing file');
        pre.textContent = files[path];
      } catch {
        contents = null;
        source.replaceChildren('Could not read this file. Close and reopen it to try again.');
      }
    });
    return preview;
  }

  const folders = [];
  for (const folder of ['scripts', 'references', 'assets']) {
    const children = paths.filter((path) => path.startsWith(folder + '/'));
    if (children.length) folders.push(h('details', {
      class: 'skill-folder', 'data-path': folder, open: !previous || expanded.has(folder),
    }, h('summary', {}, icon('chevron', 'small'), icon('files', 'small'), folder + '/'),
    h('div', { class: 'skill-branch' }, ...children.map(file))));
  }
  return h('details', { class: 'skill-files', open: previous?.open },
    h('summary', {}, icon('chevron', 'small'), icon('files'), skill.name + '/',
      h('span', { text: plural(1 + paths.length, 'file') })),
    h('div', { class: 'skill-branch' }, file('SKILL.md'), ...folders));
}
