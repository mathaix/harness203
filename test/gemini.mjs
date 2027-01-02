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
  const api = 'https://generativelanguage.googleapis.com/v1beta/models';
  const key = 'offline-gemini-fixture';
  const answer = (part, stop = true) => 'data: ' + JSON.stringify({
    candidates: [{ content: { role: 'model', parts: [part] }, ...(stop ? { finishReason: 'STOP' } : {}) }],
    usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 12, totalTokenCount: 42 },
  }) + '\n\n';
  const model = (name, methods = ['generateContent']) => ({ name: 'models/' + name, supportedGenerationMethods: methods });
  let catalog = 400, pageCount = 0, calls = 0, leaked = false, unexpected = false;
  let hasImage = false, hasRead = false, hasTools = false;
  const held = Promise.withResolvers();
  let probes = 0;
  await ctx.route(/^https?:/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === fake.origin) return route.continue();
    if (!url.href.startsWith(api) || req.headers()['x-goog-api-key'] !== key) {
      unexpected = true;
      return route.abort();
    }
    leaked ||= url.href.includes(key) || (req.postData() ?? '').includes(key);
    if (req.method() === 'GET' && url.origin + url.pathname === api) {
      if (catalog === 200) return route.fulfill({ json: { models: [model('gemini-embedding-001')] } });
      if (catalog) return route.fulfill({ status: catalog, json: { error: { message: key } } });
      pageCount++;
      if (!url.searchParams.has('pageToken')) return route.fulfill({ json: {
        models: [model('gemini-2.5-flash'), model('gemini-embedding-001', ['embedContent']), model('gemini-live-test'),
          model('gemini-2.5-preview-tts'), model('gemini-3-pro-image-preview'), model('gemma-3'), model('gemini-4-live'),
          model('gemini-disabled', ['countTokens'])], nextPageToken: 'next+/=' } });
      assert.equal(url.searchParams.get('pageToken'), 'next+/=');
      return route.fulfill({ json: { models: [model('gemini-2.5-flash'), model('gemini-3-flash-preview'),
        ...Array.from({ length: 8 }, (_, i) => model('gemini-2.5-pro-' + i))] } });
    }
    if (req.method() !== 'POST' || url.origin + url.pathname !== api + '/gemini-3-flash-preview:streamGenerateContent') {
      unexpected = true;
      return route.abort();
    }
    const payload = req.postDataJSON();
    if (payload.tools?.[0]?.functionDeclarations?.[0]?.name === 'check_connection') {
      probes++;
      assert.equal(payload.tools[0].functionDeclarations.length, 1);
      assert.doesNotMatch(JSON.stringify(payload), /Original heading|fixture.html/);
      return route.fulfill({ contentType: 'text/event-stream', body: answer({ text: 'ready' }) });
    }
    const parts = payload.contents.flatMap(c => c.parts);
    hasTools ||= payload.tools?.[0]?.functionDeclarations?.some(t => t.name === 'read_text');
    hasRead ||= parts.some(p => p.functionResponse?.name === 'read_text' && JSON.stringify(p).includes('Original heading'));
    const image = parts.flatMap(p => p.functionResponse?.parts ?? [p]).find(p => p.inlineData?.mimeType === 'image/jpeg');
    hasImage ||= !!image?.inlineData.data?.startsWith('/9j/');
    calls++;
    if (calls === 4) return held.resolve(route);
    if (calls >= 5) return route.fulfill({ status: 429, json: { error: { message: key } } });
    const body = calls < 3 ? answer({ functionCall: { name: calls === 1 ? 'read_text' : 'look', args: {} },
      thoughtSignature: 'dGVzdA==' }) : answer({ text: 'Gemini ' }, false) + answer({ text: 'finished.' });
    return route.fulfill({ contentType: 'text/event-stream', body });
  });
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await panel.click('#terms-accept');
  await panel.click('#nav-docs');
  await panel.fill('#docs-search', 'Gemini');
  await panel.waitForSelector('#doc-model-help[open] .doc-body');
  await panel.click('#doc-providers [aria-label="Set up Google Gemini"]');
  assert.ok(await panel.isChecked('#provider-options [value=gemini]'));
  assert.equal(await panel.getAttribute('#provider-help a', 'href'), 'https://aistudio.google.com/apikey');
  assert.ok(await panel.isHidden('#provider-advanced'));
  await panel.fill('#key-row input', key);
  await panel.press('#key-row input', 'Tab');
  await panel.waitForSelector('#models-status.bad');
  assert.match(await panel.innerText('#models-status'), /AI Studio key/);
  catalog = 429;
  await panel.click('#models-find');
  await panel.waitForFunction(() => document.querySelector('#models-status').textContent.includes('quota'));
  catalog = 200;
  await panel.click('#models-find');
  await panel.waitForFunction(() => document.querySelector('#models-status').textContent.includes('No Gemini chat models'));
  catalog = 0;
  await panel.click('#models-find');
  await panel.waitForSelector('#models-status.ok');
  assert.equal(await panel.locator('#provider-models input').count(), 10);
  await panel.fill('#model-filter', '3-flash');
  await panel.check('#provider-models input[value="gemini-3-flash-preview"]');
  await panel.click('#models-find');
  await panel.waitForSelector('#models-status.ok');
  assert.equal(pageCount, 4);
  assert.equal(await panel.inputValue('#provider-models input:checked'), 'gemini-3-flash-preview');
  await panel.click('#provider-form button[type=submit]');
  await panel.waitForSelector('#providers-list .provider-mark.gemini');
  await panel.waitForSelector('#provider-ready.ok');
  assert.equal(probes, 1);
  assert.equal(calls, 0);
  await panel.click('#provider-go-chat');
  await panel.click('#model');
  await panel.waitForSelector('#model-menu .provider-mark.gemini');
  await panel.click('#model-menu [data-model="gemini-3-flash-preview"]');
  async function ask(prompt) {
    await panel.fill('#input', prompt);
    await panel.press('#input', 'Enter');
  }
  await ask('Read and look at the page');
  await panel.getByText('Gemini finished.', { exact: true }).first().waitFor();
  assert.ok(hasTools && hasRead && hasImage);
  await panel.waitForSelector('body:not(.busy)');
  const nextRequest = panel.waitForRequest(req => req.method() === 'POST' && req.url().startsWith(api));
  await ask('Stop while waiting');
  await nextRequest;
  await panel.click('#send');
  await panel.waitForSelector('body:not(.busy)');
  await (await held.promise).abort();
  await ask('Simulate a quota error');
  await panel.getByText(/Gemini reached a usage limit/).first().waitFor();
  assert.equal(calls, 7, 'two bounded retries after a quota response');
  assert.ok(!leaked && !unexpected);
  assert.ok(!(await panel.innerText('body')).includes(key));
  assert.ok(!(await site.innerText('body')).includes(key));
  assert.ok(await sw.evaluate(async (testKey) => {
    const saved = await chrome.storage.local.get(null);
    return !!saved.providers[0].apiKey && !JSON.stringify(saved).includes(testKey);
  }, key));
  console.log('PASS Gemini discovery, selection, streaming, tools, screenshot, Stop, error recovery and key isolation');
} finally {
  await ctx.close();
  await fake.close();
}
