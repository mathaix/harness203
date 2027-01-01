// Choosing a model, and the providers they come from.
import { composing, $, h, icon, plural, uid } from './dom.js';
import { APPLE, checkApple } from './apple-model.js';
import { requestCompanionAccess } from './grants.js';
import { CHROME, availability, nanoStatus, prepareChromeModel } from './chrome-model.js';
import { APIS, testProfile } from './engine.js';
import { disconnect } from './chatgpt-auth.js';
import { planForm, usageLink } from './chatgpt-ui.js';
import { checkModelUrl } from './destinations.js';
import { CHATGPT, LOCAL_SERVERS, OPENROUTER, PROVIDER_PRESETS, connectOpenRouter, listModels, localServerFor, modelHint, modelLabel, pickStart, resolveActive } from './providers.js';
import { SEARCH_FROM, labelFor, matchingModels, modelPicker, publisherFilter } from './model-picker.js';
import { latestModels } from './model-releases.js';
import { explain, modelProfile, state } from './state.js';
import { store } from './store.js';
import { hostOf } from './urls.js';
import { closeMenus, inView, onView, showView, wireMenu } from './views.js';

// A saved name is editable. Only show a brand for its own endpoint.
const presetFor = (provider) => PROVIDER_PRESETS.find((p) => p.baseUrl && p.baseUrl === provider.baseUrl && p.api === provider.api);

function providerMark(provider) {
  const match = presetFor(provider);
  if (!match) return icon('plug', 'provider-mark');
  if (match === APPLE) return icon('laptop', 'provider-mark');
  if (match === CHROME) return icon('tab', 'provider-mark');
  return h('span', { class: 'provider-mark ' + (match === CHATGPT ? 'openai' : match.key), 'aria-hidden': 'true' });
}

function providerOption(p) {
  const method = { apple: 'Built into macOS', chrome: 'Built into Chrome', chatgpt: 'Sign in', openrouter: 'Sign in or key', custom: 'Local or hosted' }[p.key] ?? 'API key';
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
    apple: 'On this Mac with the Apple helper',
    chrome: 'Built into Chrome',
    chatgpt: 'Sign in with OpenAI',
    openrouter: 'Sign in or paste a key',
    gemini: 'Google AI Studio key',
    custom: 'Ollama, LM Studio, llama.cpp or a custom URL',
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

const activeChoice = (p, modelId) => ({ providerId: p.id, modelId, ...((p.api === CHROME.api || p.api === APPLE.api) && { builtin: true }), ...(p.auth === 'chatgpt' && { plan: true }) });

export function renderModel() {
  const cur = resolveActive(state.providers, state.active);
  if (import.meta.cloudEnabled) {
    document.body.classList.toggle('model-needed', !cur);
    const settings = $('nav-settings'), label = cur ? 'Settings' : 'Model';
    settings.querySelector('span').textContent = label;
    settings.setAttribute('aria-label', label);
    settings.title = cur ? 'Settings — Providers, permissions, memory and extras' : 'Connect a model';
    const nav = settings.parentElement, account = $('nav-account');
    if (account && cur && nav.firstElementChild !== account) nav.prepend(account);
    if (account && !cur && nav.lastElementChild !== account) nav.append(account);
  }
  const plan = cur?.provider.auth === 'chatgpt';
  const label = cur ? labelFor(cur.provider, cur.modelId) : 'Add a model';
  $('model-name').textContent = plan ? (cur.provider.slot ? label : 'Reconnect') + ' · ' + cur.provider.name : label;
  $('model').title = cur ? `${cur.provider.name} · ${modelLabel(cur.modelId)}. ${modelHint(cur.modelId) ? modelHint(cur.modelId) + '. ' : ''}Press to switch.` : 'Add a provider to choose a model';
}

function chooseModel(p, id) {
  closeMenus();
  checking?.abort();
  $('provider-ready').hidden = true;
  store.set({ activeModel: activeChoice(p, id) });
}

const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports('position-area', 'block-start');

function populateModelMenu() {
  const menu = $('model-menu');
  const cur = resolveActive(state.providers, state.active);
  const available = state.providers.filter(p => p.auth !== 'chatgpt' || p.slot);
  const picker = modelPicker(available, cur, providerMark, chooseModel, true);
  menu.replaceChildren(picker,
    h('button', { type: 'button', class: 'manage', onclick: () => {
      closeMenus();
      openSettings(false);
    } }, icon('settings', 'small'), 'Add or change providers'),
  );
  // Progressive fallback for browsers without CSS anchor positioning.
  if (!supportsAnchor) menu.style.bottom = window.innerHeight - $('model').getBoundingClientRect().top + 6 + 'px';
  return picker.querySelector('input');
}

// Show the selected model or how many choices this provider offers.
function providerSummary(p, cur) {
  if (p.auth === 'chatgpt' && !p.slot) return 'Reconnect to use your ChatGPT subscription.';
  if (!p.models.length) return 'No models yet. Press Edit to get its list.';
  return cur?.provider.id === p.id ? labelFor(p, cur.modelId) : plural(latestModels(p.models).length, 'model');
}

function closePicker() {
  const button = $('providers-list').querySelector('.choose-model[aria-expanded="true"]');
  button?.setAttribute('aria-expanded', 'false');
  $('providers-list').querySelector('.model-picker')?.remove();
}

function chooseButton(p, cur) {
  if (!p.models.length || (p.auth === 'chatgpt' && !p.slot)) return null;
  const button = h('button', {
    type: 'button', class: 'choose-model', 'aria-expanded': 'false', 'aria-label': 'Choose model for ' + p.name,
    onclick: () => {
      const open = button.getAttribute('aria-expanded') === 'true';
      closePicker();
      if (open) return;
      const picker = modelPicker([p], cur, providerMark, (provider, id) => {
        button.focus({ preventScroll: true });
        closePicker();
        chooseModel(provider, id);
      }, false);
      button.setAttribute('aria-expanded', 'true');
      button.closest('.provider-actions').after(picker);
      picker.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        closePicker();
        button.focus();
      });
      picker.scrollIntoView({ block: 'nearest' });
      picker.querySelector('input, button.current, button')?.focus({ preventScroll: true });
    },
  }, 'Choose model', icon('chevron', 'small'));
  return button;
}

export function renderProviders() {
  if ($('model-menu').matches(':popover-open')) $('model-menu').hidePopover();
  // A sign-out or reconnect in a different tab invalidates this turn too.
  const slot = state.conn?.profile.planId;
  if (slot && !state.providers.some(p => p.slot === slot)) {
    state.runController?.abort();
    state.agent?.abort();
    state.conn = null;
  }
  if (pf().dataset.id && !state.providers.some((p) => p.id === pf().dataset.id)) closeProviderForm();
  const cur = resolveActive(state.providers, state.active);
  const focused = document.activeElement?.closest('.choose-model')?.closest('.row')?.dataset.provider;
  $('providers-list').replaceChildren(
    ...state.providers.map((p) =>
      h(
        'div',
        { class: 'row provider', 'data-provider': p.id },
        providerMark(p),
        h(
          'div',
          { class: 'main' },
          h('div', { class: 'title', text: p.name }),
          cur?.provider.id === p.id && (p.auth !== 'chatgpt' || p.slot) && h('span', { class: 'active-provider' }, icon('check', 'small'), 'In use'),
          h('div', { class: 'sub', text: providerSummary(p, cur) }),
        ),
        h('div', { class: 'provider-actions' },
          chooseButton(p, cur),
          h('button', { type: 'button', class: 'ghost', text: 'Edit', 'aria-label': `Edit ${p.name}`, onclick: () => openProviderForm(p) }),
          import.meta.chatGPT && p.auth === 'chatgpt' && p.slot && h('button', { type: 'button', class: 'ghost danger', text: 'Sign out', onclick: async () => {
            closeProviderForm();
            $('provider-ready').hidden = true;
            try {
              const done = await disconnect(p);
              if (!done) $('providers-list').append(h('div', { role: 'status' }, 'Signed out locally. Check access in ChatGPT. ', usageLink()));
            } catch {
              $('providers-list').append(h('div', { role: 'status', text: 'Could not sign out. Check the Mac companion and Keychain, then try again.' }));
            }
          } }),
          !(p.auth === 'chatgpt' && p.slot) && h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove ${p.name}`, onclick: () => {
            if (pf().dataset.id === p.id) closeProviderForm();
            store.set({ providers: state.providers.filter((x) => x.id !== p.id) });
          } }),
        ),
      ),
    ),
  );
  if (focused) {
    const row = [...$('providers-list').children].find(row => row.dataset.provider === focused);
    row?.querySelector('.choose-model')?.focus({ preventScroll: true });
  }
  if (!state.providers.length) $('provider-ready').hidden = true;
}

// The provider being added or edited. `models` is every model it offers;
// `start` is the one harness203 will use first.
const draft = { models: [], start: '', startWas: '', picked: false, asking: 0, needsKey: false };
const pf = () => $('provider-form');
const pfield = (name) => pf().elements[name];

function renderDraftModels(event) {
  const list = $('provider-models');
  const search = $('model-filter');
  const models = latestModels(draft.models);
  search.hidden = models.length < SEARCH_FROM;
  if (search.hidden) search.value = '';
  const filter = search.value.trim().toLowerCase();
  const provider = { models, name: pfield('name').value, baseUrl: pfield('baseUrl').value.trim(), api: pfield('api').value };
  let publisher = pf().querySelector('.publisher');
  if (!event) {
    publisher?.remove();
    publisher = publisherFilter(provider, renderDraftModels);
    if (publisher) search.after(publisher);
  }
  const visible = matchingModels(provider, filter, publisher?.value);
  $('model-empty').hidden = !draft.models.length || visible.length > 0;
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

// Only test the selected model when adding a provider. Chat can start
// immediately, even if the check is slow or the model refuses tools.
let checking;
function checkSavedModel(provider, modelId, pending) {
  const notice = $('provider-ready');
  const text = $('provider-ready-text');
  const label = labelFor(provider, modelId);
  const controller = new AbortController();
  checking = controller;
  $('settings-view').addEventListener('viewleave', () => controller.abort(), { once: true, signal: controller.signal });
  notice.classList.remove('ok');
  text.textContent = `Checking ${label}…`;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
  const check = pending ?? testProfile(modelProfile(provider, modelId), signal);
  check.then(() => {
    if (controller.signal.aborted) return;
    ready(provider, modelId);
  }, () => {
    if (!controller.signal.aborted) text.textContent = `${label} saved. Couldn’t verify tool support. Try a chat or choose another model.`;
  }).finally(() => controller.abort());
}

function ready(p, start) {
  $('provider-ready').classList.add('ok');
  $('provider-ready-text').textContent = `Ready with ${labelFor(p, start)}.`;
  if (p.auth === 'chatgpt') $('provider-ready-text').append(' Requests use your ChatGPT subscription. ', usageLink());
}

async function saveProvider(p, start, activate) {
  const editing = !!pf().dataset.id;
  const providers = editing ? state.providers.map((x) => x.id === p.id ? p : x) : [...state.providers, p];
  const patch = { providers };
  if (!editing || activate) patch.activeModel = activeChoice(p, start);
  await store.set(patch);
  const checked = draft.checked;
  const pending = checked?.model === start && checked.turn === draft.asking && checked.id === p.id
    ? checked.pending : null;
  closeProviderForm();
  if (!editing && inView('settings')) checkSavedModel(p, start, pending);
  else ready(p, start);
  $('provider-ready').hidden = false;
  if (p.auth === 'chatgpt') {
    $('settings-view').scrollTop = 0;
  }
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
    const start = provider.models.includes(draft.start) ? draft.start : latestModels(provider.models)[0];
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

function appleSetup(help) {
  showManualFields(false);
  const status = h('div', { role: 'status', text: 'Requires Apple silicon, macOS 26 and the Harness203 Apple helper. Prompts run on this Mac.' });
  const action = h('button', { type: 'button', class: 'primary', text: 'Use Apple Intelligence' });
  const controller = new AbortController();
  const { signal } = controller;
  pendingLogin = controller;
  $('settings-view').addEventListener('viewleave', () => {
    if (pendingLogin === controller) closeProviderForm();
  }, { once: true, signal });
  help.append(h('div', { class: 'chrome-setup' }, status, action));
  action.onclick = async () => {
    action.disabled = true;
    status.textContent = 'Checking Apple Intelligence…';
    try {
      const allowed = await requestCompanionAccess().catch(() => false);
      if (signal.aborted) return;
      if (!allowed) throw Error('Allow Chrome to connect to the Apple helper to use this model.');
      await checkApple(signal);
      if (!signal.aborted) await saveBuiltinProvider(APPLE);
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = error.message;
      action.disabled = false;
    }
  };
}

function chromeSetup(help) {
  showManualFields(false);
  const status = h('div', { role: 'status', text: 'Checking Chrome…' });
  const action = h('button', { type: 'button', class: 'primary', hidden: true });
  const controller = new AbortController();
  const { signal } = controller;
  pendingLogin = controller;
  $('settings-view').addEventListener('viewleave', () => {
    if (pendingLogin === controller) closeProviderForm();
  }, { once: true, signal });
  help.append(h('div', { class: 'chrome-setup' }, status, action));
  async function check() {
    action.hidden = true;
    const statusCode = await availability();
    if (signal.aborted) return;
    if (statusCode === 'available') {
      status.textContent = 'Run Gemini Nano in Chrome on this device. No API key needed.';
      action.textContent = 'Use Gemini Nano';
    } else if (statusCode === 'downloadable' || statusCode === 'downloading') {
      status.textContent = statusCode === 'downloading' ? 'Chrome is downloading Gemini Nano.' : 'Chrome needs to download Gemini Nano before it can run on this device.';
      action.textContent = statusCode === 'downloadable' ? 'Download Gemini Nano' : 'Continue download';
    } else {
      status.textContent = nanoStatus(statusCode);
      action.textContent = 'Check again';
    }
    action.hidden = false;
    action.onclick = async () => {
      if (signal.aborted) return;
      if (!['available', 'downloadable', 'downloading'].includes(statusCode)) return check();
      action.disabled = true;
      try {
        if (statusCode !== 'available') {
          status.textContent = 'Preparing Gemini Nano…';
          await prepareChromeModel(signal, percent => { status.textContent = `Downloading Gemini Nano… ${percent}%`; });
        }
        if (signal.aborted) return;
        await saveBuiltinProvider(CHROME);
      } catch {
        if (signal.aborted) return;
        status.textContent = 'Chrome couldn’t prepare Gemini Nano. Check your connection and available disk space.';
        action.textContent = 'Check again';
        action.onclick = check;
        action.disabled = false;
      }
    };
  }
  void check();
}

async function saveBuiltinProvider({ name, api, baseUrl, models }) {
  const existing = state.providers.find(p => p.api === api);
  if (existing) pf().dataset.id = existing.id;
  await saveProvider({ id: existing?.id ?? draft.providerId, name, api, baseUrl, models, sees: [] }, models[0], true);
}

function fillProviderForm(p, preset) {
  const source = presetFor(p);
  const fixed = source?.fixedEndpoint;
  draft.signedIn = p.auth === 'openrouter' && p.baseUrl === OPENROUTER.baseUrl;
  const local = localServerFor(p);
  draft.compatible = !!local || (!source && p.api === 'openai-completions');
  draft.localName = local?.name;
  $('local-choice').hidden = !draft.compatible || !preset;
  $('local-server').value = local?.baseUrl ?? '';
  const help = $('provider-help');
  help.replaceChildren();
  if (local) {
    help.textContent = 'Start the server and load a model that supports tools. Cloud models can still send data off this device.';
  } else if (preset && p.key === 'custom') {
    help.textContent = 'Choose a local server or enter its API URL. Questions and page content go to that address.';
  } else if (source?.keyUrl && source !== OPENROUTER && (preset || fixed)) {
    help.append(h('a', { href: source.keyUrl, target: '_blank', rel: 'noopener noreferrer', text: source.keyLabel ?? 'Get an ' + source.name + ' API key' }),
      '. Chrome stores it locally. ', source.keyNote ?? 'API usage is billed separately from a chat subscription.');
  }
  stopLogin();
  const router = p.baseUrl === OPENROUTER.baseUrl && p.api === OPENROUTER.api;
  $('router-connect').hidden = !router;
  if (router && !preset) help.append(h('a', { class: 'link', text: 'Manage keys', href: 'https://openrouter.ai/settings/keys', target: '_blank', rel: 'noopener noreferrer' }));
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
  if (draft.compatible) pf().insertBefore(address, $('key-row'));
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
  if (import.meta.storeBuild && source === APPLE) return appleSetup(help);
  if (source === CHROME) return chromeSetup(help);
  if (!import.meta.chatGPT && p.auth === 'chatgpt') {
    showManualFields(false);
    help.textContent = 'Open the build with ChatGPT support to manage this account.';
    return;
  }
  if (import.meta.chatGPT && (source === CHATGPT || p.auth === 'chatgpt')) {
    showManualFields(false);
    help.append(planForm(preset ? null : p, () => {
      if (pendingLogin) return;
      const controller = new AbortController();
      pendingLogin = controller;
      controller.signal.addEventListener('abort', () => {
        if (pendingLogin === controller) pendingLogin = null;
      }, { once: true });
      $('settings-view').addEventListener('viewleave', stopLogin, { once: true, signal: controller.signal });
      return controller;
    }, async provider => {
      const reconnecting = provider.id === state.active?.providerId && provider.models.includes(state.active.modelId);
      const start = reconnecting ? state.active.modelId : latestModels(provider.models)[0];
      if (preset) {
        const count = state.providers.filter(item => item.auth === 'chatgpt').length;
        if (count) provider.name += ' ' + (count + 1);
      }
      await saveProvider(provider, start, true);
    }));
    help.querySelector('.primary').scrollIntoView({ block: 'nearest' });
    return;
  }
  const ready = p.baseUrl && (p.apiKey || (preset ? !p.needsKey : true));
  modelsStatus(ready ? '' : draft.needsKey ? 'Paste your key to load models.' : 'Enter the server address to load models.');
  if (ready && (!local || !preset)) loadModelList();
  if (local && preset) modelsStatus('Choose a server, then select Find models.');
  $('models-find').textContent = local && preset ? 'Find models' : 'Refresh';
}

function openProviderForm(existing, first = false) {
  checking?.abort();
  draft.providerId = existing?.id ?? uid();
  draft.checked = null;
  closePicker();
  draft.edited = false;
  $('settings-view').classList.toggle('first-connect', first);
  pf().querySelector('[type=submit]').textContent = first ? 'Save model' : 'Save';
  $('preset-row').hidden = !!existing;
  $('provider-edit-title').hidden = !existing;
  if (existing) $('provider-edit-title').replaceChildren(providerMark(existing), existing.name);
  pf().dataset.id = existing?.id ?? '';
  pf().hidden = false;
  $('add-provider').hidden = true;
  $('provider-ready').hidden = true;
  const initial = state.providers.length ? PROVIDER_PRESETS.find(p => p.key === 'anthropic') : OPENROUTER;
  pfield('preset').value = initial.key;
  fillProviderForm(existing ?? initial, !existing);
  if (first) {
    $('provider-options').querySelector(':checked')?.focus({ preventScroll: true });
    $('settings-view').scrollTop = 0;
    return;
  }
  if (existing?.auth === 'chatgpt') return $('provider-help').querySelector('.primary')?.focus();
  (existing ? $('models-find') : initial === OPENROUTER ? $('router-login') : pfield('apiKey')).focus();
}

function closeProviderForm() {
  draft.checked = null;
  stopLogin();
  $('provider-help').replaceChildren();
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
  return { id: draft.providerId, name: v('name') || hostOf(v('baseUrl')) || 'Provider', api: v('api'), baseUrl: v('baseUrl'), apiKey: v('apiKey'), models: [...draft.models], ...(draft.sees ? { sees: [...draft.sees] } : {}) };
}

// The model the form will start on: the chosen one, as long as the provider still has it.
const draftStart = () => (draft.models.includes(draft.start) ? draft.start : latestModels(draft.models)[0] ?? '');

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
    if ((draft.compatible || server) && /^401\b/.test(e.message)) {
      modelsStatus(p.apiKey ? 'The server rejected the API key. Check the key above and try again.' : 'Enter the server’s API key above and try again.', 'bad');
    } else if ((draft.compatible || server) && /^403\b/.test(e.message)) {
      if (server?.key !== 'ollama') return modelsStatus('Check the server’s access settings. If it requires an API key, enter it above.', 'bad');
      modelsStatus('Quit Ollama, restart it with this command and try again.', 'bad');
      const command = $('ollama-command');
      command.hidden = false;
      command.textContent = 'OLLAMA_ORIGINS="chrome-extension://' + chrome.runtime.id + '" ollama serve';
    } else modelsStatus(explain(String(e?.message || e), p), 'bad');
    return;
  }
  if (turn !== draft.asking) return; // the form has moved on since this was asked
  if (!found.length) return modelsStatus(localServerFor(p) ? 'Load a model in ' + p.name + ', then try again.' : 'No models returned. Check access and refresh.', 'bad');
  draft.models = found;
  draft.sees = sees ?? null;
  if (!draft.picked || !draft.models.includes(draft.start)) {
    draft.start = pickStart(p, draft.models);
    draft.picked = false;
  }
  if (draft.start && !draft.models.includes(draft.start)) draft.models.unshift(draft.start);
  const n = latestModels(draft.models).length;
  modelsStatus(`Found ${plural(n, 'model')}.`, 'ok');
  renderDraftModels();
}

export function openSettings(addProvider) {
  showView('settings');
  if (addProvider && pf().hidden) openProviderForm(null, !state.providers.length);
}

// A returning browser can regain a model after setup is already visible.
// Never replace a form the person has started editing or an active login.
export function followModelChange() {
  if (!document.body.classList.contains('model-needed')) {
    if (!pf().closest('.first-connect') || draft.edited || pendingLogin) return;
    closeProviderForm();
    if (inView('settings')) showView('chat');
  } else if (inView('chat') || (inView('settings') && pf().hidden)) openSettings(true);
}

export function wireProviders() {
  if (import.meta.cloudEnabled) pf().addEventListener('input', () => { draft.edited = true; });
  $('settings-view').addEventListener('viewleave', event => {
    closePicker();
    if (import.meta.cloudEnabled && event.detail === 'account') return;
    if (pf().closest('.first-connect')) closeProviderForm();
  });
  let modelSearch = null;
  wireMenu('model', (e) => {
    if (!state.providers.length) {
      // During startup the panel still has to choose between Terms and Settings.
      if (e) {
        e.preventDefault();
        openSettings(true);
      }
      return;
    }
    modelSearch = populateModelMenu();
  }, menu => (modelSearch ?? menu.querySelector('button.current, button'))?.focus());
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
  const choices = PROVIDER_PRESETS;
  $('provider-options').replaceChildren(...choices.map(providerOption));
  $('doc-providers').replaceChildren(...choices.map(providerGuide));
  $('local-server').replaceChildren(
    h('option', { value: '', text: 'Custom URL' }),
    ...LOCAL_SERVERS.map(({ name, baseUrl }) => h('option', { value: baseUrl, text: name })),
  );
  $('local-server').addEventListener('change', () => {
    const choice = LOCAL_SERVERS.find((server) => server.baseUrl === $('local-server').value);
    fillProviderForm({ ...PROVIDER_PRESETS.find((p) => p.key === 'custom'), ...choice }, true);
    if (choice) loadModelList();
  });
  $('provider-models').addEventListener('change', (e) => {
    draft.start = e.target.value;
    $('provider-test').textContent = '';
    draft.picked = true;
    if ($('model-filter').value || pf().querySelector('.publisher')?.value) {
      $('model-filter').value = '';
      renderDraftModels();
      $('provider-models').querySelector(':checked').focus({ preventScroll: true });
    }
  });
  $('model-filter').addEventListener('input', renderDraftModels);
  $('model-filter').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || composing(e)) return;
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
      if (draft.compatible) {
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
    const address = pfield('baseUrl').value.trim();
    try {
      if (address) checkModelUrl(address);
    } catch (err) {
      out.className = 'test bad';
      out.textContent = err.message;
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
    const profile = modelProfile(p, draftStart());
    const pending = testProfile(profile, AbortSignal.timeout(30000));
    draft.checked = { model: profile.modelId, turn, id: p.id, pending };
    out.textContent = `Calling ${modelLabel(profile.modelId)}…`;
    try {
      const reply = await pending;
      if (turn !== draft.asking || draftStart() !== profile.modelId) return;
      out.textContent = reply ? `It answered: ${reply}` : 'The model accepted the test tool.';
      out.classList.add('ok');
    } catch (err) {
      if (turn !== draft.asking || draftStart() !== profile.modelId) return;
      out.textContent = explain(String(err?.message || err), profile);
      out.classList.add('bad');
    } finally {
      btn.disabled = false;
    }
  });
}

onView('settings', renderProviders);
