// The Tools view: the saved tool servers, and the form that adds one, by hand or from the
// setup block a tool's instructions give you. Nothing here decides a permission: every
// server starts as "ask first", and grants.js keeps its rules.
import { apps, appFor, FIRECRAWL_LEGACY, NOTION_API, NOTION_HOSTED } from './integrations.js';
import { authEntry, forgetAuth, googleClient, signIn } from './mcp-auth.js';
import { refreshAgent } from './agent.js';
import { renderAgentSkills } from './agentskills-ui.js';
import { checkServerUrl } from './destinations.js';
import { $, clip, h, icon, plural, uid } from './dom.js';
import { checkTools } from './grants.js';
import { cleanHeaders, explain, fillNotes, headerLines, markFor, parseHeaderLines, parseSetup, redact } from './mcp-setup.js';
import { ToolServer } from './mcp.js';
import { state } from './state.js';
import { store } from './store.js';
import { inView, onView, showView } from './views.js';

const saveServers = (servers) => store.set({ servers });
let openServerForm = null;
const mark = (app, cfg) => app ? icon('app-' + app.name, 'server-mark') : icon(markFor(cfg), 'server-mark custom');
const group = (title) => h('h3', { class: 'app-group', text: title });

// Custom connections keep their address and header fields visible.
function editPreset(cfg, app) {
  if (cfg.adapter === 'notion') return app;
  if (Object.keys(cfg.headers ?? {}).length) return null;
  if (app?.oauth?.google) return app;
  if (cfg.name === 'firecrawl' && (cfg.url === app?.manualUrl || (cfg.url === FIRECRAWL_LEGACY && !cfg.token))) return app;
  return null;
}

// Reuse the Tools editor. Leave any unfinished connection draft intact.
export function openSkillTool(provider) {
  showView('tools');
  if (!$('server-form').hidden) return;
  $('find-app').value = '';
  renderServers();
  $('tools-view').scrollTop = 0;
  $('find-app').focus();
  const preset = apps.find(a => a.name === provider);
  if (preset && !state.servers.some(s => appFor(s.url) === preset)) openServerForm(null, preset);
}

function renderSuggested(matches) {
  const shown = [];
  let last;
  for (const app of apps) {
    if (state.servers.some((s) => appFor(s.url) === app) || !matches(app)) continue;
    if (app.group !== last) shown.push(group(app.group));
    last = app.group;
    shown.push(h('div', { class: 'row server suggested', 'data-app': app.name },
      mark(app),
      h('div', { class: 'main' }, h('div', { class: 'title', text: app.title }), h('div', { class: 'sub', text: app.what })),
      h('button', { type: 'button', class: 'ghost setup-app', text: 'Set up', 'aria-label': 'Set up ' + app.title, onclick: () => openServerForm(null, app) }),
    ));
  }
  if (!shown.length && !$('servers-list').childElementCount) shown.push(h('p', { class: 'hint', text: 'No matching apps. Try another search or add a custom MCP server.' }));
  $('servers-suggested').replaceChildren(...shown);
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
      if (server.status === 'ready' && state.toolServers.get(cfg.id) === server) seen.push(await checkTools(cfg, server.tools));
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
  if (server.problem?.kind === 'inactive') {
    return h('div', { class: 'why' },
      h('div', { class: 'why-say', text: 'Your Apollo workspace is inactive.' }),
      h('div', { class: 'why-next', text: 'Contact support@apollo.io to restore API access.' }));
  }
  if (cfg.url === NOTION_HOSTED && cfg.oauth && server.problem?.kind !== 'origin') {
    return h('div', { class: 'why' }, h('div', { class: 'why-say', text: 'Notion sign-in failed. Choose “Use API token” to connect.' }));
  }
  if (server.problem?.kind === 'notion') return h('div', { class: 'why' }, h('div', { class: 'why-say', text: server.error }));
  if (server.problem?.status === 403 && server.problem.kind !== 'origin' && appFor(cfg.url)?.oauth?.google) {
    return h('div', { class: 'why' }, h('div', { class: 'why-say', text: 'Google denied access. Check the MCP service, AI agent client and workspace permissions.' }));
  }
  const secrets = [cfg.token, ...Object.values(cfg.headers ?? {})];
  const detail = clip(redact(server.error, secrets), 200);
  let reason = explain({ ...server.problem, url: cfg.url, extensionId: chrome.runtime.id });
  if (server.problem?.status === 401) {
    const app = appFor(cfg.url);
    if (cfg.oauth) reason = 'Sign-in failed. Sign in again to reconnect.';
    else if (cfg.url === FIRECRAWL_LEGACY && editPreset(cfg, app)) reason = 'Firecrawl changed its address. Choose Edit, then Use without a key to reconnect.';
    else if (app?.optional && !cfg.token && !Object.keys(cfg.headers ?? {}).length) reason = app.title + ' refused access without a key. ' + (app.oauth ? 'Sign in or enter an API key.' : 'Enter an API key.');
    else if (app?.oauth?.google) reason = 'Google rejected the token. Check your access and use a fresh token.';
    else if (app?.key) reason = app.title + ' rejected the key. Check the key and try again.';
  }
  return h(
    'div',
    { class: 'why' },
    h('div', { class: 'why-say', text: reason }),
    detail && server.problem?.kind !== 'origin' ? h('details', {},
      h('summary', { text: 'Technical details' }),
      h('div', { class: 'why-detail', text: detail })) : null,
  );
}

function renderServers() {
  const search = $('find-app').value.trim().toLowerCase();
  const matches = (app, name = '') => [name, app?.title, app?.group, app?.what, app?.oauth && 'OAuth'].join(' ').toLowerCase().includes(search);
  const saved = state.servers.filter((s) => matches(appFor(s.url), s.name));
  const count = state.servers.filter((s) => state.toolServers.get(s.id)?.status === 'ready').length;
  $('servers-list').replaceChildren(...(saved.length ? [group(count ? 'Your connections · ' + count + ' connected' : 'Your connections'), ...saved.map(connection)] : []));
  renderSuggested(matches);
}

function connection(cfg) {
  const server = state.toolServers.get(cfg.id);
  const app = appFor(cfg.url);
  const ready = server?.status === 'ready';
  const failed = server?.status === 'error';
  const legacy = cfg.url === NOTION_HOSTED && cfg.oauth;
  const blocked = (legacy && failed) || (app?.name === 'notion' && server?.problem?.kind === 'origin');
  const inactive = server?.problem?.kind === 'inactive';
  const extra = Object.keys(cfg.headers ?? {}).length;
  const action = (text, onclick, style = '') => h('button', {
    type: 'button', class: 'ghost ' + style, text, 'aria-label': text + ' ' + cfg.name, onclick,
  });
  const detail = ready ? h('details', {},
    h('summary', { text: 'Connected · ' + plural(server.tools.length, 'tool') }),
    h('div', { text: plural(server.tools.length, 'tool') + ': ' + server.tools.map((t) => t.name).join(', ') }),
    h('div', { text: new URL(cfg.url).host + (extra ? ' · ' + plural(extra, 'extra header') : '') }),
  ) : failed ? 'Could not connect' : 'Connecting…';
  return h('div', { class: 'row server ' + (server?.status ?? 'idle') },
    mark(app, cfg),
    h('div', { class: 'main' },
      h('div', { class: 'title', text: app?.name === cfg.name ? app.title : cfg.name }),
      h('div', { class: 'sub' }, detail, cfg.toolsChanged ? 'Its tools changed since you last allowed it, so it asks first again.' : ''),
    ),
    blocked ? action('Use API token', () => openServerForm(cfg, app), 'setup-app') : failed ? action('Retry', () => { state.toolServers.delete(cfg.id); connectServers(); }) : null,
    failed ? whyNot(server, cfg) : null,
    h('div', { class: 'connection-actions' },
      h('label', { class: 'check' },
        h('input', { type: 'checkbox', 'aria-label': 'Ask before calling ' + cfg.name, checked: cfg.ask !== false,
          onchange: (e) => saveServers(state.servers.map((s) => s.id === cfg.id ? { ...s, ask: e.target.checked, toolsChanged: false } : s)) }),
        'Ask first'),
      !blocked && !legacy && !inactive && (cfg.oauth ? action('Sign in again', () => openServerForm(cfg, app)) : action('Edit', () => openServerForm(cfg, editPreset(cfg, app)))),
      action(cfg.oauth ? 'Disconnect' : 'Remove', async () => {
        await saveServers(state.servers.filter((s) => s.id !== cfg.id));
        if (cfg.oauth) await forgetAuth(cfg.id);
      }, 'danger'),
    ),
  );
}

export function wireServers() {
  $('find-app').addEventListener('input', renderServers);
  $('app-webhooks').addEventListener('click', () => {
    showView('settings');
    const group = $('destinations-group');
    group.open = true;
    group.scrollIntoView({ block: 'center' });
    group.querySelector('summary').focus();
  });
  const sf = $('server-form');
  const login = $('app-signin');
  let app, pending, opener, listScroll;
  const submit = sf.querySelector('button[type="submit"]');
  const updateOptionalLogin = () => {
    if (app?.optional && app.oauth) submit.textContent = sf.elements.token.value.trim() ? 'Connect with key' : 'Use without a key';
  };
  sf.elements.token.addEventListener('input', updateOptionalLogin);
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
    formTurn++;
    error.textContent = '';
    result.replaceChildren();
    sf.elements.setup.value = '';
    sf.elements.name.value = server.name ?? '';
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
  openServerForm = (existing = null, preset = null) => {
    formTurn++;
    opener = document.activeElement;
    listScroll = $('tools-view').scrollTop;
    app = preset;
    sf.reset();
    clearMessages();
    sf.dataset.id = existing?.id ?? '';
    const fields = sf.elements;
    fields.name.value = existing?.name ?? app?.name ?? '';
    fields.url.value = app?.manualUrl ?? app?.url ?? existing?.url ?? '';
    const notion = app?.name === 'notion';
    const google = app?.oauth?.google;
    const configure = google && !googleClient();
    fields.token.value = notion && !existing?.adapter ? '' : existing?.token ?? '';
    fields.headers.value = headerLines(existing?.headers);
    for (const name of ['setup', 'name', 'url', 'headers']) fields[name].parentElement.hidden = !!app;
    $('server-setup-hint').hidden = !!app;
    const project = app?.name === 'supabase';
    fields.project.parentElement.hidden = !project;
    fields.project.required = project;
    const oauthOnly = !!app && !app.key;
    const showToken = (show) => {
      fields.token.parentElement.hidden = !show;
      fields.token.required = show && !!app?.key && !app.optional;
      submit.hidden = $('server-try').hidden = !show;
    };
    showToken(!oauthOnly && (!google || configure || !!existing?.token));
    fields.token.placeholder = app ? (app.optional ? 'Optional' : 'Paste ' + app.key) : 'Only if the server needs one';
    $('app-token-label').textContent = app?.key ?? 'Access token';
    $('app-heading').replaceChildren(...(app ? [mark(app), app.title] : [existing ? 'Edit connection' : 'Custom MCP server']));
    login.hidden = !app?.oauth || !!configure;
    login.disabled = submit.disabled = $('server-try').disabled = false;
    if (app) {
      const guide = h('a', { href: app.docs, target: '_blank', rel: 'noopener noreferrer', text: app.docsLabel ?? 'Setup guide' });
      login.textContent = 'Sign in with ' + (google ? 'Google' : app.title);
      if (configure) {
        notes.replaceChildren('This build needs a Google client ID for sign-in. You can use a temporary token below.',
          h('details', { id: 'google-setup' },
            h('summary', { text: 'How to enable Google sign-in' }),
            h('div', {}, 'Enable the ' + app.title + ' MCP service. ', guide, '. Register a ',
              h('a', { href: 'https://console.cloud.google.com/auth/clients', target: '_blank', rel: 'noopener noreferrer', text: 'Chrome Extension client' }),
              ' for ', h('code', { text: chrome.runtime.id }), ' and select “Use this client for an AI-powered agent”. Rebuild with ',
              h('code', { text: 'HARNESS203_GOOGLE_CLIENT_ID' }), ' and reload the extension.')));
      } else if (notion) {
        notes.replaceChildren(guide, h('div', { text: app.help }));
      } else {
        notes.replaceChildren(app.help + ' ', guide);
        if (google && !existing?.token) {
          const manual = h('button', { type: 'button', class: 'ghost', text: 'Use a temporary token', onclick: () => {
            manual.remove();
            showToken(true);
            fields.token.focus();
          } });
          notes.append(h('div', {}, manual));
        }
      }
    }
    submit.className = google && !configure ? 'ghost' : 'primary';
    submit.textContent = google || notion ? 'Connect with token' : existing ? 'Save' : app?.oauth ? 'Connect with key' : 'Connect';
    updateOptionalLogin();
    $('integration-library').hidden = true;
    sf.hidden = false;
    $('tools-view').scrollTop = 0;
    if (configure) $('google-setup').querySelector('summary').focus();
    else if (oauthOnly || google) login.focus();
    else (project ? fields.project : app ? fields.token : existing ? fields.name : fields.setup).focus();
  };
  $('add-server').addEventListener('click', () => openServerForm());
  const closeServerForm = (saved = false) => {
    formTurn++;
    pending?.abort();
    sf.reset();
    app = null;
    sf.dataset.id = '';
    sf.hidden = true;
    $('integration-library').hidden = false;
    clearMessages();
    const focus = !saved && opener?.isConnected ? opener : $('find-app');
    $('tools-view').scrollTop = saved ? 0 : listScroll;
    focus.focus({ preventScroll: true });
    opener = null;
  };
  $('server-cancel').addEventListener('click', () => closeServerForm());
  sf.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) closeServerForm();
  });
  $('tools-view').addEventListener('viewleave', () => {
    if (!pending || pending.signal.aborted) return;
    pending.abort();
    pending = null;
    result.replaceChildren();
    login.disabled = submit.disabled = $('server-try').disabled = false;
  });

  // A changed endpoint or account gets a fresh ID. Neither a chat grant nor a
  // saved approval for the old connection applies to the replacement.
  async function save(cfg, credentials) {
    const id = sf.dataset.id;
    const prev = state.servers.find((s) => s.id === id);
    if (id && !prev) return closeServerForm();
    const same = prev && !credentials && !prev.oauth && prev.url === cfg.url && prev.token === cfg.token && headerLines(prev.headers) === headerLines(cfg.headers);
    const entry = { ...(same ? prev : { id: uid(), ask: true }), ...cfg };
    if (!Object.keys(entry.headers ?? {}).length) delete entry.headers;
    const servers = prev ? state.servers.map((s) => s.id === id ? entry : s) : [...state.servers, entry];
    await store.set({ servers, ...(credentials && authEntry(entry.id, credentials)) });
    if (prev?.oauth) await forgetAuth(id, { keepGoogleToken: credentials?.google && prev.url === cfg.url });
    closeServerForm(true);
  }

  login.addEventListener('click', async () => {
    if (login.hidden || !app?.oauth) return;
    const request = new AbortController();
    pending = request;
    formTurn++;
    login.disabled = submit.disabled = $('server-try').disabled = true;
    error.textContent = '';
    result.className = 'test';
    result.textContent = 'Finish signing in with ' + app.title + '…';
    try {
      const credentials = await signIn(app, request.signal);
      if (!request.signal.aborted) await save({ name: sf.elements.name.value, url: app.url, oauth: true }, credentials);
    } catch {
      if (!request.signal.aborted) {
        result.replaceChildren();
        error.textContent = app.oauth.google
          ? 'Google sign-in did not finish. Check your Chrome account and the OAuth client for this extension.'
          : app.title + ' sign-in did not finish. ' + (app.key ? 'Try again or use your ' + app.key + '.' : 'Try again or check the setup guide.');
      }
    } finally {
      if (request === pending) {
        pending = null;
        login.disabled = submit.disabled = $('server-try').disabled = false;
      }
    }
  });

  // What the form holds, checked the same way for Connect and for Test. Throws what to tell the user.
  const readForm = () => {
    const v = (n) => sf.elements[n].value.trim();
    const parsed = checkServerUrl(app?.manualUrl ?? app?.url ?? v('url'));
    if (app?.name === 'supabase') parsed.search = new URLSearchParams({ project_ref: v('project'), read_only: 'true' });
    const token = v('token');
    if (app?.key && !app.optional && !token) throw new Error('Enter a ' + app.key + '.');
    if (app?.name === 'notion') return { name: v('name'), url: NOTION_API, adapter: 'notion', token };
    if (app?.header && token) return { name: app.name, url: app.url, headers: { [app.header]: token }, token: '' };
    const lines = parseHeaderLines(sf.elements.headers.value);
    const clean = cleanHeaders(lines.headers, { token });
    const problems = [...lines.problems, ...clean.problems];
    if (problems.length) throw new Error(problems.join('\n'));
    return { name: v('name') || parsed.host, url: app ? parsed.href : v('url'), token, headers: clean.headers };
  };

  // Test connects with what is in the form and saves nothing. The server is never added to
  // the ones the model can use.
  async function testServer(saveOnSuccess) {
    if (!sf.reportValidity() || submit.disabled) return;
    error.textContent = '';
    result.className = 'test';
    result.replaceChildren();
    let cfg;
    try {
      cfg = readForm();
    } catch (err) {
      error.textContent = String(err.message || err);
      return;
    }
    const button = $('server-try');
    if (saveOnSuccess) submit.disabled = login.disabled = true;
    button.disabled = true;
    result.textContent = 'Connecting…';
    const turn = formTurn;
    const editing = sf.dataset.id;
    const server = await new ToolServer({ id: '', ...cfg, ask: true }).connect();
    button.disabled = false;
    if (saveOnSuccess && sf.dataset.id === editing) submit.disabled = login.disabled = false;
    if (turn !== formTurn) return;
    if (server.status === 'ready') {
      if (saveOnSuccess) return save(cfg);
      result.className = 'test ok';
      result.textContent = `Connected. It offers ${plural(server.tools.length, 'tool')}.`;
    } else {
      result.className = 'test bad';
      result.replaceChildren(whyNot(server, cfg));
    }
  }
  $('server-try').addEventListener('click', () => testServer(false));

  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.disabled || submit.hidden || !sf.elements.url.value.trim()) return;
    if (app?.name === 'notion' || app?.manualUrl) return testServer(true);
    let cfg;
    try {
      cfg = readForm();
    } catch (err) {
      error.textContent = String(err.message || err);
      return;
    }
    await save(cfg);
  });
}

onView('tools', renderServers);
