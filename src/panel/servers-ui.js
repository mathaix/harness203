// The Tools view: the saved tool servers, and the form that adds one, by hand or from the
// setup block a tool's instructions give you. Nothing here decides a permission: every
// server starts as "ask first", and grants.js keeps its rules.
import { TAVILY, tavilyServer } from './tavily.js';
import { refreshAgent } from './agent.js';
import { renderAgentSkills } from './agentskills-ui.js';
import { checkServerUrl } from './destinations.js';
import { $, clip, h, icon, plural, uid } from './dom.js';
import { checkTools } from './grants.js';
import { cleanHeaders, explain, fillNotes, headerLines, markFor, parseHeaderLines, parseSetup, redact } from './mcp-setup.js';
import { ToolServer } from './mcp.js';
import { state } from './state.js';
import { store } from './store.js';
import { inView, onView } from './views.js';

const saveServers = (servers) => store.set({ servers });
let openServerForm = null;
let openSuggested = null;

// Tool servers offered by name in the Tools view, each with what it is for and where its key comes from.
// The name is the one a built-in skill asks for, so setting one up makes that skill usable.
// Choosing one only fills in the form: the user still pastes their own key and presses Connect.
const SUGGESTED = [
  {
    name: 'tavily',
    title: 'Web search with Tavily',
    url: TAVILY,
    what: 'Use “Find creators” to find people who reach your customers. Tavily receives searches and public links and may charge credits.',
    keyHelp: 'Paste your Tavily key into Access token. Get one free at app.tavily.com.',
  },
];
// The setup card and creator skill use the same connection, even after a rename.
const stillSuggested = () => tavilyServer(state.servers, state.toolServers).cfg ? [] : SUGGESTED;

function renderSuggested() {
  const open = stillSuggested();
  $('servers-suggested').replaceChildren(
    ...(open.length ? [h('h3', { class: 'suggested-head', text: 'Suggested' })] : []),
    ...open.map((s) =>
      h(
        'div',
        { class: 'row server suggested' },
        icon(markFor(s), 'server-mark'),
        h('div', { class: 'main' }, h('div', { class: 'title', text: s.title }), h('div', { class: 'sub', text: s.what })),
        h('button', { type: 'button', class: 'primary', text: 'Set up', 'aria-label': `Set up ${s.title}`, onclick: () => openSuggested?.(s) }),
      ),
    ),
  );
}

export async function connectServers() {
  const wanted = new Map(state.servers.map((s) => [s.id, s]));
  const seen = [];
  for (const id of [...state.toolServers.keys()]) if (!wanted.has(id)) state.toolServers.delete(id);
  await Promise.all(
    [...wanted.values()].map(async (cfg) => {
      const known = state.toolServers.get(cfg.id);
      if (known && known.config.url === cfg.url && known.config.token === cfg.token && headerLines(known.config.headers) === headerLines(cfg.headers) && known.status === 'ready') {
        known.config = cfg;
        return;
      }
      const server = new ToolServer(cfg);
      state.toolServers.set(cfg.id, server);
      renderServers();
      await server.connect();
      if (server.status === 'ready') seen.push(await checkTools(cfg, server.tools));
    }),
  );
  // Remember the tools each server offers; one whose tools changed goes back to asking first.
  const changed = new Map(seen.filter(Boolean).map((c) => [c.id, c]));
  if (changed.size) await saveServers(state.servers.map((s) => changed.get(s.id) ?? s));
  renderServers();
  if (inView('skills')) renderAgentSkills(); // which servers a skill needs are connected
  refreshAgent();
}

// Why a server did not connect: a plain sentence first, then the server's own words, small,
// shortened, and with the token and every header value taken out in case the server repeated them.
function whyNot(server, cfg) {
  const secrets = [cfg.token, ...Object.values(cfg.headers ?? {})];
  const detail = clip(redact(server.error, secrets), 200);
  return h(
    'div',
    { class: 'why' },
    h('div', { class: 'why-say', text: explain({ ...server.problem, url: cfg.url, extensionId: chrome.runtime.id }) }),
    detail ? h('small', { class: 'why-detail', text: detail }) : null,
  );
}

function renderServers() {
  renderSuggested();
  $('servers-count').textContent = state.servers.length ? String(state.servers.length) : 'none';
  $('servers-list').replaceChildren(
    ...(state.servers.length
      ? state.servers.map((cfg) => {
          const server = state.toolServers.get(cfg.id);
          const status =
            !server || server.status === 'connecting' || server.status === 'idle'
              ? 'connecting…'
              : server.status === 'ready'
                ? `${server.tools.length} tool${server.tools.length === 1 ? '' : 's'}: ${server.tools.map((t) => t.name).join(', ')}`
                : 'could not connect';
          // How many extra headers, never their values.
          const extra = Object.keys(cfg.headers ?? {}).length;
          return h(
            'div',
            { class: 'row server ' + (server?.status ?? 'idle') },
            icon(markFor(cfg), 'server-mark'),
            h(
              'div',
              { class: 'main' },
              h('div', { class: 'title', text: cfg.name }),
              h('div', { class: 'sub', text: `${cfg.url}${extra ? ` · ${plural(extra, 'extra header')}` : ''} · ${status}${cfg.toolsChanged ? ' · Its tools changed since you last allowed it, so it asks first again.' : ''}` }),
              server?.status === 'error' ? whyNot(server, cfg) : null,
            ),
            server?.status === 'error'
              ? h('button', {
                  type: 'button',
                  class: 'ghost',
                  text: 'Retry',
                  'aria-label': `Retry connecting to ${cfg.name}`,
                  onclick: () => {
                    state.toolServers.delete(cfg.id);
                    connectServers();
                  },
                })
              : null,
            h(
              'label',
              { class: 'check', title: 'Show each call for approval before it is sent' },
              h('input', { type: 'checkbox', 'aria-label': `Ask before calling ${cfg.name}`, checked: cfg.ask !== false, onchange: (e) => saveServers(state.servers.map((s) => (s.id === cfg.id ? { ...s, ask: e.target.checked, toolsChanged: false } : s))) }),
              'ask first',
            ),
            h('button', { type: 'button', class: 'ghost', text: 'Edit', 'aria-label': `Edit ${cfg.name}`, onclick: () => openServerForm?.(cfg) }),
            h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove ${cfg.name}`, onclick: () => saveServers(state.servers.filter((s) => s.id !== cfg.id)) }),
          );
        })
      : [h('p', { class: 'hint empty-hint', text: 'No tool servers connected yet.' })]),
  );
}

export function wireServers() {
  const sf = $('server-form');
  const notes = $('server-notes');
  const picks = $('server-picks');
  const result = $('server-test');
  const error = $('server-error');
  const clearMessages = () => {
    notes.textContent = '';
    picks.replaceChildren();
    result.className = 'test';
    result.replaceChildren();
    error.textContent = '';
  };

  // A Test result is about what was in the form when Test was pressed. Change anything and it goes, and one
  // still on its way is dropped.
  sf.addEventListener('input', () => {
    formTurn++;
    result.className = 'test';
    result.replaceChildren();
  });

  // Fill the form from one server of a pasted setup, and say which fields still need the user.
  const fill = (server, said) => {
    if (server.name) sf.elements.name.value = server.name;
    sf.elements.url.value = server.url;
    sf.elements.token.value = server.token;
    sf.elements.headers.value = headerLines(server.headers);
    notes.textContent = [...said, ...fillNotes(server)].join('\n');
  };
  sf.elements.setup.addEventListener('input', () => {
    const { servers, notes: said } = parseSetup(sf.elements.setup.value);
    picks.replaceChildren();
    notes.textContent = said.join('\n');
    if (servers.length === 1) fill(servers[0], said);
    else if (servers.length > 1) picks.replaceChildren(...servers.map((s) => h('button', { type: 'button', class: 'ghost', text: `Use ${s.name || s.url}`, onclick: () => fill(s, said) })));
  });

  // Counts each opening and closing of the form, so a Test that answers late does not write on a different form.
  let formTurn = 0;
  openServerForm = (existing = null) => {
    formTurn++;
    sf.reset();
    clearMessages();
    sf.dataset.id = existing?.id ?? '';
    if (existing) {
      sf.elements.name.value = existing.name ?? '';
      sf.elements.url.value = existing.url ?? '';
      sf.elements.token.value = existing.token ?? '';
      sf.elements.headers.value = headerLines(existing.headers);
    }
    sf.querySelector('button[type="submit"]').textContent = existing ? 'Save' : 'Connect';
    $('servers-suggested').hidden = true;
    sf.hidden = false;
    $('add-server').hidden = true;
    (existing ? sf.elements.name : sf.elements.setup).focus();
  };
  $('add-server').addEventListener('click', () => openServerForm(null));
  // A suggested server: the name and address are filled in, and the key is the one thing left to give.
  openSuggested = (s) => {
    openServerForm(null);
    sf.elements.name.value = s.name;
    sf.elements.url.value = s.url;
    notes.textContent = s.keyHelp;
    sf.elements.token.focus();
  };
  const closeServerForm = () => {
    formTurn++;
    sf.dataset.id = '';
    $('servers-suggested').hidden = false;
    sf.hidden = true;
    $('add-server').hidden = false;
    clearMessages();
  };
  $('server-cancel').addEventListener('click', closeServerForm);

  // What the form holds, checked the same way for Connect and for Test. Throws what to tell the user.
  const readForm = () => {
    const v = (n) => sf.elements[n].value.trim();
    const parsed = checkServerUrl(v('url'));
    const token = v('token');
    const lines = parseHeaderLines(sf.elements.headers.value);
    const clean = cleanHeaders(lines.headers, { token });
    const problems = [...lines.problems, ...clean.problems];
    if (problems.length) throw new Error(problems.join('\n'));
    return { name: v('name') || parsed.host, url: v('url'), token, headers: clean.headers };
  };

  // Test connects with what is in the form and saves nothing. The server is never added to
  // the ones the model can use.
  $('server-try').addEventListener('click', async () => {
    if (!sf.elements.url.reportValidity()) return;
    clearMessages();
    let cfg;
    try {
      cfg = readForm();
    } catch (err) {
      error.textContent = String(err.message || err);
      return;
    }
    const button = $('server-try');
    button.disabled = true;
    result.textContent = 'Connecting…';
    const turn = formTurn;
    const server = await new ToolServer({ id: '', ...cfg, ask: true }).connect();
    button.disabled = false;
    if (turn !== formTurn) return;
    if (server.status === 'ready') {
      result.className = 'test ok';
      result.textContent = `Connected. It offers ${plural(server.tools.length, 'tool')}.`;
    } else {
      result.className = 'test bad';
      result.replaceChildren(whyNot(server, cfg));
    }
  });

  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sf.elements.url.value.trim()) return;
    let cfg;
    try {
      cfg = readForm();
    } catch (err) {
      error.textContent = String(err.message || err);
      return;
    }
    const id = sf.dataset.id;
    const prev = id ? state.servers.find((s) => s.id === id) : null;
    const entry = { ...(prev ?? {}), id: id || uid(), name: cfg.name, url: cfg.url, token: cfg.token, headers: cfg.headers, ask: prev ? prev.ask : true };
    if (!Object.keys(entry.headers).length) delete entry.headers;
    const next = prev ? state.servers.map((s) => (s.id === id ? entry : s)) : [...state.servers, entry];
    await saveServers(next);
    closeServerForm();
  });
}

onView('tools', renderServers);
