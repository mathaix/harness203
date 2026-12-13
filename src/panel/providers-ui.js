// Choosing a model, and the providers they come from.
import { $, h, icon, plural, uid } from './dom.js';
import { APIS, testProfile } from './engine.js';
import { LOCAL_SERVERS, OPENROUTER, PROVIDER_PRESETS, connectOpenRouter, listModels, localServerFor, modelHint, modelLabel, pickStart, readsPictures, resolveActive } from './providers.js';
import { explain, state } from './state.js';
import { store } from './store.js';
import { hostOf } from './urls.js';
import { closeMenus, inView, onView, showView } from './views.js';

// A saved name is editable. Only show a brand for its own endpoint.
const presetFor = (provider) => PROVIDER_PRESETS.find((p) => p.baseUrl && p.baseUrl === provider.baseUrl && p.api === provider.api);

function providerMark(provider) {
  const match = presetFor(provider);
  if (!match) return icon('plug', 'provider-mark');
  return h('span', { class: 'provider-mark ' + match.key, 'aria-hidden': 'true' });
}

function providerOption(p) {
  const method = { openrouter: 'Sign in or key', ollama: 'Ollama & more', custom: 'API URL' }[p.key] ?? 'API key';
  return h('label', { class: 'provider-option' },
    providerMark(p),
    h('span', { text: p.label }),
    h('span', { class: 'method', text: method }),
    h('input', { type: 'radio', name: 'preset', value: p.key, onchange: () => fillProviderForm(p, true) }),
  );
}

// Docs points into the same form. No second account editor or key input.
function providerGuide(p) {
  const hint = {
    openrouter: 'Sign in or paste a key',
    gemini: 'Google AI Studio key',
    ollama: LOCAL_SERVERS.map((s) => s.name).join(', '),
    custom: 'Server address and optional key',
  }[p.key] ?? 'Provider API key';
  const setup = () => {
    openSettings(true);
    if (pf().dataset.id || pendingLogin) return;
    const option = $('provider-options').querySelector(`[value="${p.key}"]`);
    option.click();
    option.focus();
  };
  return h('div', { class: 'doc-provider' },
    h('button', { type: 'button', 'aria-label': 'Set up ' + p.label, onclick: setup },
      providerMark(p), h('span', {}, h('b', { text: p.label }), h('small', { text: hint }))),
    p.keyUrl && h('a', { href: p.keyUrl, target: '_blank', rel: 'noopener noreferrer', class: 'link',
      'aria-label': 'Get a key for ' + p.label, text: 'Get key' }));
}

export function renderModel() {
  const cur = resolveActive(state.providers, state.active);
  $('model-name').textContent = cur ? modelLabel(cur.modelId) : 'Add a model';
  $('model').title = cur ? `${cur.provider.name} · ${modelLabel(cur.modelId)}. ${modelHint(cur.modelId) ? modelHint(cur.modelId) + '. ' : ''}Press to switch.` : 'Add a provider to choose a model';
}

const MENU_SEARCH_FROM = 9; // with this many models or more, the menu gets a search box
function matchesModel(id, filter) {
  return id.toLowerCase().includes(filter) || modelLabel(id).toLowerCase().includes(filter);
}
const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports('position-area', 'block-start');

function populateModelMenu() {
  const menu = $('model-menu');
  const cur = resolveActive(state.providers, state.active);
  const total = state.providers.reduce((n, p) => n + p.models.length, 0);
  const list = h('div', { class: 'models' });
  const draw = (filter) => {
    const items = [];
    for (const p of state.providers) {
      const inUse = (m) => cur?.provider.id === p.id && cur.modelId === m;
      const match = filter ? p.models.filter((m) => matchesModel(m, filter)) : p.models;
      if (!match.length) continue;
      // In a long list, the model in use comes first so it is never out of sight.
      const ordered = match.length >= MENU_SEARCH_FROM ? [...match.filter(inUse), ...match.filter((m) => !inUse(m))] : match;
      items.push(h('div', { class: 'group-name' }, providerMark(p), p.name));
      for (const m of ordered) {
        const sees = readsPictures({ ...p, modelId: m });
        const hint = [modelHint(m) || m, sees ? 'reads pictures' : ''].filter(Boolean).join(' · ');
        items.push(
          h(
            'button',
            {
              type: 'button',
              role: 'menuitem',
              class: inUse(m) ? 'current' : '',
              'aria-current': inUse(m) ? 'true' : null,
              'data-model': m,
              title: hint,
              onclick: () => {
                closeMenus();
                store.set({ activeModel: { providerId: p.id, modelId: m } });
              },
            },
            h('span', { text: modelLabel(m) }),
            sees ? icon('eye', 'small vision') : null,
            icon('check', 'small'),
          ),
        );
      }
    }
    if (!items.length) items.push(h('div', { class: 'menuhint', text: 'No model matches that.' }));
    list.replaceChildren(...items);
  };
  draw('');
  const search =
    total >= MENU_SEARCH_FROM
      ? h('input', { id: 'model-search', type: 'search', placeholder: `Search ${total} models`, spellcheck: 'false', 'aria-label': 'Search models', oninput: (e) => draw(e.target.value.trim().toLowerCase()) })
      : null;
  menu.replaceChildren(
    ...[
      search,
      list,
      h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          class: 'manage',
          onclick: () => {
            closeMenus();
            openSettings(false);
          },
        },
        icon('settings', 'small'),
        h('span', { text: 'Add or change providers' }),
      ),
    ].filter(Boolean),
  );
  // Progressive fallback for browsers without CSS anchor positioning.
  if (!supportsAnchor) menu.style.bottom = window.innerHeight - $('model').getBoundingClientRect().top + 6 + 'px';
  return search;
}

// One line about a provider: the model in use if it is this one's, and how many it offers.
function providerSummary(p, cur) {
  if (!p.models.length) return 'No models yet. Press Edit to get its list.';
  const using = cur?.provider.id === p.id ? `Using ${modelLabel(cur.modelId)}` : '';
  const offers = p.models.length <= 3 ? p.models.map(modelLabel).join(', ') : plural(p.models.length, 'model');
  return using ? (p.models.length === 1 ? using : `${using} · ${plural(p.models.length, 'model')} to choose from`) : offers;
}

export function renderProviders() {
  if (pf().dataset.id && !state.providers.some((p) => p.id === pf().dataset.id)) closeProviderForm();
  const cur = resolveActive(state.providers, state.active);
  $('providers-list').replaceChildren(
    ...state.providers.map((p) =>
      h(
        'div',
        { class: 'row provider' },
        providerMark(p),
        h(
          'div',
          { class: 'main' },
          h('div', { class: 'title', text: p.name }),
          h('div', { class: 'sub', text: providerSummary(p, cur) }),
        ),
        cur?.provider.id === p.id ? h('span', { class: 'badge', text: 'in use' }) : null,
        h('div', { class: 'provider-actions' },
          h('button', { type: 'button', class: 'ghost', text: 'Edit', 'aria-label': `Edit ${p.name}`, onclick: () => openProviderForm(p) }),
          p.auth === 'openrouter' && h('a', { class: 'link', text: 'Manage keys', href: 'https://openrouter.ai/settings/keys', target: '_blank', rel: 'noopener noreferrer' }),
          h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove ${p.name}`, onclick: () => {
            if (pf().dataset.id === p.id) closeProviderForm();
            store.set({ providers: state.providers.filter((x) => x.id !== p.id) });
          } }),
        ),
      ),
    ),
  );
  if (!state.providers.length) $('provider-ready').hidden = true;
}

// The provider being added or edited. `models` is every model it offers;
// `start` is the one harness203 will use first.
const draft = { models: [], start: '', startWas: '', picked: false, asking: 0, needsKey: false };
const pf = () => $('provider-form');
const pfield = (name) => pf().elements[name];

function renderDraftModels() {
  const list = $('provider-models');
  const search = $('model-filter');
  search.hidden = draft.models.length < MENU_SEARCH_FROM;
  if (search.hidden) search.value = '';
  const filter = search.value.trim().toLowerCase();
  const visible = filter ? draft.models.filter((id) => matchesModel(id, filter)) : draft.models;
  $('model-empty').hidden = !filter || visible.length > 0;
  list.replaceChildren(...visible.map((id) =>
    h('label', { title: modelHint(id) || id },
      h('input', { type: 'radio', name: 'startingModel', value: id, checked: id === draft.start }),
      h('span', { text: modelLabel(id) }),
    ),
  ));
  list.scrollTop = 0;
  const selected = list.querySelector(':checked')?.parentElement;
  if (selected) list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
}

function modelsStatus(text, kind) {
  $('ollama-command').hidden = true;
  const el = $('models-status');
  el.className = 'test' + (kind ? ' ' + kind : '');
  el.textContent = text;
}

let pendingLogin;

function stopLogin() {
  pendingLogin?.abort();
  pendingLogin = null;
  $('router-status').textContent = '';
  $('router-login').disabled = $('router-manual').disabled = false;
  $('router-login').textContent = draft.signedIn ? 'Reconnect with OpenRouter' : 'Connect with OpenRouter';
}

function showManualFields(show) {
  $('router-manual').setAttribute('aria-expanded', String(show));
  $('router-manual').textContent = show ? 'Hide manual setup' : 'Use an API key instead';
  $('key-row').hidden = !show || draft.signedIn;
  $('provider-advanced').hidden = !show || draft.signedIn;
  pf().querySelector('.field').hidden = !show;
  pf().querySelector('[type=submit]').hidden = $('provider-try').hidden = !show;
}

async function saveProvider(p, start, activate) {
  const editing = !!pf().dataset.id;
  const providers = editing ? state.providers.map((x) => x.id === p.id ? p : x) : [...state.providers, p];
  const patch = { providers };
  if (!editing || activate) patch.activeModel = { providerId: p.id, modelId: start };
  await store.set(patch);
  closeProviderForm();
  $('provider-ready-text').textContent = `Ready with ${modelLabel(start)}.`;
  $('provider-ready').hidden = false;
  if (!editing && inView('settings')) $('provider-go-chat').focus();
}

async function loginRouter() {
  if (pendingLogin) return;
  const restoreFields = !pf().querySelector('.field').hidden;
  const request = new AbortController();
  pendingLogin = request;
  // Chrome owns its window. Leaving Settings must discard a late callback.
  $('settings-view').addEventListener('viewleave', () => {
    stopLogin();
    showManualFields(restoreFields);
  }, { once: true, signal: request.signal });
  const login = $('router-login');
  login.disabled = $('router-manual').disabled = true;
  login.textContent = 'Connecting to OpenRouter…';
  $('router-status').textContent = '';
  showManualFields(false);
  $('provider-test').textContent = '';
  draft.asking++;
  try {
    const provider = await connectOpenRouter(request.signal);
    if (request.signal.aborted || !inView('settings')) return;
    const start = provider.models.includes(draft.start) ? draft.start : provider.models[0];
    await saveProvider({ ...provider, id: pf().dataset.id || uid() }, start, true);
  } catch {
    if (request.signal.aborted) return;
    stopLogin();
    showManualFields(restoreFields);
    $('router-status').textContent = pf().dataset.id
      ? 'Sign-in didn’t finish. Your existing key is unchanged.'
      : 'OpenRouter didn’t connect. Try again or use an API key.';
  }
}

// OpenRouter Auto works even when the optional catalog is down. Other
// first-time key providers must return a model list before they can be saved.
function initialModels(p) {
  if (pf().closest('.first-connect') && p?.needsKey && p !== OPENROUTER) return [];
  return [...(p?.models ?? [])];
}

function fillProviderForm(p, preset) {
  const source = presetFor(p);
  const fixed = source?.fixedEndpoint;
  draft.signedIn = p.auth === 'openrouter' && p.baseUrl === OPENROUTER.baseUrl;
  const local = localServerFor(p);
  draft.local = !!local;
  draft.localName = local?.name;
  $('local-choice').hidden = !local || !preset;
  if (local) $('local-server').value = local.baseUrl;
  const help = $('provider-help');
  help.replaceChildren();
  if (local) {
    help.textContent = 'Start the server and load a model that supports tools. Cloud models can still send data off this device.';
  } else if (preset && p.key === 'custom') {
    help.textContent = 'Enter the API address from your provider. Questions and page content go to that address.';
  } else if (source?.keyUrl && source !== OPENROUTER && (preset || fixed)) {
    help.append(h('a', { href: source.keyUrl, target: '_blank', rel: 'noopener noreferrer', text: source.keyLabel ?? 'Get an ' + source.name + ' API key' }),
      '. Chrome stores it locally. ', source.keyNote ?? 'API usage is billed separately from a chat subscription.');
  }
  stopLogin();
  const router = p.baseUrl === OPENROUTER.baseUrl && p.api === OPENROUTER.api;
  $('router-connect').hidden = !router;
  $('router-manual').hidden = !preset;
  $('router-intro').textContent = preset ? 'Start with Auto and let OpenRouter pick a model for each request.' : 'Choose a model below or sign in to replace your key.';
  showManualFields(!router || !preset);
  pfield('name').value = p.name ?? '';
  pfield('api').replaceChildren(...Object.entries(fixed ? { [source.api]: source.label } : APIS)
    .map(([id, label]) => h('option', { value: id, text: label })));
  pfield('api').value = p.api ?? 'openai-completions';
  pfield('baseUrl').value = p.baseUrl ?? '';
  pfield('apiKey').value = draft.signedIn ? '' : p.apiKey ?? '';
  pfield('apiKey').type = 'password';
  const kt = $('key-toggle');
  if (kt) {
    kt.textContent = 'Show';
    kt.setAttribute('aria-label', 'Show API key');
    kt.setAttribute('aria-pressed', 'false');
  }
  pfield('apiKey').placeholder = preset ? p.keyHint : 'Leave empty if none is needed';
  $('model-filter').value = '';
  const custom = !local && !source;
  const advanced = $('provider-advanced');
  if (fixed) advanced.hidden = true;
  advanced.open = custom;
  advanced.querySelector('summary').textContent = custom ? 'Endpoint settings' : 'Advanced';
  const address = pfield('baseUrl').closest('label');
  if (draft.local) pf().insertBefore(address, $('key-row'));
  else advanced.insertBefore(address, pfield('api').closest('label'));
  // Show the server address before asking for credentials on a custom connection.
  pf().insertBefore(advanced, custom ? $('key-row') : pf().querySelector('.actions'));
  draft.models = initialModels(p);
  draft.sees = p.sees ?? null;
  draft.needsKey = !!source?.needsKey && (preset || !!fixed);
  draft.asking++; // an answer still on its way belongs to the form as it was
  // An existing provider keeps the model in use; a new one starts on the provider's usual choice.
  const inUse = !preset && state.active?.providerId === p.id && draft.models.includes(state.active.modelId) ? state.active.modelId : '';
  draft.start = inUse || pickStart(p, draft.models);
  draft.startWas = preset ? '' : draft.start;
  draft.picked = !!inUse;
  renderDraftModels();
  $('provider-test').textContent = '';
  const ready = p.baseUrl && (p.apiKey || (preset ? !p.needsKey : true));
  modelsStatus(ready ? '' : draft.needsKey ? 'Paste your key to load models.' : 'Enter the server address to load models.');
  if (ready && (!local || !preset)) loadModelList();
  if (local && preset) modelsStatus('Choose a server, then select Find models.');
  $('models-find').textContent = local && preset ? 'Find models' : 'Refresh';
}

function openProviderForm(existing, first = false) {
  $('settings-view').classList.toggle('first-connect', first);
  pf().querySelector('[type=submit]').textContent = first ? 'Save model' : 'Save';
  $('preset-row').hidden = !!existing;
  $('provider-edit-title').hidden = !existing;
  if (existing) $('provider-edit-title').replaceChildren(providerMark(existing), existing.name);
  pf().dataset.id = existing?.id ?? '';
  pf().hidden = false;
  $('add-provider').hidden = true;
  $('provider-ready').hidden = true;
  const initial = state.providers.length ? PROVIDER_PRESETS[0] : OPENROUTER;
  pfield('preset').value = initial.key;
  fillProviderForm(existing ?? initial, !existing);
  if (first) {
    $('settings-view').scrollTop = 0;
    $('provider-options').querySelector(':checked')?.focus({ preventScroll: true });
    return;
  }
  (existing ? $('models-find') : initial === OPENROUTER ? $('router-login') : pfield('apiKey')).focus();
}

function closeProviderForm() {
  stopLogin();
  draft.asking++;
  pfield('apiKey').value = '';
  pf().dataset.id = '';
  $('settings-view').classList.remove('first-connect');
  pf().hidden = true;
  $('add-provider').hidden = false;
}

function readProviderForm() {
  if (draft.signedIn) {
    const saved = state.providers.find((p) => p.id === pf().dataset.id);
    if (!saved || saved.auth !== 'openrouter' || saved.baseUrl !== OPENROUTER.baseUrl) throw new Error('Reopen this provider.');
    return { ...saved, models: [...draft.models], sees: draft.sees };
  }
  const v = (name) => pfield(name).value.trim();
  return { id: pf().dataset.id || uid(), name: v('name') || hostOf(v('baseUrl')) || 'Provider', api: v('api'), baseUrl: v('baseUrl'), apiKey: v('apiKey'), models: [...draft.models], ...(draft.sees ? { sees: [...draft.sees] } : {}) };
}

// The model the form will start on: the chosen one, as long as the provider still has it.
const draftStart = () => (draft.models.includes(draft.start) ? draft.start : draft.models[0] ?? '');

// Ask the provider for every model it offers. Runs by itself when the key or
// address is entered, so nobody has to press a button or know a model's name.
function loadModelList() {
  if (draft.loading?.turn === draft.asking) return draft.loading.promise;
  const turn = ++draft.asking;
  $('provider-test').textContent = '';
  const promise = fetchCatalog(turn).finally(() => {
    if (draft.loading?.turn === turn) draft.loading = null;
  });
  draft.loading = { turn, promise };
  return promise;
}

async function fetchCatalog(turn) {
  const p = readProviderForm();
  if (!p.baseUrl) return modelsStatus('Enter the server address first.', 'bad');
  if (draft.needsKey && !p.apiKey) return modelsStatus('Paste your key to load models.');
  if (pf().closest('.first-connect') && draft.needsKey) {
    draft.models = initialModels(presetFor(p));
    renderDraftModels();
  }
  modelsStatus('Getting the list of models…');
  let found;
  let sees;
  try {
    ({ ids: found, sees } = await listModels(p));
  } catch (e) {
    if (turn !== draft.asking) return;
    if (draft.needsKey && presetFor(p) === OPENROUTER && /^40[13]\b/.test(e.message)) {
      draft.models = [];
      renderDraftModels();
    }
    const server = localServerFor(p);
    if ((draft.local || server) && /^401\b/.test(e.message)) {
      modelsStatus(p.apiKey ? 'The server rejected the API key. Check the key above and try again.' : 'Enter the server’s API key above and try again.', 'bad');
    } else if ((draft.local || server) && /^403\b/.test(e.message)) {
      if (server?.key !== 'ollama') return modelsStatus('Check the server’s access settings. If it requires an API key, enter it above.', 'bad');
      modelsStatus('Quit Ollama, restart it with this command and try again.', 'bad');
      const command = $('ollama-command');
      command.hidden = false;
      command.textContent = 'OLLAMA_ORIGINS="chrome-extension://' + chrome.runtime.id + '" ollama serve';
    } else modelsStatus(explain(String(e?.message || e), p), 'bad');
    return;
  }
  if (turn !== draft.asking) return; // the form has moved on since this was asked
  if (!found.length) return modelsStatus(draft.local ? 'Load a model in ' + p.name + ', then try again.' : 'No models returned. Check access and refresh.', 'bad');
  draft.models = found;
  draft.sees = sees ?? null;
  if (!draft.picked || !draft.models.includes(draft.start)) {
    draft.start = pickStart(p, draft.models);
    draft.picked = false;
  }
  if (draft.start && !draft.models.includes(draft.start)) draft.models.unshift(draft.start);
  const n = draft.models.length;
  modelsStatus(`Found ${plural(n, 'model')}.`, 'ok');
  renderDraftModels();
}

export function openSettings(addProvider) {
  showView('settings');
  if (addProvider && pf().hidden) openProviderForm(null, !state.providers.length);
}

export function wireProviders() {
  $('settings-view').addEventListener('viewleave', () => {
    if (pf().closest('.first-connect')) closeProviderForm();
  });
  let modelSearch = null;
  $('model-menu').addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    $('slash-menu').hidden = true;
    $('slash-btn')?.setAttribute('aria-expanded', 'false');
    if (!state.providers.length) {
      e.preventDefault();
      openSettings(true);
      return;
    }
    modelSearch = populateModelMenu();
  });
  $('model-menu').addEventListener('toggle', (e) => {
    const open = e.newState === 'open';
    $('model').setAttribute('aria-expanded', String(open));
    if (open) (modelSearch ?? $('model-menu').querySelector('button.current, button'))?.focus();
  });
  $('model-menu').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const btns = [...$('model-menu').querySelectorAll('button')];
    if (!btns.length) return;
    const i = btns.indexOf(document.activeElement);
    const next = i < 0 ? (e.key === 'ArrowDown' ? 0 : btns.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length;
    e.preventDefault();
    btns[next].focus();
  });

  $('key-toggle')?.addEventListener('click', () => {
    const input = pfield('apiKey');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    const btn = $('key-toggle');
    btn.textContent = showing ? 'Show' : 'Hide';
    btn.setAttribute('aria-label', showing ? 'Show API key' : 'Hide API key');
    btn.setAttribute('aria-pressed', String(!showing));
    input.focus();
  });
  $('provider-go-chat')?.addEventListener('click', () => {
    $('provider-ready').hidden = true;
    showView('chat');
  });

  $('router-login').addEventListener('click', loginRouter);
  $('router-manual').addEventListener('click', () => {
    const show = $('key-row').hidden;
    showManualFields(show);
    $('provider-test').textContent = '';
    if (show) pfield('apiKey').focus();
  });
  $('add-provider').addEventListener('click', () => openProviderForm(null));
  const choices = [OPENROUTER, ...PROVIDER_PRESETS.filter((p) => p !== OPENROUTER)];
  $('provider-options').replaceChildren(...choices.map(providerOption));
  $('doc-providers').replaceChildren(...choices.map(providerGuide));
  $('local-server').replaceChildren(
    ...LOCAL_SERVERS.map(({ name, baseUrl }) => h('option', { value: baseUrl, text: name })),
    h('option', { value: '', text: 'Other address', disabled: true }),
  );
  $('local-server').addEventListener('change', () => {
    const choice = LOCAL_SERVERS.find((server) => server.baseUrl === $('local-server').value);
    fillProviderForm({ ...PROVIDER_PRESETS.find((p) => p.key === 'ollama'), ...choice }, true);
    loadModelList();
  });
  $('provider-models').addEventListener('change', (e) => {
    draft.start = e.target.value;
    draft.picked = true;
    if ($('model-filter').value) {
      $('model-filter').value = '';
      renderDraftModels();
      $('provider-models').querySelector(':checked').focus({ preventScroll: true });
    }
  });
  $('model-filter').addEventListener('input', renderDraftModels);
  $('model-filter').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    $('provider-models').querySelector('input')?.click();
  });
  $('models-find').addEventListener('click', loadModelList);
  // Invalidate the old catalog immediately, but never send a key to a partially typed address.
  const clearCatalog = () => {
    draft.asking++;
    $('provider-test').textContent = '';
    const preset = presetFor({ api: pfield('api').value, baseUrl: pfield('baseUrl').value.trim() });
    draft.models = initialModels(preset);
    draft.sees = null;
    draft.start = pickStart(preset ?? {}, draft.models);
    draft.picked = false;
    renderDraftModels();
    modelsStatus(pfield('baseUrl').value.trim() ? 'Waiting for model list…' : 'Enter the server address to load models.');
  };
  for (const name of ['baseUrl', 'api']) {
    pfield(name).addEventListener('input', () => {
      if (draft.local) {
        // Keep a user-supplied name, but never carry a key to another server.
        const server = localServerFor({ api: pfield('api').value, baseUrl: pfield('baseUrl').value });
        $('local-server').value = server?.baseUrl ?? '';
        const label = pfield('name');
        if (!label.value || label.value === draft.localName) label.value = server?.name ?? '';
        draft.localName = server?.name;
        pfield('apiKey').value = '';
      }
      clearCatalog();
    });
    pfield(name).addEventListener('change', loadModelList);
  }
  pfield('apiKey').addEventListener('input', (event) => {
    clearCatalog();
    // A paste is complete. For typed keys, wait for change instead of sending fragments.
    if (event.inputType === 'insertFromPaste' && pfield('baseUrl').value.trim()) loadModelList();
  });
  pfield('apiKey').addEventListener('change', () => {
    if (pfield('baseUrl').value.trim()) loadModelList();
  });
  $('provider-cancel').addEventListener('click', closeProviderForm);
  pf().addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pendingLogin || pf().querySelector('[type=submit]').hidden) return;
    const out = $('provider-test');
    out.className = 'test';
    out.textContent = '';
    if (draft.needsKey && !pfield('apiKey').value.trim()) {
      out.className = 'test bad';
      out.textContent = 'Paste your key first. It is what lets Harness203 use this provider.';
      pfield('apiKey').focus();
      return;
    }
    const saveBtn = pf().querySelector('button[type="submit"]');
    if (saveBtn) saveBtn.disabled = true;
    try {
      if ((!draft.models.length || draft.loading?.turn === draft.asking) && pfield('baseUrl').value.trim()) {
        const loading = loadModelList();
        const turn = draft.asking;
        await loading;
        if (turn !== draft.asking) return;
      }
      const p = readProviderForm();
      if (!p.models.length) {
        out.className = 'test bad';
        out.textContent = 'This provider needs at least one model. Check the key or address and refresh.';
        return;
      }
      const start = draftStart();
      await saveProvider(p, start, start !== draft.startWas);
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });
  $('provider-try').addEventListener('click', async () => {
    const p = readProviderForm();
    const turn = draft.asking;
    const out = $('provider-test');
    out.className = 'test';
    if (!p.models.length) {
      out.classList.add('bad');
      out.textContent = 'There is no model to test yet. Enter the key or address above so the list can load.';
      return;
    }
    const btn = $('provider-try');
    btn.disabled = true;
    const profile = { name: p.name, api: p.api, baseUrl: p.baseUrl, apiKey: p.apiKey, modelId: draftStart() };
    out.textContent = `Calling ${modelLabel(profile.modelId)}…`;
    try {
      const reply = await testProfile(profile);
      if (turn !== draft.asking) return;
      out.textContent = `It answered: ${reply}`;
      out.classList.add('ok');
    } catch (err) {
      if (turn !== draft.asking) return;
      out.textContent = explain(String(err?.message || err), profile);
      out.classList.add('bad');
    } finally {
      btn.disabled = false;
    }
  });
}

onView('settings', renderProviders);
