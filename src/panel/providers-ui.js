// Choosing a model, and the providers they come from.
import { $, h, icon, plural, uid } from './dom.js';
import { APIS, testProfile } from './engine.js';
import { PROVIDER_PRESETS, listModels, modelHint, modelLabel, pickStart, readsPictures, resolveActive } from './providers.js';
import { explain, state } from './state.js';
import { store } from './store.js';
import { hostOf } from './urls.js';
import { closeMenus, onView, showView } from './views.js';

export function renderModel() {
  const cur = resolveActive(state.providers, state.active);
  $('model-name').textContent = cur ? modelLabel(cur.modelId) : 'Add a model';
  $('model').title = cur ? `${cur.provider.name} · ${modelLabel(cur.modelId)}. ${modelHint(cur.modelId) ? modelHint(cur.modelId) + '. ' : ''}Press to switch.` : 'Add a provider to choose a model';
}

const MENU_SEARCH_FROM = 9; // with this many models or more, the menu gets a search box
const MENU_SHOWN = 40; // most models listed per provider at once; the rest are found by typing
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
      const match = filter ? p.models.filter((m) => m.toLowerCase().includes(filter) || modelLabel(m).toLowerCase().includes(filter)) : p.models;
      if (!match.length) continue;
      // In a long list, the model in use comes first so it is never out of sight.
      const ordered = match.length > MENU_SHOWN ? [...match.filter(inUse), ...match.filter((m) => !inUse(m))] : match;
      items.push(h('div', { class: 'group-name', text: p.name }));
      for (const m of ordered.slice(0, MENU_SHOWN)) {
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
      if (ordered.length > MENU_SHOWN) items.push(h('div', { class: 'menuhint', text: `${ordered.length - MENU_SHOWN} more from ${p.name}. Type above to find one.` }));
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
  const cur = resolveActive(state.providers, state.active);
  $('providers-list').replaceChildren(
    ...state.providers.map((p) =>
      h(
        'div',
        { class: 'row provider' },
        h(
          'div',
          { class: 'main' },
          h('div', { class: 'title', text: p.name }),
          h('div', { class: 'sub', text: providerSummary(p, cur) }),
        ),
        cur?.provider.id === p.id ? h('span', { class: 'badge', text: 'in use' }) : null,
        h('button', { type: 'button', class: 'ghost', text: 'Edit', 'aria-label': `Edit ${p.name}`, onclick: () => openProviderForm(p) }),
        h('button', { type: 'button', class: 'ghost danger', text: 'Remove', 'aria-label': `Remove ${p.name}`, onclick: () => store.set({ providers: state.providers.filter((x) => x.id !== p.id) }) }),
      ),
    ),
  );
  if (!state.providers.length) $('provider-ready').hidden = true;
}

// The provider being added or edited. `models` is every model it offers;
// `start` is the one harness203 will use first.
const draft = { models: [], typed: new Set(), start: '', startWas: '', picked: false, asking: 0, needsKey: false };
const pf = () => $('provider-form');
const pfield = (name) => pf().elements[name];
const FEW = 12; // a list this short is shown whole; a longer one is searched

function renderDraftModels() {
  const typed = pfield('modelInput').value.trim();
  const filter = typed.toLowerCase();
  $('provider-models').replaceChildren(
    ...(draft.start ? [h('span', { class: 'chip start', title: modelHint(draft.start) || draft.start }, h('small', { text: 'Starts with' }), modelLabel(draft.start))] : []),
  );
  const others = draft.models.filter((m) => m !== draft.start);
  const offer = filter ? others.filter((m) => m.toLowerCase().includes(filter) || modelLabel(m).toLowerCase().includes(filter)) : others.length <= FEW ? others : [];
  $('found-models').replaceChildren(
    ...offer.slice(0, 60).map((m) =>
      h(
        'button',
        {
          type: 'button',
          'data-model': m,
          title: 'Start with this model',
          onclick: () => {
            draft.start = m;
            draft.picked = true;
            pfield('modelInput').value = '';
            renderDraftModels();
          },
        },
        modelLabel(m),
      ),
    ),
  );
  pfield('modelInput').placeholder = others.length > FEW ? `Search ${draft.models.length} models to start with another` : draft.models.length ? 'Or type a model name' : 'Type a model name';
  // "Add" is only for a name the provider did not list, so it shows when nothing matches.
  $('model-add').hidden = !typed || draft.models.includes(typed) || offer.length > 0;
}

function modelsStatus(text, kind) {
  const el = $('models-status');
  el.className = 'test' + (kind ? ' ' + kind : '');
  el.textContent = text;
}

function fillProviderForm(p, preset) {
  pfield('name').value = p.name ?? '';
  pfield('api').value = p.api ?? 'openai-completions';
  pfield('baseUrl').value = p.baseUrl ?? '';
  pfield('apiKey').value = p.apiKey ?? '';
  pfield('apiKey').type = 'password';
  const kt = $('key-toggle');
  if (kt) {
    kt.textContent = 'Show';
    kt.setAttribute('aria-label', 'Show API key');
    kt.setAttribute('aria-pressed', 'false');
  }
  pfield('apiKey').placeholder = preset ? p.keyHint : 'Leave empty if none is needed';
  pfield('modelInput').value = '';
  $('key-row').hidden = !!preset && p.key === 'ollama';
  $('provider-advanced').open = !!preset && p.key === 'custom';
  draft.models = [...(p.models ?? [])];
  draft.sees = p.sees ?? null;
  draft.typed = new Set();
  draft.needsKey = !!preset && !!p.needsKey;
  draft.asking++; // an answer still on its way belongs to the form as it was
  // An existing provider keeps the model in use; a new one starts on the provider's usual choice.
  const inUse = !preset && state.active?.providerId === p.id && draft.models.includes(state.active.modelId) ? state.active.modelId : '';
  draft.start = inUse || pickStart(p, draft.models);
  draft.startWas = preset ? '' : draft.start;
  draft.picked = !!inUse;
  renderDraftModels();
  $('provider-test').textContent = '';
  const ready = p.baseUrl && (p.apiKey || (preset ? !p.needsKey : true));
  modelsStatus(ready ? '' : preset && p.needsKey ? 'Paste your key above and the list of models appears here.' : 'Enter the address under Advanced and the list of models appears here.');
  if (ready) loadModelList();
}

function openProviderForm(existing) {
  pfield('preset').replaceChildren(...PROVIDER_PRESETS.map((p, i) => h('option', { value: i, text: p.label })));
  pfield('api').replaceChildren(...Object.entries(APIS).map(([id, label]) => h('option', { value: id, text: label })));
  $('preset-row').hidden = !!existing;
  pf().dataset.id = existing?.id ?? '';
  pf().hidden = false;
  $('add-provider').hidden = true;
  $('provider-ready').hidden = true;
  fillProviderForm(existing ?? PROVIDER_PRESETS[0], !existing);
  (existing ? pfield('modelInput') : pfield('apiKey')).focus();
}

function closeProviderForm() {
  draft.asking++;
  pf().hidden = true;
  $('add-provider').hidden = false;
}

// Use a model name the provider did not list.
function addDraftModel() {
  const input = pfield('modelInput');
  const m = input.value.trim();
  if (!m) return;
  if (!draft.models.includes(m)) {
    draft.models.unshift(m);
    draft.typed.add(m);
  }
  draft.start = m;
  draft.picked = true;
  input.value = '';
  renderDraftModels();
  modelsStatus('');
}

function readProviderForm() {
  const v = (name) => pfield(name).value.trim();
  return { id: pf().dataset.id || uid(), name: v('name') || hostOf(v('baseUrl')) || 'Provider', api: v('api'), baseUrl: v('baseUrl'), apiKey: v('apiKey'), models: [...draft.models], ...(draft.sees ? { sees: [...draft.sees] } : {}) };
}

// The model the form will start on: the chosen one, as long as the provider still has it.
const draftStart = () => (draft.models.includes(draft.start) ? draft.start : draft.models[0] ?? '');

// Ask the provider for every model it offers. Runs by itself when the key or
// address is entered, so nobody has to press a button or know a model's name.
async function loadModelList() {
  const p = readProviderForm();
  if (!p.baseUrl) return modelsStatus('Enter the address under Advanced first.', 'bad');
  const turn = ++draft.asking;
  modelsStatus('Getting the list of models…');
  let found;
  let sees;
  try {
    ({ ids: found, sees } = await listModels(p));
  } catch (e) {
    if (turn === draft.asking) modelsStatus(explain(String(e?.message || e), p), 'bad');
    return;
  }
  if (turn !== draft.asking) return; // the form has moved on since this was asked
  if (!found.length) return modelsStatus('The provider listed no models. Type a model name and press Add.', 'bad');
  draft.models = [...[...draft.typed].filter((m) => !found.includes(m)), ...found];
  draft.sees = sees ?? null;
  if (!draft.picked || !draft.models.includes(draft.start)) {
    draft.start = pickStart(p, draft.models);
    draft.picked = false;
  }
  if (draft.start && !draft.models.includes(draft.start)) draft.models.unshift(draft.start);
  const n = draft.models.length;
  modelsStatus(n === 1 ? 'Found 1 model.' : `Found ${n} models. You can switch between them from the message box at any time.`, 'ok');
  renderDraftModels();
}

export function openSettings(addProvider) {
  showView('settings');
  if (addProvider && pf().hidden) openProviderForm(null);
}

export function wireProviders() {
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

  $('add-provider').addEventListener('click', () => openProviderForm(null));
  pfield('preset').addEventListener('change', (e) => fillProviderForm(PROVIDER_PRESETS[Number(e.target.value)], true));
  pfield('modelInput').addEventListener('input', renderDraftModels);
  pfield('modelInput').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter chooses the model; it does not save the form
    const typed = e.target.value.trim();
    const listed = $('found-models').querySelector(`button[data-model="${CSS.escape(typed)}"]`) ?? $('found-models').querySelector('button');
    if (listed) listed.click();
    else addDraftModel();
  });
  $('model-add').addEventListener('click', addDraftModel);
  $('models-find').addEventListener('click', loadModelList);
  // The list loads by itself as soon as there is a key or an address to ask with.
  const listSoon = () => setTimeout(() => !pf().hidden && pfield('baseUrl').value.trim() && loadModelList(), 0);
  pfield('apiKey').addEventListener('change', listSoon);
  pfield('apiKey').addEventListener('paste', listSoon);
  pfield('baseUrl').addEventListener('change', listSoon);
  pfield('api').addEventListener('change', listSoon);
  $('provider-cancel').addEventListener('click', closeProviderForm);
  pf().addEventListener('submit', async (e) => {
    e.preventDefault();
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
      if (pfield('modelInput').value.trim() && !$('model-add').hidden) addDraftModel(); // a typed name counts without pressing Add
      if (!draft.models.length && pfield('baseUrl').value.trim()) await loadModelList();
      const p = readProviderForm();
      if (!p.models.length) {
        out.className = 'test bad';
        out.textContent = 'This provider needs at least one model. Check the key or address above, or type a model name.';
        return;
      }
      const editing = state.providers.some((x) => x.id === p.id);
      const providers = editing ? state.providers.map((x) => (x.id === p.id ? p : x)) : [...state.providers, p];
      // A new provider is put to use straight away; so is a different starting model.
      const start = draftStart();
      await store.set(!editing || start !== draft.startWas ? { providers, activeModel: { providerId: p.id, modelId: start } } : { providers });
      closeProviderForm();
      $('provider-ready-text').textContent = `Ready with ${modelLabel(start)}.`;
      $('provider-ready').hidden = false;
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });
  $('provider-try').addEventListener('click', async () => {
    const p = readProviderForm();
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
      out.textContent = `It answered: ${await testProfile(profile)}`;
      out.classList.add('ok');
    } catch (err) {
      out.textContent = explain(String(err?.message || err), profile);
      out.classList.add('bad');
    } finally {
      btn.disabled = false;
    }
  });
}

onView('settings', renderProviders);
