// The five ways a hook or a saved style went wrong in review of #43. Each case has its
// own browser, so they run together. Run after a build: node test/hook-edges.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stylePrint } from '../src/panel/grants.js';
import { startFakeServer } from './fake-server.mjs';

const ext = fileURLToPath(new URL('../extension', import.meta.url));
const SETTLED = 1300; // longer than the 750 ms a visit waits before it starts
const css = 'style[data-harness203="css"]';

async function start() {
  const fake = await startFakeServer();
  const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  const url = fake.origin + '/fixture.html';
  await site.goto(url);
  const save = (items) => worker.evaluate((i) => chrome.storage.local.set(i), items);
  const profile = { id: 'test', name: 'Test', api: 'openai-completions', baseUrl: fake.origin + '/v1', modelId: 'fake-model', apiKey: 'offline-test' };
  await save({ profiles: [profile], activeProfileId: profile.id, settings: { termsAccepted: '2026-01-01' } });
  const id = await worker.evaluate(async (origin) => (await chrome.tabs.query({ url: origin + '/*' }))[0].id, fake.origin);
  const page = (msg) => worker.evaluate(([tab, m]) => chrome.tabs.sendMessage(tab, m, { frameId: 0 }), [id, msg]);
  const panel = async () => {
    const ui = await ctx.newPage();
    ui.setDefaultTimeout(8000);
    await ui.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html?tab=' + id);
    await ui.waitForSelector('#chat-view');
    return ui;
  };
  const say = async (ui, text) => { await ui.fill('#input', text); await ui.press('#input', 'Enter'); };
  const runOnLoad = async (ui) => {
    await ui.click('#nav-hooks');
    await ui.click('#hooks-start summary');
    await ui.click('#new-skill-hook');
    await ui.selectOption('#skill-hook-event', 'page:load');
    await ui.selectOption('#skill-hook-name', 'summarize-page');
    await ui.click('#skill-hook-save');
    await ui.waitForSelector('#skill-hook-list strong');
    await ui.click('#nav-chat');
  };
  return { fake, ctx, site, url, save, page, panel, say, runOnLoad, close: async () => { await ctx.close(); await fake.close(); } };
}

const cases = {
  async 'chat reads a page opened from a highlighted link'({ site, url, panel, say, fake }) {
    await site.goto('about:blank');
    await site.goto(url + '#:~:text=Original');
    const ui = await panel();
    await say(ui, 'fixture local analysis');
    await ui.getByText('Done checking local data.', { exact: true }).waitFor();
    const read = fake.stats.lastChat.messages.find((m) => m.role === 'tool');
    assert.doesNotMatch(JSON.stringify(read.content), /page changed/i);
  },

  async 'a load hook runs on a highlighted link'({ site, url, panel, runOnLoad }) {
    const ui = await panel();
    await runOnLoad(ui);
    await site.goto('about:blank');
    await site.goto(url + '#:~:text=Original');
    await ui.getByText('Hook read the fixture.', { exact: true }).waitFor({ timeout: 5000 });
  },

  async 'styles return when the site rebuilds its head, without a fight'({ site, fake, save, page }) {
    const rule = { id: 'a', name: 'Reading', type: 'style', version: 1, enabled: true, events: ['page:load', 'page:navigate'],
      origin: fake.origin, path: '/', css: 'body { background: rgb(12, 34, 56) !important }' };
    rule.sha256 = await stylePrint(rule);
    await save({ styleHooks: [rule] });
    const count = () => site.locator(css).count();
    await site.waitForSelector(css, { state: 'attached' });
    await page({ type: 'tool', name: 'insert_css', args: { css: 'h1 { color: rgb(1, 2, 3) }' } });
    const rebuild = () => site.evaluate(() => {
      const head = document.createElement('head');
      document.head.replaceWith(head);
    });
    for (let i = 0; i < 2; i++) { await rebuild(); await site.waitForTimeout(150); }
    assert.deepEqual(await site.locator(css).allTextContents(), [rule.css, 'h1 { color: rgb(1, 2, 3) }'], 'saved and chat styles both return, in order');
    await page({ type: 'peek', on: true });
    await rebuild();
    await site.waitForTimeout(150);
    assert.equal(await count(), 0, 'the original stays visible while it is held');
    await page({ type: 'peek', on: false });
    assert.equal(await count(), 2);
    await page({ type: 'reset' });
    await rebuild();
    await site.waitForTimeout(150);
    assert.equal(await count(), 0, 'Undo is not reversed');
    // A site that always removes our style wins, and the panel is told the truth.
    await site.reload();
    await site.waitForSelector(css, { state: 'attached' });
    await site.evaluate((sel) => {
      window.removed = 0;
      const strip = () => document.querySelectorAll(sel).forEach((el) => { window.removed++; el.remove(); });
      new MutationObserver(strip).observe(document.documentElement, { childList: true, subtree: true });
      strip();
    }, css);
    await site.waitForTimeout(500);
    const removed = await site.evaluate(() => window.removed);
    assert.ok(removed > 1 && removed <= 6, 'restores stop after a few tries, saw ' + removed);
    assert.deepEqual((await page({ type: 'status' })).applied, [], 'a style that is gone is not reported as applied');
  },

  async 'a load hook missed while recording does not run on a later link'({ site, url, panel, runOnLoad, fake }) {
    const ui = await panel();
    await runOnLoad(ui);
    await site.goto(url);
    await ui.evaluate(() => {
      document.getElementById('routines').click();
      document.querySelector('#routines-menu .record').click();
    });
    await ui.waitForSelector('#rec-cancel:visible');
    await site.waitForTimeout(SETTLED);
    await ui.click('#rec-cancel');
    assert.equal(fake.stats.chat, 0, 'recording began before the hook could start');
    await site.evaluate(() => history.pushState({}, '', '/later'));
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 0);
  },

  async 'a refused key is named when drafting a hook, once'({ panel, say }) {
    const ui = await panel();
    await ui.route('**/v1/chat/completions', (r) => r.fulfill({ status: 401, json: { error: { message: 'Bad key' } } }));
    await ui.click('#nav-hooks');
    await ui.fill('#hook-when', 'this page loads');
    await ui.fill('#hook-do', 'Suggest Summarize page');
    await ui.click('#hook-submit');
    await ui.locator('#hook-problem').getByText(/did not accept the key/).waitFor({ timeout: 5000 });
    await ui.click('#nav-chat');
    await say(ui, '/hook Suggest Summarize page when this page loads');
    await ui.locator('#messages').getByText(/did not accept the key/).first().waitFor();
    await ui.waitForTimeout(400);
    assert.equal(await ui.locator('#messages .note.error, #messages .error').count(), 1);
  },

  async 'a saved routine keeps its slash command'({ save, panel, say, fake }) {
    await save({ routines: [{ id: 'r', name: 'Translate', description: '', steps: ['Click the button “Buy now”.'], recorded: [], site: '', startUrl: '', createdAt: 1 }] });
    const ui = await panel();
    await say(ui, '/translate');
    await ui.locator('.approval').getByText('Run “Translate”?').waitFor({ timeout: 4000 });
    assert.equal(fake.stats.chat, 0);
    await ui.close();
    // A suggested skill of that name must still mean the skill.
    const next = await panel();
    await next.click('#nav-hooks');
    await next.fill('#hook-when', 'this page loads');
    await next.fill('#hook-do', 'Suggest Summarize page and Translate');
    await next.click('#hook-submit');
    await next.waitForSelector('#hook-preview:visible');
    await next.click('#hook-submit');
    await next.click('#nav-chat');
    await next.locator('#hook-shortcuts button', { hasText: 'Translate' }).first().click();
    assert.match(await next.inputValue('#input'), /Use the skill .translate/);
  },
};

const only = process.argv[2];
const names = Object.keys(cases).filter((n) => !only || n.includes(only));
let failed = 0;
// Three browsers at a time, so a busy computer does not stall the clicks.
const queue = [...names];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let name; (name = queue.shift());) {
    const t = await start();
    try {
      await cases[name](t);
      console.log('PASS  ' + name);
    } catch (e) {
      failed++;
      console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 6).join('\n      '));
    } finally {
      await t.close();
    }
  }
}));
console.log(`${names.length - failed} of ${names.length} passed.`);
process.exit(failed ? 1 : 0);
