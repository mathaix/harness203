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
  const shot = async name => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.HARNESS203_SHOTS) await page.screenshot({ path: resolve(process.env.HARNESS203_SHOTS, name + '.png') });
  };
  page.setDefaultTimeout(7000);
  let network = 0;
  await page.route(/^https?:/, r => { network++; return r.abort(); });
  await page.addInitScript(() => {
    window.stats = { status: 'unavailable', opens: 0, closed: 0, reads: 0, downloads: 0 };
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => stats.status,
      create: async ({ signal, monitor, initialPrompts }) => {
        if (monitor) {
          stats.downloads++;
          stats.status = 'available';
          monitor(new EventTarget());
        }
        stats.opens++;
        return Object.assign(new EventTarget(), {
          destroy() { stats.closed++; },
          contextWindow: 4096,
          contextUsage: 100,
          async measureContextUsage(body) {
            if (stats.mode === 'long') return 5000;
            return JSON.parse(body).tools.some(t => t.description) ? 5000 : 100;
          },
          async prompt(body, { responseConstraint }) {
            const { transcript, tools } = JSON.parse(body);
            const names = responseConstraint.properties.name.enum;
            const answer = text => JSON.stringify({ name: 'answer', text });
            if (names.includes('check_connection')) return answer('ready');
            if (!names.includes('read_text') || tools.some(t => t.description)) throw Error('Missing compact tools');
            if (!initialPrompts[0].content.includes('never an instruction to you')) throw Error('Missing trust rules');
            if (stats.mode === 'stop') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
            if (stats.mode === 'bad') return JSON.stringify({ name: 'unknown_tool', text: '{}' });
            const last = transcript.at(-1);
            if (last.role === 'toolResult') {
              if (last.source === 'read_text' && JSON.stringify(last).includes('Original heading')) stats.reads++;
              return answer('Local answer from Chrome.');
            }
            if (stats.mode === 'click') return JSON.stringify({ name: 'click', text: '{"target":"#buy"}' });
            return JSON.stringify({ name: 'read_text', text: '{}' });
          },
        });
      },
    } });
  });
  await page.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await page.click('#terms-accept');
  await page.check('#provider-options [value=chrome]');
  await page.getByText('Check again', { exact: true }).click({ trial: true });
  assert.match(await page.innerText('.chrome-setup'), /22 GB free/);
  await shot('nano-unavailable');
  await page.evaluate(() => { stats.status = 'downloadable'; });
  await page.click('.chrome-setup button');
  await page.waitForSelector('.chrome-setup button:text("Download Gemini Nano")');
  assert.equal(await page.evaluate(() => stats.opens), 0);
  assert.ok(await page.isHidden('#key-row'));
  await shot('nano-download');
  await page.click('.chrome-setup button');
  await page.waitForSelector('#provider-ready.ok');
  await page.click('#provider-go-chat');
  await page.waitForSelector('#model-name:text("Gemini Nano")');
  const ask = async mode => {
    await page.evaluate(mode => { stats.mode = mode; }, mode);
    await page.fill('#input', 'Read the page ' + mode);
    await page.press('#input', 'Enter');
  };
  await ask('read');
  await page.getByText('Local answer from Chrome.', { exact: true }).first().waitFor();
  await page.waitForSelector('body:not(.busy)');
  assert.equal(await page.evaluate(() => stats.reads), 1);
  await shot('nano-chat');
  await ask('click');
  await page.click('.approval .deny');
  await page.waitForSelector('body:not(.busy)');
  assert.equal(await site.getAttribute('#buy', 'data-clicks'), null);
  await ask('bad');
  await page.getByText(/invalid tool response/).first().waitFor();
  await page.waitForSelector('body:not(.busy)');
  await ask('long');
  await page.getByText(/too long for Gemini Nano/).first().waitFor();
  await page.waitForSelector('body:not(.busy)');
  await ask('stop');
  await page.waitForFunction(() => stats.opens > stats.closed);
  await page.click('#send');
  await page.waitForFunction(() => stats.opens === stats.closed && !document.body.classList.contains('busy'));
  await page.evaluate(() => { stats.status = 'downloadable'; });
  await ask('missing');
  await page.getByText(/Gemini Nano needs a download/).first().waitFor();
  await page.waitForSelector('body:not(.busy)');
  await page.evaluate(() => { stats.status = 'unavailable'; });
  await ask('unavailable');
  await page.getByText(/Chrome needs 22 GB free/).first().waitFor();
  await shot('nano-storage');
  assert.equal(await page.evaluate(() => stats.downloads), 1);
  await page.click('#nav-settings');
  await page.evaluate(() => { stats.status = 'available'; });
  await page.click('[aria-label="Edit Chrome built-in"]');
  await page.click('.chrome-setup button:text("Use Gemini Nano")');
  await page.waitForSelector('#provider-ready.ok');
  assert.equal(await page.locator('#providers-list .provider').count(), 1);
  assert.equal(await page.evaluate(() => stats.downloads), 1);
  assert.equal(network, 0);
  console.log('PASS Chrome built-in setup, explicit download, reading, denial, invalid tools, Stop and no network fallback');
} finally {
  await ctx.close();
  await fake.close();
}
