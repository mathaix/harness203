import { h, icon } from './dom.js';
import { prepareRecovery } from './store.js';

const labels = {
  history: 'chat history', traces: 'traces', memory: 'memory notes', feedback: 'feedback',
  routines: 'routines', skills: 'older routines', hookRuns: 'hook results', agentSkills: 'added skills',
  skillHooks: 'skill hooks', styleHooks: 'saved styles',
};

export async function showRecovery(error) {
  const heading = h('h1', { tabindex: '-1' }, icon('logo'), 'Saved data won’t open');
  const retry = h('button', { type: 'button', class: 'terms-cta', onclick: () => location.reload() }, 'Try again');
  const panel = h('section', { id: 'storage-recovery' }, heading,
    h('p', {}, 'Harness203 couldn’t read this browser’s saved data. Try again before making changes.'), retry);
  document.body.replaceChildren(document.querySelector('.icon-sprite'), panel);
  heading.focus();

  const recovery = await prepareRecovery(error).catch(() => null);
  if (!recovery) return;
  const items = new Intl.ListFormat('en').format(recovery.names.map(name => labels[name]));
  const status = h('p', { role: 'alert' });
  const move = h('button', { type: 'button', class: 'link', onclick: async () => {
    retry.disabled = move.disabled = true;
    try {
      if (await recovery.setAside()) return location.reload();
      status.textContent = 'Saved data changed in another tab. Try again to check the latest copy.';
    } catch {
      status.textContent = 'Couldn’t set the data aside. Check free space in this profile and try again.';
    }
    retry.disabled = false;
    retry.focus();
  } }, 'Set aside and reopen');
  panel.append(h('p', {}, h('strong', {}, 'Can’t decrypt ' + items + '.')),
    h('p', {}, 'You can start fresh for these items. The encrypted originals stay in this profile. You’ll need the original key to read them.'),
    move, status);
}
