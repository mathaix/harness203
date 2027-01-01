// Exercise the real provider form and agent in Chromium without a model
// download, an API account or a request to a remote server.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = resolve(process.argv[2] ?? 'extension');
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true,
  viewport: { width: 360, height: 760 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
  const tab = await sw.evaluate(async url => (await chrome.tabs.query({ url }))[0].id, site.url());
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const host = process.env.APPLE_TEST_HOST;
  let network = 0;
  await page.route(/^https?:/, r => { network++; return r.abort(); });
  // Optional local smoke test. Drive an extracted helper with synthetic
  // input through a test port without installing it or changing Chrome.
  if (host) {
    const { spawnSync } = await import('node:child_process');
    await page.exposeFunction('localApple', payload => {
      const data = Buffer.from(JSON.stringify(payload)), length = Buffer.alloc(4);
      length.writeUInt32LE(data.length);
      const child = spawnSync(host, ['chrome-extension://hpheplhncejknajfdemooicnoafnligl/'],
        { input: Buffer.concat([length, data]), timeout: 30000 });
      assert.equal(child.status, 0);
      assert.equal(child.stdout.readUInt32LE(), child.stdout.length - 4);
      const result = JSON.parse(child.stdout.subarray(4));
      console.log(payload.op, data.length, payload.tools?.length, result.error ?? result.text?.slice(0, 90));
      return result;
    });
  }
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { value: { platform: 'macOS' } });
    window.stats = { calls: 0, grants: 0, closed: 0 };
    chrome.permissions.request = async ({ permissions }) =>
      permissions.join() === 'nativeMessaging' && ++stats.grants > 1;
    chrome.runtime.sendNativeMessage = () => { throw Error('Wrong transport'); };
    chrome.runtime.connectNative = name => {
      if (name !== 'com.claramap.harness203.apple') throw Error('Wrong host');
      stats.calls++;
      let send, drop;
      return {
        onMessage: { addListener(fn) { send = fn; } },
        onDisconnect: { addListener(fn) { drop = fn; } },
        disconnect() { stats.closed++; },
        async postMessage(payload) {
          if (stats.calls === 1) return drop();
          if (stats.calls === 2) return send({ error: 'disabled' });
          if (window.localApple) return send(await window.localApple(payload));
          if (payload.op === 'status') return send({ available: true });
          if (!payload.instructions.includes('untrusted data')) return drop();
          const answer = (text, name = 'answer') => send({ text: JSON.stringify({ name, text }) });
          if (payload.tools.includes('check_connection')) return answer('ready');
          if (!payload.tools.includes('read_text') || payload.tools.length > 6) return drop();
          if (stats.fail) return send({ error: 'context' });
          const last = JSON.parse(payload.prompt).transcript.at(-1);
          if (last.role === 'toolResult') {
            if (!stats.click && (last.source !== 'read_text' || !JSON.stringify(last).includes('Original heading'))) return drop();
            return answer('Local result from Apple.');
          }
          if (stats.click) return answer('{"target":"#buy"}', 'click');
          answer('{}', 'read_text');
        },
      };
    };
  });
  await page.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await page.click('#terms-accept');
  await page.check('#provider-options [value=apple]');
  if (process.env.HARNESS203_SHOTS) {
    await page.evaluate(() => { document.querySelector('#settings-view').scrollTop = 0; });
    await page.screenshot({ path: resolve(process.env.HARNESS203_SHOTS, 'apple.png') });
  }
  const action = page.locator('.chrome-setup button');
  assert.equal(await page.evaluate(() => stats.calls + stats.grants), 0);
  assert.ok(await page.isHidden('#key-row'));
  await action.click();
  await page.getByText(/Allow Chrome to connect to the Apple helper/).waitFor();
  assert.equal(await page.evaluate(() => stats.calls), 0);
  await action.click();
  await page.getByText(/Couldn’t reach the Harness203 Apple helper/).waitFor();
  await action.click();
  await page.getByText(/Turn on Apple Intelligence/).waitFor();
  await action.click();
  await page.waitForSelector('#provider-ready.ok');
  await page.click('#provider-go-chat');
  await page.waitForSelector('#model-name:text("Apple Intelligence")');
  const ask = async message => {
    await page.fill('#input', message);
    await page.press('#input', 'Enter');
  };
  if (host) {
    await ask('What is two plus three? Reply with just the number.');
    await page.getByText(/^5\.?$/).first().waitFor({ timeout: 30000 });
  } else {
    await ask('Read this page.');
    await page.getByText('Local result from Apple.', { exact: true }).first().waitFor();
    await page.waitForSelector('body:not(.busy)');
    await page.evaluate(() => { stats.click = true; });
    await ask('Click Buy.');
    await page.click('.approval .deny');
    await page.waitForSelector('body:not(.busy)');
    await page.evaluate(() => { stats.fail = true; });
    await ask('Read again.');
    await page.getByText(/too long for Apple Intelligence/).first().waitFor();
  }
  assert.ok(await page.evaluate(() => stats.closed === stats.calls));
  assert.equal(network, 0);
  console.log('PASS Apple Intelligence setup, denied permission, missing helper, model and no network fallback');
} finally {
  await ctx.close();
  await fake.close();
}
