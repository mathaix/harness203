// Browser regressions found in review of #43. Each case has its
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
  const panel = async (tabId = id) => {
    const ui = await ctx.newPage();
    ui.setDefaultTimeout(8000);
    await ui.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html?tab=' + tabId);
    await ui.waitForSelector('#chat-view');
    return ui;
  };
  const say = async (ui, text) => { await ui.fill('#input', text); await ui.press('#input', 'Enter'); };
  // A section is described, and the fake model drafts exactly this. One model call.
  const describe = async (ui, rule, save = true) => {
    await ui.fill('#hook-text', 'Exactly ' + JSON.stringify(rule));
    await ui.click('#hook-submit');
    await ui.waitForSelector('#hook-preview:visible');
    if (save) await ui.click('#hook-submit');
  };
  const runOnLoad = async (ui, { name = 'summarize-page', path } = {}) => {
    await ui.click('#nav-hooks');
    if (path) await describe(ui, { event: 'page:load', path, action: 'run', skills: [name] });
    else {
      await ui.click('#new-page-hook');
      await ui.selectOption('#skill-hook-event', 'page:load');
      await ui.selectOption('#skill-hook-do', name);
      await ui.click('#skill-hook-save');
    }
    await ui.waitForSelector('#skill-hook-list strong');
    await ui.click('#nav-chat');
  };
  return { fake, ctx, worker, site, url, save, page, panel, say, describe, runOnLoad, close: async () => { await ctx.close(); await fake.close(); } };
}

const cases = {
  async 'an inline route change checks the opening path before starting a load hook'({ site, fake, panel, runOnLoad }) {
    const ui = await panel();
    await runOnLoad(ui, { path: '/fixture.html' });
    const before = fake.stats.chat;
    await site.route('**/start', r => r.fulfill({ contentType: 'text/html',
      body: '<script>history.replaceState({}, "", "/fixture.html/story")</script><h1>Original heading</h1>' }));
    await site.goto(fake.origin + '/start');
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, before, 'the original path was outside the approved section');
    await ui.click('#nav-hooks');
    await ui.locator('#skill-hook-list').getByText('Edit').click();
    await ui.selectOption('#skill-hook-event', 'page:navigate');
    await ui.click('#skill-hook-save');
    await ui.click('#nav-chat');
    await site.goto(fake.origin + '/start');
    await ui.getByText('Hook read the fixture.', { exact: true }).waitFor();
    assert.match(await ui.innerText('#messages'), /Path changed/);
    assert.equal(fake.stats.chat, before + 2, 'one read and one answer');
  },

  async 'narrowing a saved style leaves a site-wide skill on by default'({ site, save, panel, runOnLoad }) {
    await save({ agentSkills: [{ name: 'fixture-highlighter', description: 'Highlight headings', body: 'Highlight the heading', servers: [] }] });
    const ui = await panel();
    await runOnLoad(ui, { name: 'fixture-highlighter' });
    await site.reload();
    await ui.click('#keep-style');
    const box = ui.locator('#style-sources input');
    assert.equal(await box.isChecked(), true);
    await ui.selectOption('#style-range', 'section');
    await ui.fill('#style-path', '/fixture.html');
    assert.equal(await box.isChecked(), false);
    assert.match(await ui.innerText('#style-cost'), /still run/);
    await ui.selectOption('#style-range', 'site');
    assert.equal(await box.isChecked(), true);
    await ui.selectOption('#style-range', 'section');
    await ui.click('#style-save');
    await ui.waitForSelector('#style-editor', { state: 'hidden' });
    const { skillHooks, styleHooks } = await ui.evaluate(() => chrome.storage.local.get(['skillHooks', 'styleHooks']));
    assert.equal(skillHooks[0].enabled, true);
    assert.equal(styleHooks[0].path, '/fixture.html');
  },

  async 'another panel can save a shortcut without stopping an unrelated run'({ site, url, panel, describe, runOnLoad, ctx, worker }) {
    const ui = await panel();
    await runOnLoad(ui, { path: '/fixture.html' });
    const second = await ctx.newPage();
    await second.goto(url + '?other');
    await second.evaluate(() => history.replaceState({}, '', '/books'));
    const id = await worker.evaluate(async url => (await chrome.tabs.query({ url }))[0].id, second.url());
    const other = await panel(id);
    await other.click('#nav-hooks');
    await describe(other, { path: '/books', skills: ['translate'] }, false);

    const release = Promise.withResolvers();
    await ui.route('**/v1/chat/completions', async r => { await release.promise; await r.continue(); });
    const requested = ui.waitForRequest('**/v1/chat/completions');
    await site.reload();
    await requested;
    await other.click('#hook-submit');
    await ui.click('#nav-hooks');
    await ui.locator('#skill-hook-list').getByText('Show a button for Translate', { exact: true }).waitFor();
    release.resolve();
    await ui.waitForSelector('body:not(.busy)');
    assert.match(await ui.innerText('#skill-hook-result'), /Ran Summarize page/);

    // Editing the active grant must still stop its model request.
    const held = ui.waitForRequest('**/v1/chat/completions');
    await ui.route('**/v1/chat/completions', () => {});
    await site.reload();
    await held;
    if (!await other.isVisible('#hooks-view')) await other.click('#nav-hooks');
    await other.locator('#skill-hook-list .saved-style').filter({ hasText: 'Summarize page' }).getByRole('switch').click();
    await ui.waitForSelector('body:not(.busy)');
    assert.match(await ui.innerText('#skill-hook-result'), /Stopped Summarize page/);
  },

  async 'Review and Save explain a busy panel and recover with the draft intact'({ site, panel, runOnLoad }) {
    const ui = await panel();
    await runOnLoad(ui);
    await ui.click('#nav-hooks');
    await ui.fill('#hook-text', 'Suggest Translate when this page loads');
    for (const label of ['Review hook', 'Save hook']) {
      const release = Promise.withResolvers();
      await ui.route('**/v1/chat/completions', async r => { await release.promise; await r.continue(); }, { times: 1 });
      const requested = ui.waitForRequest('**/v1/chat/completions');
      await site.reload();
      await requested;
      assert.equal(await ui.innerText('#hook-submit'), label);
      assert.equal(await ui.isDisabled('#hook-submit'), true);
      assert.equal(await ui.isVisible('#hook-busy'), true);
      release.resolve();
      await ui.waitForSelector('#hook-submit:enabled');
      assert.equal(await ui.isVisible('#hook-busy'), false);
      if (label === 'Review hook') {
        await ui.click('#hook-submit');
        await ui.waitForSelector('#hook-preview:visible');
      } else assert.equal(await ui.isVisible('#hook-preview'), true);
    }
  },

  async 'a paused hook can be turned off without enabling it first'({ site, panel, save, runOnLoad, fake }) {
    const ui = await panel();
    await runOnLoad(ui);
    await ui.click('#nav-hooks');
    await save({ agentSkillsOff: ['summarize-page'] });
    const list = ui.locator('#skill-hook-list');
    await list.getByText(/Paused/).waitFor();
    await list.getByRole('switch').click({ timeout: 2000 });
    await list.getByText('Off', { exact: true }).waitFor();
    // Turning it back on needs a new look while its skill is unavailable.
    await list.getByRole('switch').click();
    await ui.waitForSelector('#skill-hook-editor[open]');
    assert.equal(await ui.isDisabled('#skill-hook-save'), true);
    await ui.click('#skill-hook-cancel');
    assert.equal(await list.getByRole('switch').isChecked(), false);
    await save({ agentSkillsOff: [] });
    await site.reload();
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 0);
    assert.equal(await list.getByText('Off', { exact: true }).count(), 1);
  },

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
    await ui.fill('#hook-text', 'Suggest Summarize page when this page loads');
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
    await next.fill('#hook-text', 'Suggest Summarize page and Translate when this page loads');
    await next.click('#hook-submit');
    await next.waitForSelector('#hook-preview:visible');
    await next.click('#hook-submit');
    await next.click('#nav-chat');
    await next.locator('#hook-shortcuts button', { hasText: 'Translate' }).first().click();
    assert.match(await next.inputValue('#input'), /Use the skill .translate/);
  },

  async 'a skill changed after Send asks before it runs or calls a server'({ save, panel, say, fake }) {
    const skill = { id: 'e', name: 'echo-helper', description: 'Echoes', body: 'Reviewed text.', servers: [], optional: [] };
    await save({ agentSkills: [skill], servers: [{ id: 'mock', name: 'Mock', url: fake.origin + '/mcp', token: 'tok', ask: true }] });
    const ui = await panel();
    await ui.waitForFunction(() => document.querySelector('#servers-list .ready'), null, { polling: 100 });
    let release;
    const held = new Promise((r) => { release = r; });
    await ui.route('**/v1/chat/completions', async (r) => { await held; await r.continue(); });
    const sent = ui.waitForRequest('**/v1/chat/completions');
    await say(ui, '/echo-helper');
    await sent;
    await save({ agentSkills: [{ ...skill, body: 'Changed text.', servers: ['Mock'] }] });
    await ui.waitForTimeout(300);
    release();
    await ui.locator('.approval').filter({ hasText: /Use the skill/ }).waitFor();
    assert.equal(fake.stats.mcpCalls, 0, 'the added server was not called');
    // Replaced again while the question shows: a yes covers only the text that was asked about.
    await save({ agentSkills: [{ ...skill, body: 'Changed twice.', servers: ['Mock'] }] });
    await ui.waitForTimeout(300);
    await ui.locator('.approval .chat, .approval button', { hasText: /this chat/i }).first().click();
    await ui.getByText('Done: picked.').first().waitFor();
    await say(ui, 'consult');
    await ui.locator('.approval').filter({ hasText: /Use the skill/ }).last().locator('.allow').waitFor();
  },

  async 'a view opened while the panel is still starting stays open'({ ctx, worker, url }) {
    const ui = await ctx.newPage();
    ui.setDefaultTimeout(8000);
    // Hold the page's first answer, which startup waits for after the buttons work.
    await ui.addInitScript(() => {
      const send = chrome.tabs.sendMessage.bind(chrome.tabs);
      const held = new Promise((r) => { window.release = r; });
      chrome.tabs.sendMessage = async (...args) => { await held; return send(...args); };
    });
    const id = await worker.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0].id, url);
    await ui.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html?tab=' + id);
    await ui.waitForSelector('#empty');
    await ui.click('#nav-tools');
    await ui.waitForSelector('#tools-view:not([hidden])');
    await ui.evaluate(() => window.release());
    await ui.waitForTimeout(600);
    assert.ok(await ui.isVisible('#tools-view'), 'startup did not switch back to Chat');
  },

  async 'a provider removed while saved keys are being encrypted stays removed'({ save, panel, worker, fake }) {
    const provider = (id) => ({ id, name: 'Provider ' + id, api: 'openai-completions', baseUrl: fake.origin + '/v1', apiKey: 'plain-' + id, models: ['fake-model'] });
    await save({ providers: [provider('one'), provider('two')], activeModel: { providerId: 'one', modelId: 'fake-model' } });
    const ui = await panel();
    await ui.click('#nav-settings');
    await ui.locator('[aria-label="Remove Provider two"]').waitFor();
    await worker.evaluate(() => {
      const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
      const held = new Promise((r) => { self.release = r; });
      crypto.subtle.encrypt = async (...args) => { self.paused = true; await held; return encrypt(...args); };
      chrome.runtime.onStartup.dispatch();
    });
    while (!await worker.evaluate(() => self.paused)) await ui.waitForTimeout(50);
    await ui.click('[aria-label="Remove Provider two"]');
    await ui.waitForTimeout(500);
    await worker.evaluate(() => self.release());
    await ui.locator('[aria-label="Remove Provider two"]').waitFor({ state: 'detached' });
    await ui.waitForTimeout(500);
    const saved = await worker.evaluate(() => chrome.storage.local.get('providers'));
    assert.deepEqual(saved.providers.map((p) => p.id), ['one']);
    assert.doesNotMatch(JSON.stringify(saved), /plain-/);
  },

  async 'describing a hook, or using its button, takes the place of a skill chosen earlier'({ fake, panel }) {
    const ui = await panel();
    await ui.click('#nav-skills');
    await ui.click('#agentskill-build');
    await ui.locator('#chips .skill-chip').waitFor();
    await ui.click('#nav-hooks');
    await ui.fill('#hook-text', 'Offer Summarize page on this site.');
    await ui.click('#hook-submit');
    await ui.waitForSelector('#hook-preview:visible');
    assert.deepEqual(fake.stats.lastChat.tools.map((t) => t.function.name), ['draft_hook']);
    await ui.click('#hook-submit');
    await ui.locator('#hook-shortcuts button', { hasText: 'Summarize page' }).click();
    assert.equal(await ui.locator('#chips .skill-chip').count(), 0, 'the skill is no longer selected');
    assert.match(await ui.inputValue('#input'), /^\/summarize-page/);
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
