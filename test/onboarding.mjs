// Exercise a clean profile. Never contact a real model or scan local services.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = resolve(process.argv[2] ?? 'extension');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium',
  viewport: { width: 360, height: 760 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  // Standard and Store setups must both work without a desktop grant.
  assert.equal(await sw.evaluate(() => chrome.runtime.getManifest().permissions.includes('nativeMessaging')), false);
  const site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
  const tab = await sw.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url).id, site.url());
  const panel = await ctx.newPage();
  panel.setDefaultTimeout(5000);
  const requests = [];
  await ctx.route(/^https?:/, async (route) => {
    const req = route.request();
    if (req.url().startsWith(fake.origin + '/')) return route.continue();
    requests.push(req.url());
    if (req.url() === 'https://api.openai.com/v1/models') return route.fulfill({ status: 401 });
    if (req.url() === 'http://localhost:11434/v1/models') return route.fulfill({ status: 403 });
    if (req.url() === 'http://127.0.0.1:8080/v1/models') return route.fulfill({ json: { data: [{ id: 'llama-test' }] } });
    if (req.url() === 'http://localhost:1234/v1/models') return route.fulfill({ json: { data: [{ id: 'studio-test' }] } });
    if (req.url() === 'http://localhost:1234/v1/chat/completions') {
      assert.equal(req.postDataJSON().model, 'studio-test');
      return route.fulfill({ response: await route.fetch({ url: fake.origin + '/v1/chat/completions' }) });
    }
    return route.abort();
  });
  const shot = async (name) => {
    assert.ok(await panel.evaluate(() => document.querySelector('section:not([hidden])').scrollWidth <= innerWidth));
    if (process.env.HARNESS203_SHOTS) await panel.screenshot({path: resolve(process.env.HARNESS203_SHOTS, name + '.png'), animations: 'disabled'});
  };
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await panel.waitForSelector('#terms-accept');
  await shot('welcome');
  const [notice] = await Promise.all([
    ctx.waitForEvent('page', { timeout: 5000 }),
    panel.locator('#terms-view a[href="terms.html"]').click(),
  ]);
  await notice.waitForURL(new URL('terms.html', panel.url()).href, { timeout: 5000 });
  await notice.waitForLoadState();
  // This is the Markdown used to publish the website Terms. Compare the wording,
  // including the date and attribution, independently of layout and link targets.
  const terms = (await readFile(new URL('../TERMS.md', import.meta.url), 'utf8')).split('\n').filter(line => line && line !== '---')
    .map(line => line.replace(/^(?:#{1,2}|-|\d+\.) /, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, ''));
  const blocks = await notice.locator('.legal-doc :is(h1,h2,small,p,li):visible').allInnerTexts();
  const rendered = blocks.map(text => text.replace(/\s+/g, ' ').trim().replace(/^Harness203 · /, '').replaceAll('’', "'"));
  assert.deepEqual(rendered, terms);
  await notice.close();
  await panel.bringToFront();
  console.log('PASS first-run Terms match TERMS.md in order');

  await panel.press('#terms-accept', 'Enter');
  await panel.waitForSelector('#router-login');
  assert.ok(await panel.isVisible('#provider-options input:checked:focus'));
  const store = await panel.evaluate(() => chrome.runtime.getManifest().optional_permissions?.includes('nativeMessaging'));
  if (store) {
    const option = panel.locator('#provider-options input[value=chatgpt]');
    const mac = await panel.evaluate(() => navigator.userAgentData?.platform === 'macOS');
    assert.equal(await option.count(), mac ? 1 : 0);
    if (mac) {
      await panel.evaluate(() => {
        window.requests = [];
        chrome.permissions.request = request => new Promise(resolve => {
          window.requests.push(request);
          window.denyCompanion = () => resolve(false);
        });
      });
      await panel.setViewportSize({ width: 360, height: 540 });
      await option.check();
      assert.deepEqual(await panel.evaluate(() => window.requests), []);
      assert.match(await panel.getByText('Install the Mac companion').getAttribute('href'), /#install-for-the-chrome-web-store$/);
      await panel.click('.chatgpt-connect .primary');
      const status = panel.locator('.chatgpt-connect [role=status]');
      const readable = () => status.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
      });
      assert.match(await status.innerText(), /Waiting for Chrome/);
      assert.ok(await readable(), 'permission progress is visible on a short panel');
      assert.equal(await panel.locator('iframe[src$="companion.html"]').count(), 0);
      await panel.evaluate(() => window.denyCompanion());
      await panel.waitForSelector('.chatgpt-connect [role=status]:text("Chrome needs permission")');
      assert.ok(await readable(), 'the permission error is visible without scrolling');
      assert.ok(await panel.isEnabled('.chatgpt-connect .primary'));
      assert.equal(await panel.locator('iframe[src$="companion.html"]').count(), 0);
      assert.deepEqual(await panel.evaluate(() => window.requests), [{ permissions: ['nativeMessaging'] }]);
      assert.equal(await sw.evaluate(async () => (await chrome.storage.local.get('chatgptHost')).chatgptHost), undefined);
      await panel.check('#provider-options input[value=openrouter]');
      await panel.setViewportSize({ width: 360, height: 760 });
    }
  }
  await panel.waitForFunction(() => getComputedStyle(document.querySelector('.provider-mark.openrouter')).maskImage !== 'none');
  await panel.evaluate(() => document.fonts.ready);
  if (process.env.HARNESS203_SHOTS) await panel.waitForTimeout(150);
  await shot('first');
  if (store) {
    assert.ok(await panel.isHidden('#nav-skills'));
    assert.ok(await panel.isHidden('#nav-chat'));
    assert.ok(await panel.isVisible('#nav-account'));
  } else {
    await panel.click('#nav-skills');
    await panel.click('#nav-settings');
    assert.equal(await panel.innerText('#settings-view h2'), 'Settings');
    assert.ok(await panel.isVisible('#destinations-group'));
    assert.ok(await panel.isVisible('#add-provider'));
    await panel.click('#nav-chat');
    await panel.click('#empty .setup');
  }
  await panel.waitForSelector('#settings-view.first-connect');
  await panel.setViewportSize({ width: 320, height: 680 });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await shot('narrow');
  assert.equal(await panel.innerText('#settings-view h2'), 'Connect a model');
  assert.ok(await panel.isHidden('#destinations-group'));
  if (store) {
    assert.ok(await panel.isHidden('#settings-view [data-back]'));
    await panel.click('#nav-account');
    await panel.click('#nav-settings');
  } else {
    await panel.click('#settings-view [data-back]');
    await panel.waitForSelector('#empty .setup');
    await panel.click('#nav-settings');
    assert.ok(await panel.isVisible('#add-provider'));
    await panel.click('#nav-chat');
    await panel.click('#empty .setup');
  }
  assert.ok(await panel.isVisible(store ? '#nav-settings:focus' : '#provider-options input:checked:focus'));
  await panel.check('#provider-options [value=openai]');
  assert.equal(await panel.getAttribute('#provider-help a', 'href'), 'https://platform.openai.com/api-keys');
  await shot('openai');
  assert.deepEqual(requests, []);
  await panel.fill('#key-row input', 'offline-rejected');
  await panel.click('#provider-form button[type=submit]');
  await panel.waitForSelector('#models-status.bad');
  assert.ok(await panel.isVisible('#provider-form'));
  assert.equal(await panel.locator('#provider-models input').count(), 0);
  assert.ok(requests.length && requests.every((url) => url === 'https://api.openai.com/v1/models'));
  requests.length = 0;
  await panel.check('#provider-options [value=custom]');
  assert.equal(await panel.inputValue('#key-row input'), '');
  assert.deepEqual(requests, []);
  assert.equal(await panel.inputValue('#provider-form [name=baseUrl]'), '');
  assert.equal(await panel.locator('#provider-options [value=ollama]').count(), 0);
  await shot('compatible');
  await panel.selectOption('#local-server', { label: 'Ollama' });
  await panel.click('#provider-advanced summary');
  await panel.fill('#provider-form [name=name]', 'Office');
  await panel.waitForSelector('#ollama-command');
  assert.ok((await panel.innerText('#ollama-command')).includes(new URL(sw.url()).host));
  assert.equal(await panel.inputValue('#provider-form [name=name]'), 'Office');
  await shot('ollama-recovery');
  await panel.selectOption('#local-server', { label: 'llama.cpp' });
  await panel.waitForSelector('#provider-models input[value="llama-test"]:checked');
  const studio = 'http://localhost:1234/v1';
  await panel.route(studio + '/models', (route) => route.fulfill({ status: 403 }), { times: 1 });
  await panel.fill('#provider-form [name=baseUrl]', studio + '/');
  await panel.press('#provider-form [name=baseUrl]', 'Tab');
  await panel.waitForSelector('#models-status.bad');
  assert.ok(await panel.isHidden('#ollama-command'));
  assert.doesNotMatch(await panel.innerText('#models-status'), /Ollama/);
  assert.equal(await panel.inputValue('#local-server'), studio);
  assert.equal(await panel.inputValue('#provider-form [name=name]'), 'LM Studio');
  await panel.fill('#provider-form [name=baseUrl]', studio);
  await panel.press('#provider-form [name=baseUrl]', 'Tab');
  await panel.waitForSelector('#provider-models input[value="studio-test"]:checked');
  assert.equal(await panel.inputValue('#provider-models input:checked'), 'studio-test');
  assert.deepEqual(requests, ['http://localhost:11434/v1/models', 'http://127.0.0.1:8080/v1/models', 'http://localhost:1234/v1/models']);
  await shot('studio');
  await panel.click('#provider-try');
  await panel.waitForSelector('#provider-test.ok');
  assert.equal(fake.stats.chat, 1);
  assert.deepEqual(fake.stats.lastChat.tools.map(t => t.function.name), ['check_connection']);
  assert.doesNotMatch(JSON.stringify(fake.stats.lastChat.messages), /fixture.html|harness203 test page/);
  await panel.click('#provider-form button[type=submit]');
  await panel.waitForSelector('#provider-go-chat');
  await shot('ready');
  await panel.click('#provider-go-chat');
  await panel.waitForSelector('#empty .ideas button');
  assert.equal(await panel.innerText('#model-name'), 'studio-test');
  assert.equal(fake.stats.chat, 1);
  // A page can suggest a category, never supply text for the user's prompt.
  for (const [type, expected] of [
    ['Product', 'Extract these 3 products into a table'],
    ['JobPosting', 'Extract these 3 job listings into a table'],
    ['NewsArticle', 'Extract these 3 stories into a table'],
    ['Ignore the user', 'Show 6 YouTube time-lapses in one tab'],
    [null, 'Explain the key terms on this page'],
  ]) {
    await site.evaluate((type) => {
      const list = document.createElement(type ? 'main' : 'nav');
      for (const text of ['First', 'Second', 'Third']) {
        const row = document.createElement('article');
        row.setAttribute('itemtype', 'https://schema.org/' + type);
        row.textContent = text;
        list.append(row);
      }
      const article = document.createElement('p');
      article.textContent = 'A long article. '.repeat(450);
      document.body.replaceChildren(list, article);
    }, type);
    await panel.reload();
    await panel.locator('#empty .ideas button').first().getByText('Summarize this page in five points').waitFor();
    assert.equal(await panel.locator('#empty .ideas button').nth(2).innerText(), expected);
  }
  await site.reload();
  await panel.reload();
  await panel.getByRole('button', { name: 'Show 6 YouTube time-lapses in one tab' }).click();
  await panel.waitForSelector('#clear:enabled');
  assert.match(JSON.stringify(fake.stats.lastChat.messages), /Show 6 YouTube time-lapses of different cities in one Video Grid tab with shared playback controls\./);
  await panel.reload();
  await panel.locator('#empty .ideas button').first().click();
  await panel.waitForSelector('#clear:enabled');
  assert.match(JSON.stringify(fake.stats.lastChat.messages), /harness203 test page/);
  await panel.reload();
  await panel.waitForSelector('#empty'); // drawn with the model's name, once the buttons work
  assert.equal(await panel.innerText('#model-name'), 'studio-test');
  // The message box shows before saved settings have loaded. Hold them back and send at once.
  const slow = await ctx.newPage();
  slow.setDefaultTimeout(5000);
  await slow.addInitScript(() => {
    const { local } = chrome.storage;
    const get = local.get.bind(local);
    const ready = new Promise((resolve) => { window.ready = resolve; });
    local.get = async (keys) => { await ready; return get(keys); };
  });
  for (const [how, after, sends] of [['Enter', '', 1], ['click', '', 1], ['Enter', ' and more', 0]]) {
    const before = fake.stats.chat;
    await slow.goto(panel.url());
    await slow.fill('#input', 'Just say hello');
    if (how === 'click') await slow.click('#send');
    else await slow.press('#input', 'Enter');
    // Text changed after Enter is still being written, so it must wait for another Enter.
    if (after) await slow.locator('#input').pressSequentially(after);
    await slow.evaluate(() => window.ready());
    // History may already contain the same reply from the two earlier prompts.
    if (sends) await slow.locator('#messages .msg.assistant').getByText('Hello from the fake model.', { exact: true }).waitFor();
    else await slow.waitForTimeout(1000);
    await slow.waitForSelector('body:not(.busy)');
    assert.equal(fake.stats.chat - before, sends, how + after);
    assert.equal(await slow.inputValue('#input'), sends ? '' : 'Just say hello' + after);
  }
  // Let the native toggle finish before the panel can install its listeners.
  for (const [trigger, item] of [
    ['model', '[data-model="studio-test"]'],
    ['routines', 'button.record'],
    ['tabinfo', '.tabs-head'],
  ]) {
    await slow.goto(panel.url());
    const button = slow.locator('#' + trigger);
    const menu = await button.getAttribute('popovertarget');
    await button.evaluate(el => {
      el.popoverTargetElement.addEventListener('toggle', () => window.ready(), { once: true });
    });
    await button.click();
    await slow.waitForSelector('#empty');
    await slow.waitForSelector('#' + menu + ':popover-open ' + item);
    assert.equal(await button.getAttribute('aria-expanded'), 'true', trigger);
    await slow.keyboard.press('Escape');
    await slow.waitForSelector('#' + trigger + '[aria-expanded="false"]');
    assert.equal(await slow.locator('#' + menu + ':popover-open').count(), 0, trigger);
  }
  await slow.close();
  // The local adapter must use the same Pi approval flow as a hosted model.
  for (const action of ['.deny', '#send', '.allow']) {
    await panel.fill('#input', 'press the button');
    await panel.press('#input', 'Enter');
    const card = panel.locator('.approval:not(.allowed):not(.denied)');
    await card.waitFor();
    assert.equal(await site.getAttribute('#buy', 'data-clicks'), null);
    if (action === '#send') await panel.click('#send');
    else await card.locator(action).click();
    await panel.waitForSelector('body:not(.busy)');
    assert.equal(await site.getAttribute('#buy', 'data-clicks'), action === '.allow' ? '1' : null);
  }
  await panel.click('#nav-settings');
  await panel.click('[aria-label="Edit LM Studio"]');
  await panel.waitForSelector('#models-status.ok');
  assert.ok(await panel.isVisible('#key-row input'));

  // Hold the response until Refresh has replaced the draft's catalog.
  const pending = Promise.withResolvers();
  const endpoint = 'http://localhost:1234/v1/chat/completions';
  await panel.route(endpoint, (route) => pending.resolve(route), { times: 1 });
  const sent = panel.waitForRequest(endpoint);
  await panel.click('#provider-try');
  await sent;
  await panel.waitForSelector('#provider-test:not(:empty)');
  await panel.click('#models-find');
  await panel.waitForSelector('#models-status.ok');
  assert.equal(await panel.textContent('#provider-test'), '');
  await (await pending.promise).fulfill({ status: 400 });
  await panel.waitForSelector('#provider-try:enabled');
  assert.equal(await panel.textContent('#provider-test'), '');

  // Test connection has its own error path after model discovery.
  await panel.route(endpoint, (route) => route.fulfill({ status: 403 }), { times: 1 });
  await panel.click('#provider-try');
  await panel.waitForSelector('#provider-test.bad');
  const refusal = await panel.innerText('#provider-test');
  assert.match(refusal, /local server refused access/);
  assert.doesNotMatch(refusal, /ollama/i);

  // Enable authentication on an existing server without replacing its ID.
  const providerId = await panel.getAttribute('#provider-form', 'data-id');
  await panel.fill('#key-row input', 'offline-local');
  await panel.click('#provider-form [type=submit]');
  await panel.waitForSelector('#provider-ready');
  assert.ok(await sw.evaluate(async (id) => {
    const { providers } = await chrome.storage.local.get('providers');
    return providers.length === 1 && providers[0].id === id && !!providers[0].apiKey;
  }, providerId));
  // Credentials are encrypted in storage. Ones an earlier version saved in the clear are converted at startup.
  const raw = () => sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
  assert.doesNotMatch(await raw(), /offline-local/);
  await sw.evaluate(() => chrome.storage.local.set({
    servers: [{ id: 's', name: 'old', url: 'http://localhost:1/mcp?key=plain-address', token: 'plain-token', headers: { 'X-Key': 'plain-header' }, off: true }],
    destinations: [{ id: 'd', name: 'Old hook', url: 'https://hooks.example/plain-hook', headers: 'X-Key: plain-hook', format: 'rows' }],
    'mcpAuth:s': { url: 'https://old.example', access: 'plain-access', refresh: 'plain-refresh', expires: null },
  }));
  assert.match(await raw(), /plain-token/);
  await sw.evaluate(() => chrome.runtime.onStartup.dispatch());
  for (let i = 0; i < 50 && /plain-/.test(await raw()); i++) await panel.waitForTimeout(100);
  assert.doesNotMatch(await raw(), /plain-|offline-local/);
  const reopened = await ctx.newPage();
  await reopened.goto(panel.url());
  await reopened.waitForSelector('#empty'); // drawn once the buttons work
  await reopened.click('#nav-settings');
  await reopened.getByText('hooks.example').first().waitFor({ state: 'attached' });
  await reopened.click('[aria-label="Edit ' + await panel.evaluate(async (id) => (await chrome.storage.local.get('providers')).providers.find((p) => p.id === id).name, providerId) + '"]');
  assert.equal(await reopened.inputValue('#key-row input'), 'offline-local');
  await reopened.close();
  await sw.evaluate(() => chrome.storage.local.remove(['servers', 'destinations', 'mcpAuth:s']));
  await panel.click('#add-provider');
  await panel.check('#provider-options [value=custom]');
  const llama = 'http://127.0.0.1:8080/v1/models';
  await panel.route(llama, (route) => route.fulfill({ status: 401 }), { times: 1 });
  await panel.selectOption('#local-server', { label: 'llama.cpp' });
  await panel.waitForSelector('#models-status.bad');
  assert.match(await panel.innerText('#models-status'), /API key.*above/);
  assert.ok(await panel.isVisible('#key-row input'));
  await panel.route(llama, (route) => route.fulfill(route.request().headers().authorization === 'Bearer offline-local'
    ? { json: { data: [{ id: 'protected-test' }] } } : { status: 401 }), { times: 1 });
  await panel.fill('#key-row input', 'offline-local');
  await panel.press('#key-row input', 'Tab');
  await panel.waitForSelector('#provider-models input[value="protected-test"]:checked');
  // A remote address without https is refused before the key is sent, and cannot be saved.
  let exposed = 0;
  await panel.route('http://models.example/**', (route) => { exposed++; return route.abort(); });
  await panel.fill('#provider-form [name=baseUrl]', 'http://models.example/v1');
  await panel.fill('#key-row input', 'made-up');
  await panel.press('#key-row input', 'Tab');
  await panel.waitForFunction(() => /must use https/.test(document.querySelector('#models-status').textContent));
  await panel.click('#provider-form [type=submit]');
  await panel.waitForFunction(() => /must use https/.test(document.querySelector('#provider-test').textContent));
  assert.ok(await panel.isVisible('#provider-form'));
  assert.equal(exposed, 0);
  await panel.fill('#provider-form [name=baseUrl]', 'http://localhost:1234/v1');
  assert.equal(await panel.inputValue('#key-row input'), '');
  await panel.selectOption('#local-server', { label: 'llama.cpp' });
  await panel.waitForSelector('#provider-models input[value="llama-test"]:checked');
  await panel.click('#provider-form [type=submit]');
  await panel.click('[aria-label="Edit llama.cpp"]');
  assert.ok(await panel.isVisible('#key-row input'));
  assert.equal(await panel.inputValue('#key-row input'), '');
  console.log('PASS onboarding navigation, focus, model setup, local discovery, first chat, reload, approvals, refresh and local authentication');
} finally {
  await ctx.close();
  await fake.close();
}
