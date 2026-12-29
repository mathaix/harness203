// Slash commands: type / (or click the / button) in the message box to pick a command, skill, or routine.
import { skillTitle } from './agentskills.js';
import { missingServers, skillsOn, skillSummary } from './agentskills-ui.js';
import { isWatchingTab } from './cdp.js';
import { composing, $, h, icon } from './dom.js';
import { state } from './state.js';
import { closeMenus } from './views.js';

// "Search and buy" is typed as /search-and-buy.
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The panel's own commands come first; `wireSlash` is handed what each one does.
const BUILT_IN = [
  { name: 'feedback', title: 'Feedback', about: 'Say what went well or badly in this chat', icon: 'chat' },
  { name: 'new', title: 'New chat', about: 'Start this tab’s conversation over', icon: 'plus' },
  { name: 'look', title: 'Look', about: 'Have the model look at the page as it shows now', icon: 'eye' },
  { name: 'select', title: 'Select area', about: 'Point at one part of the page', icon: 'select' },
  { name: 'model', title: 'Model', about: 'Choose another model', icon: 'chevron' },
  { name: 'compact', title: 'Shorten this chat', about: 'Replace the earlier part with short notes, so there is room to go on', icon: 'files' },
  { name: 'snap', title: 'Save a screenshot', about: 'Save what is showing on the page to Downloads', icon: 'files' },
  { name: 'tabs', title: 'Tabs', about: 'Attach other open tabs to read alongside this one', icon: 'tab' },
  { name: 'hook', title: 'Hooks', about: 'Do something when a page opens or a skill finishes', icon: 'hook' },
  { name: 'watch', title: 'Watch this tab for errors and requests', about: 'Record page problems while you reproduce them', icon: 'trace' },
];

// A name shared by two commands is marked as a clash: typing it is then no go-ahead by
// itself, since it does not say which one was meant.
const commands = () => {
  const all = [
    ...BUILT_IN.map((c) => ({ ...c, title: c.name === 'watch' && isWatchingTab(state.tab?.id) ? 'Stop watching this tab' : c.title, builtin: true, group: 'Commands' })),
    ...skillsOn().map((s) => {
      const missing = missingServers(s).join(' and ');
      const about = missing ? 'Needs ' + missing + ' in Tools' : skillSummary(s);
      return { name: s.name, title: skillTitle(s.name), about, missing, icon: 'skill', bundled: s.builtin, group: 'Skills' };
    }),
    ...state.routines.map((r) => ({ name: slug(r.name), title: r.name, about: r.description || 'Routine', icon: 'play', routine: r, group: 'Routines' })),
  ].filter((c) => c.name);
  // A skill that ships with the extension goes after the user's own command of that name, so
  // an update never changes what typing it does. Enter and the menu both take the first match.
  const yields = (c) => !!c.bundled && all.some((o) => o.name === c.name && !o.bundled);
  all.sort((a, b) => yields(a) - yields(b));
  const builtInNames = new Set(BUILT_IN.map((c) => c.name));
  return all.map((c) => {
    const clash = all.filter((o) => o.name === c.name).length > 1;
    // Built-ins win when typed directly, so put the note first so the three-line clamp never hides it.
    const shadowed = clash && !c.builtin && builtInNames.has(c.name);
    if (!shadowed) return { ...c, clash, shadowed };
    const note = `Your ${c.routine ? 'routine' : 'skill'}. Pick it here: typing /${c.name} runs the built-in.`;
    const base = c.routine && !c.routine.description ? '' : c.about.trim();
    const about = base ? `${note} ${base}` : note;
    return { ...c, about, clash, shadowed };
  });
};

// "/name the rest" when the name is a command, a skill or a routine; null for anything else, which
// is then sent to the model as an ordinary message.
export function slashCommand(text) {
  const m = String(text).trim().match(/^\/([a-z0-9-]+)(?:\s+([\s\S]*))?$/i);
  const cmd = m && commands().find((c) => c.name === m[1].toLowerCase());
  return cmd ? { ...cmd, rest: (m[2] ?? '').trim() } : null;
}

let shown = [];
let at = 0;
let forced = false;

const draftText = () => {
  const val = $('input').value;
  return /^\/([a-z0-9-]*)$/i.test(val) ? '' : val.trim();
};

function setOpen(open) {
  $('slash-menu').hidden = !open;
  $('slash-btn')?.setAttribute('aria-expanded', String(open));
  $('input')?.setAttribute('aria-expanded', String(open));
  if (!open) {
    forced = false;
    $('input')?.removeAttribute('aria-activedescendant');
  }
}

function render() {
  // The list shows while typing `/...` (a space ends it), or when opened via the `/` button.
  const val = $('input').value;
  const m = val.match(/^\/([a-z0-9-]*)$/i);
  // Opened by the button, the whole list shows whatever is in the box, and the box is left as it is.
  const typed = m ? m[1].toLowerCase() : forced ? '' : null;
  shown = typed !== null ? commands().filter((c) => c.name.includes(typed) || slug(c.title).includes(typed)) : [];
  at = at < 0 ? -1 : Math.min(at, Math.max(shown.length - 1, 0));
  const menu = $('slash-menu');
  setOpen(shown.length > 0);
  if (!shown.length) return;
  const nodes = [];
  let lastGroup = '';
  shown.forEach((c, i) => {
    if (c.group !== lastGroup) {
      nodes.push(h('div', { class: 'group-name', text: c.group }));
      lastGroup = c.group;
    }
    nodes.push(
      h(
        'button',
        // mousedown prevents blur so the menu stays mounted; click runs after mouseup so popovers (Model) stay open
        {
          type: 'button',
          id: `slash-opt-${i}`,
          role: 'option',
          'aria-selected': String(i === at),
          class: [i === at ? 'on' : '', c.shadowed ? 'shadowed' : '', c.group === 'Skills' ? 'slash-skill' : ''].filter(Boolean).join(' ') || null,
          'data-command': c.name,
          title: c.about,
          onmousedown: (e) => e.preventDefault(),
          onclick: (e) => (e.stopPropagation(), pick(c)),
        },
        icon(c.icon),
        h('b', { text: c.title }),
        h('span', { text: c.clash && !c.builtin && !c.shadowed ? `${c.routine ? 'Routine' : 'Skill'}: ${c.about}` : c.about }),
      ),
    );
  });
  nodes.push(
    h(
      'div',
      { class: 'slash-foot' },
      h('span', {}, h('kbd', { text: '↑↓' }), ' move'),
      h('span', {}, h('kbd', { text: '↵' }), shown[at]?.missing ? ' set up' : ' run'),
      h('span', {}, h('kbd', { text: 'Tab' }), ' fill'),
      h('span', {}, h('kbd', { text: 'Esc' }), ' close'),
    ),
  );
  menu.replaceChildren(...nodes);
  if (at >= 0) {
    $('input')?.setAttribute('aria-activedescendant', `slash-opt-${at}`);
    menu.querySelector('button.on')?.scrollIntoView({ block: 'nearest' });
  } else {
    $('input')?.removeAttribute('aria-activedescendant');
  }
}

let pick = () => {};

// `run` is given the chosen command. Returns the key handler for the message box, which
// says whether it used the key.
export function wireSlash(run, hasSkill) {
  pick = (c) => {
    const draft = draftText();
    setOpen(false);
    run({ ...c, rest: draft, fromDraft: !!draft });
  };
  const btn = $('slash-btn');
  btn?.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in #input
  btn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = $('slash-menu').hidden;
    closeMenus();
    if (!opening) return setOpen(false);
    forced = true;
    // Leave nothing highlighted when a draft is already typed so Enter still sends the draft.
    at = draftText() ? -1 : 0;
    render();
    $('input').focus();
  });
  $('input').addEventListener('input', () => {
    if (hasSkill()) return setOpen(false);
    if ($('input').value) forced = false;
    at = 0;
    render();
  });
  $('input').addEventListener('blur', () => setOpen(false));
  return (e) => {
    if ($('slash-menu').hidden || composing(e)) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (at < 0) at = e.key === 'ArrowDown' ? 0 : shown.length - 1;
      else at = (at + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
      render();
    } else if (e.key === 'Tab') {
      // Tab fills the name in, preserving any typed draft after it.
      const idx = at >= 0 ? at : 0;
      const draft = draftText();
      forced = false;
      $('input').value = draft ? `/${shown[idx].name} ${draft}` : `/${shown[idx].name} `;
      $('input').dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter' && !e.shiftKey) {
      if (at < 0) {
        setOpen(false);
        return false;
      }
      pick(shown[at]);
    } else if (e.key === 'Escape') setOpen(false);
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  };
}
