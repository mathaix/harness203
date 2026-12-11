// The Settings view (memory, traces, destinations and switches) and the Tools view (tool servers).
import { refreshAgent } from './agent.js';
import { renderAgentSkills } from './agentskills-ui.js';
import { detachAfterTurn, detachIfUnused, hasDebuggerPermission, isWatchingTab, onWatchChange, startWatchingTab, stopWatchingTab } from './cdp.js';
import { checkTools } from './grants.js';
import { FORMATS, checkDestination, checkServerUrl } from './destinations.js';
import { $, download, h, plural, uid } from './dom.js';
import { ToolServer } from './mcp.js';
import { loadMemory, removeNote, saveNote } from './memory.js';
import { saveSettings, state } from './state.js';
import { store } from './store.js';
import { applyTheme } from './theme.js';
import { clearTraces, exportTraces, loadTraces } from './traces.js';
import { traceMatchesFilter, traceView } from './trace-view.js';
import { hostOf, siteOf } from './urls.js';
import { inView, onView } from './views.js';

export async function renderMemory() {
  const memory = await loadMemory();
  const here = siteOf(state.tab?.url);
  const row = (note, where) =>
    h(
      'div',
      { class: 'row note' },
      h('div', { class: 'main' }, h('div', { class: 'text', text: note.text }), h('div', { class: 'sub', text: where })),
      h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove note: ${note.text}`, onclick: () => removeNote(note.id) }),
    );
  const sites = Object.entries(memory.sites).sort(([a], [b]) => (a === here ? -1 : b === here ? 1 : a.localeCompare(b)));
  const rows = [...memory.everywhere.map((n) => row(n, 'every site')), ...sites.flatMap(([origin, list]) => list.map((n) => row(n, hostOf(origin))))];
  $('memory-list').replaceChildren(...(rows.length ? rows : [h('p', { class: 'hint empty-hint', text: 'No saved notes yet.' })]));
}

let traceFilter = 'all';
let traceAll = false; // the list shows the five newest until asked, as before

export async function renderTraces() {
  const traces = await loadTraces();
  $('traces-count').textContent = traces.length ? String(traces.length) : 'none';
  $('traces-download').disabled = $('traces-clear').disabled = !traces.length;
  const filters = [
    ['all', 'All'],
    ['failed', 'Failed'],
    ['slow', 'Slow'],
    ['asked', 'Asked you'],
  ];
  $('traces-filters').replaceChildren(
    ...filters.map(([value, label]) =>
      h('button', {
        type: 'button',
        text: `${label} ${traces.filter((trace) => traceMatchesFilter(trace, value)).length}`,
        'aria-pressed': String(traceFilter === value),
        onclick: () => {
          traceFilter = value;
          traceAll = false;
          renderTraces();
        },
      }),
    ),
  );
  const matches = traces.filter((trace) => traceMatchesFilter(trace, traceFilter));
  const shown = (traceAll ? matches : matches.slice(-5)).toReversed();
  const more = matches.length > shown.length ? h('button', { type: 'button', class: 'ghost trace-more', text: `Show all ${matches.length}`, onclick: () => ((traceAll = true), renderTraces()) }) : null;
  // A row the person has open stays open when the list is drawn again.
  const opened = new Set([...$('traces-list').querySelectorAll('.row.trace[open]')].map((row) => row.dataset.id));
  $('traces-list').replaceChildren(...(shown.length ? shown.map((trace) => traceView(trace, opened.has(trace.id))) : [h('p', { class: 'hint trace-empty', text: 'No runs match.' })]), ...(more ? [more] : []));
}

export async function connectServers() {
  const wanted = new Map(state.servers.map((s) => [s.id, s]));
  const seen = [];
  for (const id of [...state.toolServers.keys()]) if (!wanted.has(id)) state.toolServers.delete(id);
  await Promise.all(
    [...wanted.values()].map(async (cfg) => {
      const known = state.toolServers.get(cfg.id);
      if (known && known.config.url === cfg.url && known.config.token === cfg.token && known.status === 'ready') {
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

function renderServers() {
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
                : `could not connect: ${server.error}`;
          return h(
            'div',
            { class: 'row server ' + (server?.status ?? 'idle') },
            h('div', { class: 'main' }, h('div', { class: 'title', text: cfg.name }), h('div', { class: 'sub', text: `${cfg.url} · ${status}${cfg.toolsChanged ? ' · Its tools changed since you last allowed it, so it asks first again.' : ''}` })),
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

const saveServers = (servers) => store.set({ servers });
let openServerForm = null;
let openDestinationForm = null;

export function renderDestinations() {
  $('destinations-count').textContent = state.destinations.length ? String(state.destinations.length) : 'none';
  $('destinations-list').replaceChildren(
    ...(state.destinations.length
      ? state.destinations.map((d) =>
          h(
            'div',
            { class: 'row destination' },
            h('div', { class: 'main' }, h('div', { class: 'title', text: d.name }), h('div', { class: 'sub', text: `${d.url} · ${d.format === 'rows' ? 'array of rows' : 'one object'}` })),
            h('button', { type: 'button', class: 'ghost', text: 'Edit', 'aria-label': `Edit ${d.name}`, onclick: () => openDestinationForm?.(d) }),
            h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove ${d.name}`, onclick: () => saveDestinations(state.destinations.filter((x) => x.id !== d.id)) }),
          ),
        )
      : [h('p', { class: 'hint empty-hint', text: 'No destinations set up yet.' })]),
  );
}

const saveDestinations = (destinations) => store.set({ destinations });

// Sites where the user chose not to be asked about everyday clicks and typing.
function renderTrusted() {
  const sites = state.settings.trusted ?? [];
  $('trusted').hidden = !sites.length;
  $('trusted-list').replaceChildren(
    ...sites.map((site) =>
      h(
        'div',
        { class: 'row' },
        h('div', { class: 'main' }, h('div', { class: 'title', text: hostOf(site) })),
        h('button', { type: 'button', class: 'ghost', text: 'Ask again', 'aria-label': `Ask again on ${hostOf(site)}`, onclick: () => saveSettings({ trusted: sites.filter((x) => x !== site) }) }),
      ),
    ),
  );
}

// Sites where the user turned on real mouse and keyboard clicks/typing.
export function renderRealInput() {
  const sites = state.settings.realInputSites ?? [];
  const here = siteOf(state.tab?.url);
  const box = $('real-input-site');
  const label = $('real-input-site-label');
  if (box && label) {
    box.disabled = !here;
    box.checked = !!here && sites.includes(here);
    label.textContent = here ? `Use real mouse and keyboard on ${hostOf(here)}` : 'Use real mouse and keyboard on this site';
  }
  if ($('real-input')) {
    $('real-input').hidden = !sites.length;
    $('real-input-list').replaceChildren(
      ...sites.map((site) =>
        h(
          'div',
          { class: 'row' },
          h('div', { class: 'main' }, h('div', { class: 'title', text: hostOf(site) })),
          h(
            'button',
            {
              type: 'button',
              class: 'ghost',
              text: 'Turn off',
              'aria-label': `Turn off real mouse and keyboard on ${hostOf(site)}`,
              onclick: async () => {
                const next = sites.filter((x) => x !== site);
                await saveSettings({ realInputSites: next });
                if (state.tab?.id && siteOf(state.tab.url) === site) await detachAfterTurn(state.tab.id);
                await detachIfUnused(next);
                refreshAgent();
              },
            },
          ),
        ),
      ),
    );
  }
}

export function renderWatch() {
  const btn = $('watch-tab');
  const count = $('watch-count');
  if (!btn || !count) return;
  const tabId = state.tab?.id;
  const on = isWatchingTab(tabId);
  btn.disabled = !tabId || !siteOf(state.tab?.url);
  btn.textContent = on ? 'Stop watching' : 'Watch this tab';
  btn.className = on ? 'ghost danger' : 'primary';
  count.textContent = on ? 'watching' : 'off';
}

export function applySettings() {
  renderTrusted();
  renderRealInput();
  renderWatch();
  $('ask').checked = !state.settings.autoApprove;
  $('dev').checked = !!state.settings.dev;
  $('memory-on').checked = !!state.settings.memory;
  $('look-on').checked = state.settings.look !== false;
  $('adapt-on').checked = !!state.settings.adapt;
  applyTheme();
  $('traces-on').checked = !!state.settings.traces;
  $('history-on').checked = !!state.settings.history;
  document.body.classList.toggle('dev', !!state.settings.dev);
  for (const s of document.querySelectorAll('.tool > summary')) {
    if (state.settings.dev) s.removeAttribute('tabindex');
    else s.setAttribute('tabindex', '-1');
  }
}

export function wireSettings() {
  $('ask').addEventListener('change', (e) => saveSettings({ autoApprove: !e.target.checked }));
  $('real-input-site')?.addEventListener('change', async (e) => {
    const here = siteOf(state.tab?.url);
    const status = $('real-input-status');
    status.className = 'test';
    status.textContent = '';
    if (!here) {
      e.target.checked = false;
      return;
    }
    const sites = state.settings.realInputSites ?? [];
    if (e.target.checked) {
      if (!(await hasDebuggerPermission())) {
        e.target.checked = false;
        status.className = 'test bad';
        status.textContent = 'Chrome is blocking the debugger for this extension (often a work or school policy), so real mouse and keyboard stays off.';
        return;
      }
      await saveSettings({ realInputSites: [...new Set([...sites, here])] });
      status.className = 'test ok';
      status.textContent = `Real mouse and keyboard is on for ${hostOf(here)}. Chrome will show a banner while it is acting.`;
      refreshAgent();
    } else {
      const next = sites.filter((x) => x !== here);
      await saveSettings({ realInputSites: next });
      if (state.tab?.id) await detachAfterTurn(state.tab.id);
      await detachIfUnused(next);
      status.textContent = `Turned off for ${hostOf(here)}.`;
      refreshAgent();
    }
  });
  $('watch-tab')?.addEventListener('click', async () => {
    const tabId = state.tab?.id;
    const status = $('watch-status');
    status.className = 'test';
    status.textContent = '';
    if (!tabId) return;
    if (isWatchingTab(tabId)) {
      await stopWatchingTab(tabId);
      status.textContent = 'Stopped watching this tab.';
      refreshAgent();
      return;
    }
    try {
      const started = await startWatchingTab(tabId, state.tab?.url);
      if (!started) {
        status.className = 'test bad';
        status.textContent = 'Chrome is blocking the debugger for this extension (often a work or school policy), so watching did not start.';
        return;
      }
      status.className = 'test ok';
      status.textContent = 'Watching errors and network requests on this tab. Reproduce the issue, then ask Harness203.';
      refreshAgent();
    } catch (err) {
      status.className = 'test bad';
      status.textContent = String(err?.message || err);
    }
  });
  onWatchChange(() => {
    renderWatch();
    refreshAgent();
  });
  $('dev').addEventListener('change', (e) => saveSettings({ dev: e.target.checked }));
  $('memory-on').addEventListener('change', (e) => saveSettings({ memory: e.target.checked }));
  $('look-on').addEventListener('change', async (e) => {
    await saveSettings({ look: e.target.checked });
    refreshAgent();
  });
  $('adapt-on').addEventListener('change', (e) => saveSettings({ adapt: e.target.checked }));
  $('traces-on').addEventListener('change', (e) => saveSettings({ traces: e.target.checked }));

  // Memory: a note the user writes applies everywhere.
  const addOwnNote = async () => {
    const input = $('memory-input');
    if (!input.value.trim()) return;
    await saveNote({ text: input.value, origin: null });
    input.value = '';
  };
  $('memory-add').addEventListener('click', addOwnNote);
  $('memory-input').addEventListener('keydown', (e) => e.key === 'Enter' && addOwnNote());

  // Traces
  $('traces-download').addEventListener('click', async () => download(`harness203-traces-${new Date().toISOString().slice(0, 10)}.json`, await exportTraces(), 'application/json'));
  $('traces-clear').addEventListener('click', clearTraces);

  // Tool server form
  const sf = $('server-form');
  openServerForm = (existing = null) => {
    sf.reset();
    sf.dataset.id = existing?.id ?? '';
    if (existing) {
      sf.elements.name.value = existing.name ?? '';
      sf.elements.url.value = existing.url ?? '';
      sf.elements.token.value = existing.token ?? '';
    }
    sf.querySelector('button[type="submit"]').textContent = existing ? 'Save' : 'Connect';
    sf.hidden = false;
    $('add-server').hidden = true;
    sf.elements.name.focus();
  };
  $('add-server').addEventListener('click', () => openServerForm(null));
  const closeServerForm = () => {
    sf.dataset.id = '';
    sf.hidden = true;
    $('add-server').hidden = false;
    $('server-error').textContent = '';
  };
  $('server-cancel').addEventListener('click', closeServerForm);
  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (n) => sf.elements[n].value.trim();
    if (!v('url')) return;
    let parsed;
    try {
      parsed = checkServerUrl(v('url'));
    } catch (err) {
      $('server-error').textContent = String(err.message || err);
      return;
    }
    const id = sf.dataset.id;
    const prev = id ? state.servers.find((s) => s.id === id) : null;
    const entry = { ...(prev ?? {}), id: id || uid(), name: v('name') || parsed.host, url: v('url'), token: v('token'), ask: prev ? prev.ask : true };
    const next = prev ? state.servers.map((s) => (s.id === id ? entry : s)) : [...state.servers, entry];
    await saveServers(next);
    closeServerForm();
  });

  // Destination form
  const df = $('destination-form');
  df.elements.format.replaceChildren(...Object.entries(FORMATS).map(([value, text]) => h('option', { value, text })));
  const closeDestinationForm = () => {
    df.dataset.id = '';
    df.hidden = true;
    $('add-destination').hidden = false;
    $('destination-error').textContent = '';
  };
  openDestinationForm = (existing = null) => {
    df.reset();
    df.dataset.id = existing?.id ?? '';
    if (existing) {
      df.elements.name.value = existing.name ?? '';
      df.elements.url.value = existing.url ?? '';
      df.elements.format.value = existing.format in FORMATS ? existing.format : 'batch';
      df.elements.headers.value = existing.headers ?? '';
    }
    df.hidden = false;
    $('add-destination').hidden = true;
    df.elements.name.focus();
  };
  $('add-destination').addEventListener('click', () => openDestinationForm(null));
  $('destination-cancel').addEventListener('click', closeDestinationForm);
  df.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (n) => df.elements[n].value.trim();
    const id = df.dataset.id;
    const dest = { id: id || uid(), name: v('name'), url: v('url'), headers: v('headers'), format: v('format') in FORMATS ? v('format') : 'batch' };
    try {
      dest.name ||= checkDestination(dest).host;
    } catch (err) {
      $('destination-error').textContent = String(err.message || err);
      return;
    }
    const next = id ? state.destinations.map((x) => (x.id === id ? dest : x)) : [...state.destinations, dest];
    await saveDestinations(next);
    closeDestinationForm();
  });
}

async function syncRealInputPermission() {
  if (!(state.settings.realInputSites ?? []).length) return;
  if (!(await hasDebuggerPermission())) {
    const status = $('real-input-status');
    if (status) {
      status.className = 'test';
      status.textContent = 'Chrome is blocking the debugger for this extension (often a work or school policy), so real mouse and keyboard cannot work.';
    }
  }
}

for (const draw of [renderDestinations, renderMemory, renderTraces, renderRealInput, renderWatch, syncRealInputPermission]) onView('settings', draw);
onView('tools', renderServers);
