// Exercise a clean profile. Never contact a real model or scan local services.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = resolve('extension');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium',
  viewport: { width: 360, height: 760 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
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
  await panel.click('#terms-accept');
  await panel.waitForSelector('#router-login');
  await panel.waitForFunction(() => getComputedStyle(document.querySelector('.provider-mark.openrouter')).maskImage !== 'none');
  await panel.evaluate(() => document.fonts.ready);
  if (process.env.HARNESS203_SHOTS) await panel.waitForTimeout(150);
  await shot('first');
  await panel.setViewportSize({ width: 320, height: 680 });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await shot('narrow');
  assert.equal(await panel.innerText('#settings-view h2'), 'Connect a model');
  assert.ok(await panel.isHidden('#destinations-group'));
  await panel.click('#settings-view [data-back]');
  await panel.waitForSelector('#empty .setup');
  await panel.click('#nav-settings');
  assert.ok(await panel.isVisible('#add-provider'));
  await panel.click('#nav-chat');
  await panel.click('#empty .setup');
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
  await panel.check('#provider-options [value=ollama]');
  assert.equal(await panel.inputValue('#key-row input'), '');
  assert.deepEqual(requests, []);
  await panel.click('#models-find');
  await panel.waitForSelector('#ollama-command');
  assert.ok((await panel.innerText('#ollama-command')).includes(new URL(sw.url()).host));
  await shot('ollama-recovery');
  await panel.selectOption('#local-server', { label: 'llama.cpp' });
  await panel.waitForSelector('#provider-models input[value="llama-test"]:checked');
  await panel.selectOption('#local-server', { label: 'LM Studio' });
  await panel.waitForSelector('#provider-models input[value="studio-test"]:checked');
  assert.equal(await panel.inputValue('#provider-models input:checked'), 'studio-test');
  assert.deepEqual(requests, ['http://localhost:11434/v1/models', 'http://127.0.0.1:8080/v1/models', 'http://localhost:1234/v1/models']);
  await shot('studio');
  await panel.click('#provider-try');
  await panel.waitForSelector('#provider-test.ok');
  assert.equal(fake.stats.chat, 1);
  assert.doesNotMatch(JSON.stringify(fake.stats.lastChat.messages), /fixture.html|harness203 test page/);
  await panel.click('#provider-form button[type=submit]');
  await panel.waitForSelector('#provider-go-chat');
  await shot('ready');
  await panel.click('#provider-go-chat');
  await panel.waitForSelector('#empty .ideas button');
  assert.equal(await panel.innerText('#model-name'), 'studio-test');
  assert.equal(fake.stats.chat, 1);
  await panel.locator('#empty .ideas button').first().click();
  await panel.waitForSelector('#clear:enabled');
  assert.match(JSON.stringify(fake.stats.lastChat.messages), /harness203 test page/);
  await panel.reload();
  await panel.waitForSelector('#chat-view');
  assert.equal(await panel.innerText('#model-name'), 'studio-test');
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
  console.log('PASS clean install, skip, local discovery, private test, first chat, reload, decline, Stop and approval');
} finally {
  await ctx.close();
  await fake.close();
}
