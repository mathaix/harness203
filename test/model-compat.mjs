// Store CI on any platform. Exercise the built panel and Pi with a synthetic
// plan. Never touch the native host, Keychain, a real profile or a provider.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { planStream } from './plan-stream.mjs';

const ext = resolve(process.argv[2] ?? 'extension');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [
  '--host-resolver-rules=MAP * ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext,
] });
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const models = ['future-' + crypto.randomUUID(), 'another-' + crypto.randomUUID()];
  const requests = [];
  let reject = true, error;
  let expectedTool;
  await ctx.route(/^https?:/, route => {
    const req = route.request();
    if (req.url() === 'https://example.test/') return route.fulfill({ contentType: 'text/html', body: '<title>Test</title>Read this' });
    if (req.url() !== 'https://api.openai.com/v1/responses') return route.abort();
    const payload = req.postDataJSON();
    const n = requests.push(payload);
    if (error && payload.tools) {
      expectedTool = payload.tools[0].name;
      return route.fulfill({ status: 400, json: { error } });
    }
    if (!reject && payload.tools) return route.fulfill({ status: 400, json: { error: {
      code: 'unsupported_parameter', param: 'tools',
    } } });
    if (reject && !payload.tools) return route.fulfill({ status: 400, json: { error: {
      code: 'unsupported_parameter', param: 'input[0].tools', message: 'private provider text',
    } } });
    const item = payload.input.at(-1).type === 'function_call_output'
      ? { type: 'message', id: 'msg_' + n, role: 'assistant', content: [{ type: 'output_text', text: 'Tool check complete.', annotations: [] }] }
      : { type: 'function_call', id: 'fc_' + n, call_id: 'call_' + n, name: 'read_text', arguments: '{}' };
    return route.fulfill({ contentType: 'text/event-stream', body: planStream(item, n) });
  });
  const site = await ctx.newPage();
  await site.goto('https://example.test/');
  const tab = await sw.evaluate(async models => {
    await chrome.storage.local.set({
      settings: { termsAccepted: '2026-01-01', history: false },
      providers: [{ id: 'plan', name: 'ChatGPT subscription', api: 'openai-responses', auth: 'chatgpt',
        baseUrl: 'https://api.openai.com/v1', slot: 'fixture', models, sees: [] }],
      activeModel: { providerId: 'plan', modelId: models[0], plan: true },
    });
    return (await chrome.tabs.query({ url: 'https://example.test/' }))[0].id;
  }, models);
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  await page.addInitScript(() => {
    chrome.runtime.connectNative = () => { throw Error('Unexpected login'); };
    chrome.runtime.sendNativeMessage = async (_, { op, slot }) => {
      if (op !== 'get' || slot !== 'fixture') throw Error('Unexpected companion request');
      return { value: { tokens: { expires: Date.now() + 3600000, access_token: 'offline-test' } } };
    };
  });
  await page.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  async function ask(id) {
    const start = requests.length;
    const replies = page.getByText('Tool check complete.', { exact: true });
    const prior = await replies.count();
    await page.fill('#input', 'Read this page ' + start);
    await page.press('#input', 'Enter');
    await replies.nth(prior).waitFor();
    await page.waitForSelector('body:not(.busy)');
    const sent = requests.slice(start);
    assert.ok(sent.length >= 2 && sent.every(p => p.model === id && p.store === false));
    assert.match(JSON.stringify(sent.at(-1).input.at(-1)), /Read this/);
    return sent;
  }
  const first = await ask(models[0]);
  assert.equal(first.length, 3);
  const [group, ...input] = first[0].input;
  assert.equal(group.type, 'additional_tools');
  assert.ok(group.tools.length && group.tools.every(t => t.strict === false));
  assert.deepEqual(first[1], { ...first[0], tools: group.tools, input });
  assert.deepEqual(first[2].tools, group.tools);
  const cache = await sw.evaluate(async () => (await chrome.storage.local.get('modelCompatibility')).modelCompatibility);
  assert.equal(cache.length, 1);
  assert.deepEqual(Object.keys(cache[0]).sort(), ['id', 'rule', 'until']);
  assert.match(cache[0].id, /^[a-f0-9]{64}$/);
  await page.reload();
  const again = await ask(models[0]);
  assert.equal(again.length, 2);
  assert.ok(again[0].tools.length);
  const cached = () => sw.evaluate(async () => (await chrome.storage.local.get('modelCompatibility')).modelCompatibility);
  async function expectRejection(reason, attempts) {
    error = { ...reason, message: 'private provider text' };
    const previous = requests.length;
    await page.reload();
    await page.fill('#input', 'Reject this request');
    await page.press('#input', 'Enter');
    await page.locator('#messages .error').first().waitFor();
    await page.waitForSelector('body:not(.busy)');
    assert.equal(requests.length - previous, attempts);
    error = undefined;
    const text = await page.innerText('#messages');
    assert.doesNotMatch(text, /private provider text/);
    return text;
  }
  assert.match(await expectRejection({ code: 'context_length_exceeded' }, 1), /conversation is too long/);
  assert.deepEqual(await cached(), cache, 'unrelated errors leave the rule and its expiry intact');
  // Both a cached and a freshly moved tool group can be rejected.
  const invalid = { code: 'invalid_function_parameters', param: 'tools[0].parameters' };
  for (const reset of [false, true]) {
    if (reset) await sw.evaluate(() => chrome.storage.local.remove('modelCompatibility'));
    const text = await expectRejection(invalid, reset ? 2 : 1);
    assert.ok(text.includes('“' + expectedTool + '”'), 'name the tool on the wire');
    if (!reset) assert.deepEqual(await cached(), cache);
    await page.reload();
    assert.equal((await ask(models[0])).length, reset ? 3 : 2);
  }
  reject = false;
  const changed = await ask(models[0]);
  assert.equal(changed.length, 3);
  assert.ok(changed[0].tools.length);
  assert.deepEqual(changed[1].input[0].tools, changed[0].tools);
  assert.equal((await sw.evaluate(async () => (await chrome.storage.local.get('modelCompatibility')).modelCompatibility)).length, 0);
  // Relearn the correction and prove it stays with the first model.
  reject = true;
  assert.equal((await ask(models[0])).length, 3);
  reject = false;
  await page.click('#model');
  await page.click('#model-menu [data-model="' + models[1] + '"]');
  await page.waitForFunction(id => document.querySelector('#model-name').textContent.startsWith(id), models[1]);
  const next = await ask(models[1]);
  assert.equal(next.length, 2);
  assert.ok(next.every(p => !p.tools && p.input[0].tools.every(t => t.strict === false)));
  assert.doesNotMatch(await page.innerText('body'), /private provider text/);
  console.log('PASS unknown models, one corrected request, real read_text result, reload and model isolation');
} finally {
  await ctx.close();
}
