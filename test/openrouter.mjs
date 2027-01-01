// Run the built panel in an empty Chrome profile. No real account or model calls.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = resolve('extension');
const ctx = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium', viewport: { width: 320, height: 780 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
});
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
  const id = await sw.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url).id, site.url());
  await sw.evaluate(() => chrome.storage.local.set({ settings: { termsAccepted: '2026-12-12' } }));
  const panel = await ctx.newPage();
  panel.setDefaultTimeout(6000);
  const shot = async (name) => {
    assert.ok(await panel.evaluate(() => document.querySelector('#settings-view').scrollWidth <= innerWidth && document.documentElement.scrollWidth <= innerWidth));
    if (process.env.HARNESS203_SHOTS) await panel.screenshot({ path: resolve(process.env.HARNESS203_SHOTS, name + '.png'), animations: 'disabled' });
  };
  let rejected = 0;
  let probes = 0, exchanged = 0, chats = 0, unexpected = 0, catalogDown = false;
  await ctx.route(/^https:/, async (route) => {
    const req = route.request();
    if (req.url() === 'https://openrouter.ai/api/v1/auth/keys' && req.method() === 'POST') {
      const body = req.postDataJSON();
      assert.equal(body.code, 'fake-code');
      assert.equal(body.code_challenge_method, 'S256');
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), await panel.evaluate(() => window.challenge));
      exchanged++;
      return route.fulfill({ json: { key: 'test-only-' + exchanged } });
    }
    if (req.url() === 'https://openrouter.ai/api/v1/models' && req.method() === 'GET') {
      if (req.headers().authorization === 'Bearer offline-rejected') return route.fulfill({ status: 401 });
      assert.ok(req.headers().authorization === 'Bearer test-only-' + exchanged);
      return route.fulfill(catalogDown ? { status: 503 } : { json: { data: [{ id: 'vendor/one' }, { id: 'openrouter/auto' }] } });
    }
    if (req.url() === 'https://openrouter.ai/api/v1/chat/completions' && req.method() === 'POST') {
      const payload = req.postDataJSON();
      assert.equal(payload.model, 'openrouter/auto');
      if (payload.tools?.[0]?.function?.name === 'check_connection') {
        assert.equal(req.headers().authorization, 'Bearer test-only-' + exchanged);
        assert.equal(payload.tools.length, 1);
        assert.deepEqual(payload.messages.map(m => m.role), ['user']);
        if (exchanged === 1 && payload.max_tokens) {
          rejected++;
          return route.fulfill({ status: 400, json: { error: { code: 'unsupported_parameter', param: 'max_tokens' } } });
        }
        if (exchanged === 1) assert.ok(payload.max_completion_tokens > 0);
        probes++;
      } else {
        assert.equal(req.headers().authorization, 'Bearer test-only-2');
        assert.ok(payload.max_completion_tokens > 0 && !payload.max_tokens, 'Use the format learned during setup');
        chats++;
        if (chats === 1) return route.fulfill({ status: 503, headers: { 'retry-after-ms': '1' }, json: { error: { message: 'temporary outage' } } });
      }
      const chunk = (delta, finish_reason) => 'data: ' + JSON.stringify({
        id: 'test', object: 'chat.completion.chunk', created: 1, model: 'openrouter/auto',
        choices: [{ index: 0, delta, finish_reason }],
      }) + '\n\n';
      return route.fulfill({ contentType: 'text/event-stream', body:
        chunk({ role: 'assistant', content: 'Connected to Auto' }, null) + chunk({}, 'stop') + 'data: [DONE]\n\n' });
    }
    unexpected++;
    return route.abort();
  });
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + id);
  await panel.waitForSelector('#router-login');
  await shot('router-first');
  await panel.evaluate(() => {
    const states = new Set();
    chrome.identity.launchWebAuthFlow = async ({ url, interactive }) => {
      const auth = new URL(url);
      const params = auth.searchParams;
      const callback = params.get('callback_url');
      const state = params.get('state');
      if (!interactive || auth.origin + auth.pathname !== 'https://openrouter.ai/auth' ||
          callback !== chrome.identity.getRedirectURL('provider/openrouter') || !state || states.has(state) ||
          params.get('code_challenge_method') !== 'S256') throw new Error('Invalid sign-in request');
      states.add(state);
      window.challenge = params.get('code_challenge');
      if (window.mode === 'wait') await new Promise((resolve) => { window.finish = resolve; });
      if (window.mode === 'cancel') throw new Error('User cancelled');
      return callback + (window.mode === 'wrong-path' ? '/other' : '') + '?state=' + (window.mode === 'wrong-state' ? 'wrong' : state) + '&code=fake-code';
    };
  });
  const login = async (mode) => {
    await panel.evaluate((mode) => { window.mode = mode; window.finish = null; }, mode);
    await panel.click('#router-login');
  };
  for (const mode of ['wrong-state', 'wrong-path', 'cancel']) {
    await login(mode);
    await panel.waitForSelector('#router-status:not(:empty)');
    assert.equal(exchanged, 0);
  }
  await login('wait');
  await panel.waitForFunction(() => !!window.finish);
  await panel.check('#provider-options [value="openai"]');
  await panel.evaluate(() => window.finish());
  await panel.waitForSelector('#key-row');
  await panel.check('#provider-options [value="openrouter"]');
  await login('wait');
  await panel.waitForFunction(() => !!window.finish);
  await panel.click('#nav-chat');
  await panel.evaluate(() => window.finish());
  await panel.click('#nav-settings');
  assert.ok(await panel.isHidden('#provider-form'));
  await panel.click('#add-provider');
  await panel.waitForSelector('#router-login:enabled');
  assert.equal(exchanged, 0);
  await panel.emulateMedia({ colorScheme: 'dark' });
  await panel.setViewportSize({ width: 360, height: 780 });
  await shot('router-dark');
  await login('ok');
  await panel.waitForSelector('#providers-list .provider');
  await panel.waitForSelector('#provider-ready');
  await panel.waitForSelector('#provider-ready.ok');
  assert.equal(rejected, 1);
  assert.equal(probes, 1);
  await shot('router-saved');
  const checkSaved = async (models) => {
    const saved = await sw.evaluate(async (count) => {
      const { providers, activeModel } = await chrome.storage.local.get(['providers', 'activeModel']);
      const p = providers[0];
      return providers.length === 1 && p.auth === 'openrouter' && p.apiKey && !p.apiKey.includes('test-only-' + count) &&
        activeModel.providerId === p.id && activeModel.modelId === 'openrouter/auto' && p.models;
    }, exchanged);
    assert.deepEqual(saved, models);
  };
  assert.equal(exchanged, 1);
  await checkSaved(['openrouter/auto', 'vendor/one']);
  await panel.click('[aria-label="Edit OpenRouter"]');
  await panel.waitForSelector('#provider-models input[value="vendor/one"]');
  assert.equal(await panel.locator('#providers-list a').count(), 0);
  assert.equal(await panel.getByText('Manage keys', { exact: true }).getAttribute('href'), 'https://openrouter.ai/settings/keys');
  await shot('router-edit');
  assert.ok(await panel.locator('#provider-advanced').isHidden());
  assert.ok(!(await panel.inputValue('[name=apiKey]')));
  await login('cancel');
  await panel.waitForSelector('#router-status:not(:empty)');
  await checkSaved(['openrouter/auto', 'vendor/one']);
  catalogDown = true;
  await login('ok');
  await panel.waitForSelector('#provider-ready');
  assert.equal(exchanged, 2);
  await checkSaved(['openrouter/auto']);
  await panel.click('#provider-go-chat');
  await panel.waitForSelector('#chat-view');
  assert.equal(await panel.innerText('#model-name'), 'Auto');
  assert.equal(chats, 0);
  await panel.fill('#input', 'Test the connection');
  await panel.press('#input', 'Enter');
  await panel.getByText('Connected to Auto', { exact: true }).first().waitFor();
  await panel.waitForSelector('#clear:enabled');
  assert.equal(chats, 2, 'retry a transient failure with the learned format');
  await panel.click('#nav-settings');
  await panel.click('[aria-label="Remove OpenRouter"]');
  await panel.waitForSelector('#providers-list:empty', { state: 'attached' });
  await panel.click('#add-provider');
  await panel.click('#router-manual');
  await panel.fill('[name=apiKey]', 'test-only-2');
  await panel.click('#provider-form [type=submit]');
  await panel.click('[aria-label="Edit OpenRouter"]');
  await panel.waitForSelector('#key-row');
  await login('ok');
  await panel.waitForSelector('#provider-ready');
  assert.equal(exchanged, 3);
  await checkSaved(['openrouter/auto']);
  // Re-enter first setup. A rejected key and an unavailable model list
  // must have different outcomes even when both fail to return models.
  await panel.click('[aria-label="Remove OpenRouter"]');
  await panel.waitForSelector('#providers-list:empty', { state: 'attached' });
  await panel.reload();
  await panel.click('#settings-view.first-connect #router-manual');
  await panel.fill('[name=apiKey]', 'offline-rejected');
  await panel.press('[name=apiKey]', 'Tab');
  await panel.waitForSelector('#models-status.bad');
  assert.equal(await panel.locator('#provider-models input').count(), 0);
  await panel.fill('[name=apiKey]', 'test-only-3');
  await panel.press('[name=apiKey]', 'Tab');
  await panel.waitForSelector('#models-status.bad');
  assert.ok(await panel.isChecked('#provider-models input[value="openrouter/auto"]'));
  await panel.click('#provider-form [type=submit]');
  await panel.waitForSelector('#provider-ready');
  await panel.click('#provider-go-chat');
  assert.equal(await panel.innerText('#model-name'), 'Auto');
  assert.equal(exchanged, 3);
  // Put hundreds of results in front of a smaller subscription catalog.
  await sw.evaluate(async () => {
    const { providers } = await chrome.storage.local.get('providers');
    providers[0].models.push(...Array.from({ length: 432 }, (_, i) => 'vendor/model-' + i), 'openai/gpt-test');
    providers[0].models.push('vendor/gpt-6.1-astra', 'vendor/gpt-6.2-astra');
    providers.push({ id: 'plan', auth: 'chatgpt', slot: 'test', name: 'ChatGPT plan', api: 'openai-responses',
      baseUrl: 'https://api.openai.com/v1', models: ['test-id', 'gpt-6.2-astra', 'gpt-6.3-astra'], labels: { 'test-id': 'GPT Test' } });
    await chrome.storage.local.set({ providers });
  });
  await panel.waitForSelector('[aria-label="Edit ChatGPT subscription"]', { state: 'attached' });
  await panel.click('#model');
  assert.equal(await panel.locator('#model-menu [data-model]').count(), 3);
  assert.ok(await panel.isVisible('#model-menu [data-model="test-id"]'));
  await panel.fill('#model-search', 'astra');
  assert.deepEqual(await panel.locator('#model-menu [data-model]').allTextContents(), ['vendor/gpt-6.2-astra', 'gpt-6.3-astra']);
  await panel.fill('#model-search', '6.1 astra');
  assert.equal(await panel.locator('#model-menu [data-model]').count(), 0);
  await panel.fill('#model-search', 'chatgpt gpt-test');
  assert.deepEqual(await panel.locator('#model-menu [data-model]').allTextContents(), ['GPT Test']);
  await panel.fill('#model-search', '');
  await panel.click('#model-menu .browse');
  await panel.selectOption('#model-menu .publisher', 'openai');
  assert.deepEqual(await panel.locator('#model-menu [data-model]').allTextContents(), ['openai/gpt-test']);
  await panel.click('#model-menu .all-providers');
  await panel.press('#model-search', 'Escape');
  await panel.click('#nav-settings');
  await panel.click('[aria-label="Choose model for OpenRouter"]');
  await panel.selectOption('#providers-list .publisher', 'vendor');
  await panel.fill('#providers-list input[type=search]', 'astra');
  assert.deepEqual(await panel.locator('#providers-list [data-model]').allTextContents(), ['vendor/gpt-6.2-astra']);
  await panel.fill('#providers-list input[type=search]', 'model 431');
  await panel.press('#providers-list input[type=search]', 'Enter');
  await panel.waitForSelector('#providers-list .sub:text("vendor/model-431")');
  assert.equal(await panel.locator('.choose-model:focus').count(), 1);
  assert.equal(await sw.evaluate(async () => (await chrome.storage.local.get('providers')).providers[0].models.length), 436);
  assert.equal(chats, 2, 'retry a transient failure with the learned format');
  assert.equal(unexpected, 0);
  console.log('OpenRouter sign-in, cancellation, recovery, reconnect and Auto passed offline.');
} finally {
  await ctx.close();
  await fake.close();
}
