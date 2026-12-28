import { buildSkill } from '../agentskills.js';
import { h } from '../dom.js';
import { skillPrint } from '../grants.js';
import { describeRule } from '../hook-plan.js';
import { importRoutine } from '../routines.js';
import { state } from '../state.js';
import { store } from '../store.js';
import { tameTabText } from '../tame.js';
import { cloudText } from './conversations.js';
import { cloudStatus, resolveCloud } from './sync.js';

function invalid() { throw new Error('Use a text-only definition without secrets, private links, saved inputs or chat markers.'); }

export function definition(category, source, secrets = []) {
  const { name, description = '' } = source;
  const text = (value, limit, multiline = false) => {
    if (typeof value !== 'string' || !value.trim() || value.length > limit || value !== value.trim() ||
        (!multiline && /[\x00-\x1f]/.test(value)) || tameTabText(cloudText(value, secrets)) !== value) invalid();
    return value;
  };
  if (category === 'skill') {
    if (source.builtin || source.files || source.scripts || source.panel || source.header?.metadata?.['harness203-panel']) invalid();
    const aliases = [...(source.servers ?? []), ...(source.optional ?? []).map(alias => alias + '?')];
    if (aliases.length > 8 || aliases.some(alias => !/^[\w .-]{1,60}\??$/.test(text(alias, 61)))) invalid();
    const content = { description: text(description, 1024), body: text(source.body, 20000, true), aliases };
    const local = buildSkill({ name: text(name, 64), description, body: content.body, servers: aliases });
    if (local.description !== description || local.body !== content.body || local.servers.length + local.optional.length !== aliases.length) invalid();
    return { category, name, content };
  }
  // A hook is shared as what it does, in words. Its address to send to, its styles, script and grants stay here.
  if (category === 'hook') {
    return { category, name: text(name, 60), content: { description: text(description, 300),
      instructions: source.instructions ? text(source.instructions, 4000, true) : '' } };
  }
  if (category !== 'routine' || !Array.isArray(source.steps) || !source.steps.length || source.steps.length > 60) invalid();
  const steps = source.steps.map(step => {
    if (/^(type|choose)\s+(?!<)/i.test(text(step, 400))) throw new Error('Replace recorded values with <blanks> before sharing.');
    return step;
  });
  return { category, name: text(name, 60), content: { description: description === '' ? '' : text(description, 300), steps } };
}

function validated({ category, name, content }, secrets) {
  const skill = category === 'skill';
  const fields = skill ? ['description', 'body', 'aliases'] : category === 'hook' ? ['description', 'instructions'] : ['description', 'steps'];
  if (!content || Object.keys(content).length !== fields.length || fields.some(field => !Object.hasOwn(content, field))) invalid();
  const { aliases = [] } = content;
  if (!Array.isArray(aliases) || aliases.some(alias => typeof alias !== 'string')) invalid();
  const clean = definition(category, { name, ...content, servers: aliases.filter(a => !a.endsWith('?')),
    optional: aliases.filter(a => a.endsWith('?')).map(a => a.slice(0, -1)) }, secrets);
  if (skill && JSON.stringify(clean.content.aliases) !== JSON.stringify(aliases)) invalid();
  return clean;
}

export function definitionPlan(item, previous, secrets) {
  const data = validated(item, secrets);
  const id = previous?.id ?? crypto.randomUUID();
  const draft = { kind: 'definition', id, ...data };
  return { draft, operations: [{ ...draft, kind: previous ? 'definition.update' : 'definition.create',
    ...(previous && { expectedRevision: previous.revision }) }] };
}

const describe = ({ category, name, content }) => [
  `${category} · ${name}`, content.description,
  category === 'skill' ? `Tool servers: ${content.aliases.join(', ') || 'none'}` : category === 'hook' ? 'Hook · runs in the browser it was made in' : 'Browser steps · manual run only',
  content.body ?? content.steps?.join('\n') ?? content.instructions,
].filter(Boolean).join('\n');
const note = text => h('p', { text });
// What a hook is called and does, as its row in Hooks says it.
export function hookSource(rule) {
  const { title, detail } = describeRule(rule);
  return { name: title.slice(0, 60).trim(), description: (new URL(rule.origin).host + ' · ' + detail).slice(0, 300), instructions: (rule.instructions ?? '').trim() };
}
const localItems = async () => [...state.agentSkills.map(source => ({ category: 'skill', source })),
  ...state.routines.map(source => ({ category: 'routine', source })),
  ...((await store.get(['skillHooks'])).skillHooks ?? []).filter(rule => rule.version !== 1 && rule.action !== 'style')
    .map(rule => ({ category: 'hook', source: hookSource(rule) }))];

export function sharedDefinitions({ button, label, confirm, secrets, queue, active, refresh, sync, attempt }) {
  async function choose(current, previous) {
    const options = (await localItems()).filter(({ category, source }) => !previous ||
      (category === previous.category && source.name === previous.name));
    if (!options.length) throw new Error(previous ? 'Edit a local definition with the same name first.' : 'Create a local skill, routine or hook first.');
    const select = h('select', {}, h('option', { value: '', text: 'Choose one' }),
      options.map(({ category, source }, i) => h('option', { value: String(i), text: `${category} · ${source.name}` })));
    const preview = note('');
    let selection;
    select.onchange = () => {
      selection = null;
      preview.textContent = '';
      const option = options[select.value];
      if (!option) return;
      try {
        selection = definition(option.category, option.source, secrets());
        preview.textContent = describe(selection);
      } catch (error) { preview.textContent = error.message; }
    };
    confirm('Share skill, routine or hook', [note('Review the full text. No files, grants, schedules, send addresses or saved inputs transfer. The test service can read this copy.'),
      ...(previous ? [note(`Saved revision ${previous.revision}\n${describe(previous)}`)] : []), label('Definition', select), preview],
    previous ? 'Publish update' : 'Share selected definition', async () => {
      if (!selection) throw new Error('Select a valid definition.');
      const plan = definitionPlan(selection, previous, secrets());
      await queue(current, plan.draft.id, plan.operations, plan.draft);
    });
  }

  async function review(current, item) {
    const { category, name, content } = validated(item, secrets());
    // A hook carries no site grant, so it is read here and made again by hand in Hooks.
    if (category === 'hook') return confirm('Shared hook', [note(`Shared revision ${item.revision}\n${describe(item)}`),
      note('To use it in this browser, make it again in Hooks.')], 'Close', () => {});
    const skill = category === 'skill';
    const originals = skill ? [...state.builtinSkills, ...state.agentSkills] : state.routines;
    const existing = originals.find(s => s.name === name);
    const suffix = skill ? `-copy-${crypto.randomUUID().slice(0, 8)}` : ` (copy ${item.revision})`;
    const localName = existing ? name.slice(0, (skill ? 64 : 60) - suffix.length).replace(/-+$/, '') + suffix : name;
    const local = skill ? { ...buildSkill({ name: localName, description: content.description, body: content.body, servers: content.aliases }),
      id: crypto.randomUUID(), separateServerApproval: true } :
      importRoutine(JSON.stringify({ harness203: 'routine', routine: { name: localName, ...content } }));
    const fingerprint = skill ? await skillPrint(local) : Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(JSON.stringify([local.name, local.description, local.steps])))), n => n.toString(16).padStart(2, '0')).join('');
    if (!active(current)) return;
    const connections = () => (content.aliases ?? []).map(alias => {
      const name = alias.replace(/\?$/, '');
      const cfg = state.servers.find(s => s.name.toLowerCase() === name.toLowerCase());
      return `${alias}: ${cfg && state.toolServers.get(cfg.id)?.status === 'ready' ? 'connected locally' : 'not connected'}`;
    }).join('\n');
    const status = connections();
    const fields = [note(`Shared revision ${item.revision}\n${describe(item)}`)];
    if (existing) {
      let prior;
      try { prior = describe(definition(category, existing, secrets())); }
      catch { prior = 'Local version contains private fields or packaged files.'; }
      fields.unshift(note(`On this device\n${prior}`));
    }
    if (status) fields.push(note(status));
    fields.push(note(`Local copy: ${localName}\n${skill ? 'Off until you enable it in Skills.' : 'Run manually from Routines.'}`),
      h('p', { class: 'hint', text: `Local fingerprint: ${fingerprint.slice(0, 16)}` }));
    confirm('Review shared definition', fields, 'Save local copy', () => navigator.locks.request('harness203:definition-import', async () => {
      const cache = await current.store.read();
      const { agentSkills = [], agentSkillsOff = [], routines = [] } = await store.get(['agentSkills', 'agentSkillsOff', 'routines']);
      if (!active(current) || cache.records[item.id]?.revision !== item.revision || cache.definitions?.[item.id] || connections() !== status) {
        throw new Error('This item or its connections changed. Review it again.');
      }
      validated(item, secrets());
      if (skill) {
        if ([...agentSkills, ...state.builtinSkills].some(s => s.name === localName)) throw new Error('That name is now in use. Review again.');
        await store.set({ agentSkills: [...agentSkills, { ...local, version: 1, addedAt: Date.now() }],
          agentSkillsOff: [...new Set([...agentSkillsOff, localName])] });
      } else await store.set({ routines: [...routines, local] });
    }));
  }

  function conflict(current, item, remote, pending) {
    const resolve = async choice => {
      if (!active(current)) return;
      const copy = choice === 'copy' ? definitionPlan(item, null, secrets()) : null;
      await resolveCloud(current.store, item.id, pending, remote?.revision, choice, copy);
      if (active(current)) { sync(); await refresh(); }
    };
    const deleting = pending[0].body.kind === 'definition.delete';
    const choices = [['Save as copy', () => resolve('copy')]];
    if (remote) choices.push([deleting ? 'Delete latest version' : 'Use my version', () => resolve('local')]);
    confirm('Review shared changes', [note(`Pending\n${deleting ? 'Delete' : describe(item)}`),
      note(`Saved\n${remote ? describe(remote) : 'Deleted'}`)], 'Discard pending change', () => resolve('discard'), choices);
  }

  function entries(current, cache, q, expanded) {
    const items = new Map(Object.values(cache.records).filter(r => r.kind === 'definition').map(r => [r.id, r]));
    for (const draft of Object.values(cache.definitions ?? {})) items.set(draft.id, draft);
    const rows = [];
    for (const [id, item] of items) {
      if (q && !describe(item).toLowerCase().includes(q)) continue;
      const pending = cache.pending.filter(op => op.chatId === id);
      const remove = () => confirm('Delete shared definition?', [note(`${item.name}\nIndependent local copies will stay.`)],
        'Delete shared copy', () => queue(current, id, [{ kind: 'definition.delete', id, expectedRevision: item.revision }], item));
      rows.push(h('div', { class: 'entry cloud-chat cloud-definition', 'data-id': id },
        h('strong', { text: item.name }), h('div', { class: 'hint', text: `${item.category} · ${cloudStatus(cache, id)}${item.revision ? ` · v${item.revision}` : ''}` }),
        pending.some(op => op.problem) && button('Review changes', () => conflict(current, item, cache.records[id], pending)),
        !pending.length && h('details', { open: expanded.has(id) }, h('summary', { text: 'More' }),
          button('Review', () => attempt(() => review(current, item))), button('Update from local', () => attempt(() => choose(current, item))),
          button('Stop sharing', remove))));
    }
    return rows.length ? [h('h3', { class: 'library-heading', text: 'Shared skills, routines and hooks' }), ...rows] : [];
  }
  return { choose, entries };
}
