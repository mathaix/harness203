// Run separately with BFCache enabled. Playwright disables it by default.
// Exclude one URL in a disposable copy to simulate a tab open before install.
import { saved as readSaved } from './saved.mjs';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { stylePrint } from '../src/panel/grants.js';
import { startFakeServer } from './fake-server.mjs';

const ext = mkdtempSync(join(tmpdir(), 'harness203-visits-'));
cpSync(fileURLToPath(new URL('../extension', import.meta.url)), ext, { recursive: true });
const file = join(ext, 'manifest.json');
const manifest = JSON.parse(readFileSync(file, 'utf8'));
for (const script of manifest.content_scripts) script.exclude_matches = ['http://127.0.0.1/fixture.html?lazy'];
writeFileSync(file, JSON.stringify(manifest));
const fake = await startFakeServer();
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, ignoreDefaultArgs: ['--disable-back-forward-cache'],
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
});
try {
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  const url = fake.origin + '/fixture.html';
  await site.goto(url);
  const id = await worker.evaluate(async origin => {
    const profile = { id: 'test', name: 'Test', api: 'openai-completions', baseUrl: origin + '/v1', modelId: 'fake-model', apiKey: 'offline-test' };
    const skill = { name: 'fixture-highlighter', description: 'Highlight headings', body: 'Highlight the heading', servers: [] };
    await chrome.storage.local.set({ profiles: [profile], activeProfileId: profile.id, settings: { termsAccepted: '2026-01-01' }, agentSkills: [skill] });
    return (await chrome.tabs.query({ url: origin + '/*' }))[0].id;
  }, fake.origin);
  const route = path => site.evaluate(p => history.pushState({}, '', p), path);
  const quiet = () => site.waitForTimeout(1200);
  const status = () => worker.evaluate(tab => chrome.tabs.sendMessage(tab, { type: 'status' }, { frameId: 0 }).catch(() => null), id);
  async function panel() {
    // These steps run more hooks than a minute allows. hook-edges.mjs checks that limit.
    await worker.evaluate(() => chrome.storage.local.remove('hookStarts'));
    const ui = await ctx.newPage();
    ui.setDefaultTimeout(6000);
    await ui.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html?tab=' + id);
    await ui.waitForSelector('#chat-view');
    return ui;
  }
  let ui = await panel();
  // Described in Chat, so the event can be exactly this one. The drafting call is not counted.
  async function add(rule) {
    await ui.click('#nav-chat');
    await ui.fill('#input', '/hook Exactly ' + JSON.stringify({ action: 'run', ...rule }));
    await ui.press('#input', 'Enter');
    await ui.waitForSelector('#hook-edit:visible');
    await ui.click('#hook-create');
    await ui.waitForSelector('#hook-home:visible');
    await ui.waitForSelector('#skill-hook-list strong');
    fake.stats.chat--;
  }
  async function configure(event, skill) {
    await worker.evaluate(() => chrome.storage.local.set({ skillHooks: [] }));
    await add({ event, skills: [skill] });
    await ui.click('#nav-chat');
  }
  await configure('page:load', 'summarize-page');
  await ui.close();
  await site.goto(url + '?lazy');
  assert.equal(await status(), null);
  const savedStyle = { id: 'lazy', name: 'Reading', type: 'style', version: 1, enabled: true, events: ['page:load', 'page:navigate'],
    origin: fake.origin, path: '/', css: 'body { background: rgb(12, 34, 56) !important }' };
  savedStyle.sha256 = await stylePrint(savedStyle);
  await worker.evaluate(style => chrome.storage.local.set({ styleHooks: [style] }), savedStyle);
  ui = await panel();
  await quiet();
  assert.deepEqual((await status()).applied, [savedStyle.sha256], 'lazy attachment should still apply approved styles');
  await worker.evaluate(() => chrome.storage.local.set({ styleHooks: [] }));
  assert.equal(fake.stats.chat, 0, 'attaching cannot send a model request');
  await site.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await quiet();
  assert.equal(fake.stats.chat, 0, 'a synthetic restore must not count as a load');
  console.log('PASS  attaching to an existing tab and synthetic restore stay local');

  await site.goto(url);
  await site.waitForTimeout(100);
  await route('/start');
  await route('/ready');
  await ui.getByText('Hook read the fixture.', { exact: true }).waitFor();
  await quiet();
  assert.equal(fake.stats.chat, 2, 'one summary reads the page and then answers');
  assert.equal(await ui.getByText('Hook read the fixture.', { exact: true }).count(), 1);
  console.log('PASS  startup redirects preserve a pending load exactly once');

  await configure('page:navigate', 'fixture-highlighter');
  const beforeCss = fake.stats.chat;
  for (const path of ['/a', '/b', '/c']) {
    await route(path);
    await quiet();
  }
  assert.equal(fake.stats.chat - beforeCss, 6);
  assert.equal((await status()).edits, 1);
  assert.equal(await site.locator('style[data-harness203="css"]').count(), 1);
  await ui.click('#reset');
  await site.locator('style[data-harness203="css"]').waitFor({ state: 'detached' });
  console.log('PASS  three route runs leave one undoable stylesheet');

  // Use the actual content handler to cover ownership of multiple styles.
  const insert = (owner, run, css, path) => worker.evaluate(([tab, id, run, css, path]) => chrome.tabs.sendMessage(tab,
    { type: 'tool', name: 'insert_css', args: { css }, hook: id ? { id, run, path } : undefined }, { frameId: 0 }), [id, owner, run, css, path]);
  assert.equal((await insert('one', 'first', 'h1 { background-image: url("/logo.png") }')).ok, false, 'automatic styles cannot load relative images');
  await insert('', '', 'body { margin: 4px }');
  await insert('one', 'first', 'h1 { color: blue }');
  await insert('two', 'first', 'h2 { color: red }');
  assert.equal((await insert('one', 'second', 'invalid-css')).ok, false);
  assert.equal((await status()).edits, 3, 'invalid CSS must leave the previous run intact');
  await insert('one', 'second', 'h1 { color: green }');
  await insert('one', 'second', 'h3 { color: gray }');
  const sheets = await site.locator('style[data-harness203="css"]').allTextContents();
  assert.deepEqual(sheets, ['body { margin: 4px }', 'h2 { color: red }', 'h1 { color: green }', 'h3 { color: gray }']);
  console.log('PASS  replacement preserves other hooks, manual CSS and multiple sheets in the same run');

  await ui.close();
  // No panel is open here, so only the page and the worker take part.
  const count = () => site.locator('style[data-harness203="css"]').count();
  await route('/tickets/1');
  await insert('scoped', 'first', 'h4 { color: teal }', '/tickets');
  await route('/tickets/2');
  await site.waitForTimeout(200);
  assert.equal(await count(), 5, 'hook CSS stays while the route is inside the hook path');
  await route('/settings');
  await site.waitForTimeout(200);
  assert.equal(await count(), 4, 'hook CSS leaves with its path; the other sheets stay');
  console.log('PASS  CSS from a hook run is removed when the route leaves the hook path');

  await worker.evaluate(style => chrome.storage.local.set({ styleHooks: [style] }), savedStyle);
  await site.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(12, 34, 56)');
  // Chrome can report the old address for a while after pushState.
  await worker.evaluate(async tab => {
    const get = chrome.tabs.get.bind(chrome.tabs);
    globalThis.staleUrl = (await get(tab)).url;
    chrome.tabs.get = async id => {
      const now = await get(id);
      return globalThis.staleUrl ? { ...now, url: globalThis.staleUrl } : now;
    };
  }, id);
  await route('/late');
  await site.waitForTimeout(800);
  assert.deepEqual((await status()).applied, [savedStyle.sha256], 'an unconfirmed path must not remove a matching style');
  await worker.evaluate(() => { globalThis.staleUrl = ''; });
  await site.waitForTimeout(1200);
  assert.deepEqual((await status()).applied, [savedStyle.sha256]);
  await worker.evaluate(() => chrome.storage.local.set({ styleHooks: [] }));
  await site.waitForFunction(() => getComputedStyle(document.body).backgroundColor !== 'rgb(12, 34, 56)');
  console.log('PASS  a saved style stays when the worker cannot confirm the new path');

  ui = await panel();
  await configure('page:load', 'summarize-page');
  // Delay the return of a real page read past the debounce interval. This
  // exercises the actual agent cancellation path without relying on latency.
  await ui.evaluate(() => {
    const send = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = async (...args) => {
      const reply = await send(...args);
      if (args[1]?.name === 'read_text' && !window.held) {
        window.held = true;
        await new Promise(resolve => setTimeout(resolve, 1650));
      }
      return reply;
    };
  });
  const beforeAbort = fake.stats.chat;
  await site.goto(url);
  await ui.waitForFunction(() => window.held);
  await site.reload();
  await ui.getByText('Hook read the fixture.', { exact: true }).waitFor();
  assert.equal(fake.stats.chat - beforeAbort, 3, 'one interrupted call and one completed summary');
  console.log('PASS  a replacement visit waits for a slow cancellation');

  await ui.close();
  ui = await panel();
  await site.evaluate(() => addEventListener('pageshow', e => { window.restored = e.persisted; }));
  await site.goto(fake.origin + '/strict.html');
  const beforeRestore = fake.stats.chat;
  await site.goBack({ waitUntil: 'commit' });
  await quiet();
  assert.equal(await site.evaluate(() => window.restored), true, 'the browser must actually use BFCache');
  assert.equal(fake.stats.chat - beforeRestore, 2);
  console.log('PASS  a cached document restored by Back counts as a load');
  // An error stops follow-ups for the failed skill, but sibling rules still run.
  await ui.close();
  ui = await panel();
  await ui.setViewportSize({ width: 320, height: 680 });
  await ui.click('#nav-hooks');
  // A follow-up needs no model to set up.
  await ui.click('#new-hook');
  await ui.selectOption('#hook-when', 'skill:complete');
  await ui.selectOption('#hook-source', 'summarize-page');
  await ui.selectOption('#hook-skill', 'translate');
  await ui.click('#hook-create');
  await ui.locator('#skill-hook-list strong').nth(1).waitFor();
  await add({ event: 'page:load', path: '/fixture.html', skills: ['fixture-highlighter'] });
  await ui.locator('#skill-hook-list strong').nth(2).waitFor();
  await ui.click('#nav-chat');
  const requests = [];
  let hold = true;
  const release = Promise.withResolvers();
  await ui.route('**/v1/chat/completions', async route => {
    const name = route.request().postData().match(/\[Skill: ([\w-]+)\]/)?.[1];
    requests.push(name);
    if (name !== 'summarize-page') return route.continue();
    if (hold) await release.promise;
    return route.fulfill({ status: 400, json: { error: { message: 'Fixture error' } } });
  });
  const pending = ui.waitForRequest('**/v1/chat/completions');
  await site.reload();
  await pending;
  await ui.getByRole('button', { name: 'Stop', exact: true }).click();
  hold = false;
  release.resolve();
  await quiet();
  assert.deepEqual(requests, ['summarize-page'], 'Stop cancels the entire visit');
  await site.reload();
  await ui.getByText('Hook highlighted the heading.', { exact: true }).waitFor();
  await quiet();
  assert.deepEqual(requests, ['summarize-page', 'summarize-page', 'fixture-highlighter', 'fixture-highlighter']);
  assert.equal(await ui.locator('#messages .hook-run').getByText(/couldn’t finish/).count(), 1);
  assert.match(await ui.innerText('#messages'), /Check the skill and model in Hooks/);
  assert.doesNotMatch(await ui.innerText('#messages'), /Fixture error/);
  console.log('PASS  Stop cancels the visit, but failure skips only the failed skill’s follow-ups');

  const hooks = () => readSaved(worker, ['skillHooks', 'styleHooks']);
  const original = (await hooks()).skillHooks;
  const option = ui.locator('#style-sources input');
  await ui.click('#keep-style');
  await option.waitFor({ state: 'visible' });
  assert.equal(await option.count(), 1);
  assert.equal(await option.isChecked(), true);
  assert.equal(await ui.inputValue('#style-range'), 'section');
  assert.equal(await ui.inputValue('#style-path'), '/fixture.html');
  await option.uncheck();
  assert.match(await ui.innerText('#style-cost'), /still run/);
  await ui.click('#style-cancel');
  assert.deepEqual((await hooks()).skillHooks, original);
  await ui.click('#keep-style');
  await option.waitFor({ state: 'visible' });
  assert.equal(await option.isChecked(), true);
  await worker.evaluate(rules => chrome.storage.local.set({ skillHooks: rules }), original.slice(0, 2));
  await ui.click('#style-save');
  await ui.waitForSelector('#style-error:visible');
  assert.equal((await hooks()).styleHooks.length, 0, 'a stale source must not leave a saved style');
  await ui.click('#style-cancel');
  await worker.evaluate(rules => chrome.storage.local.set({ skillHooks: rules }), original);
  await ui.click('#keep-style');
  await ui.click('#style-save');
  await ui.waitForSelector('#style-editor', { state: 'hidden' });
  await ui.locator('#messages .note').filter({ hasText: 'Style saved.' }).getByRole('button', { name: 'Manage hooks' }).click();
  await ui.locator('#skill-hook-list').getByText('Paused', { exact: true }).waitFor();
  const converted = await hooks();
  assert.deepEqual(converted.skillHooks.slice(0, 2), original.slice(0, 2), 'unrelated rules are unchanged');
  assert.equal(converted.skillHooks[2].enabled, false);
  assert.equal(converted.styleHooks[0].path, '/fixture.html');
  assert.equal(await count(), 1);
  // Leave only the converted hook so unrelated model calls cannot mask a rerun.
  await worker.evaluate(rule => chrome.storage.local.set({ skillHooks: [rule] }), converted.skillHooks[2]);
  await ui.close();
  ui = await panel();
  const beforeKeep = fake.stats.chat;
  await site.reload();
  await quiet();
  assert.equal(fake.stats.chat, beforeKeep);
  assert.equal(await count(), 1);
  assert.equal(await site.locator('h1').first().evaluate(el => getComputedStyle(el).color), 'rgb(2, 3, 4)');
  await route('/elsewhere');
  await quiet();
  assert.equal(await count(), 0);
  console.log('PASS  Keep converts only the reviewed automatic hook to scoped CSS without repeat model calls');

  await worker.evaluate(rule => chrome.storage.local.set({ skillHooks: [rule], styleHooks: [] }), original[2]);
  await site.goto(url);
  await ui.waitForSelector('#keep-style');
  await ui.click('#keep-style');
  await ui.locator('#style-sources input').uncheck();
  await ui.click('#style-save');
  await ui.waitForSelector('#style-editor', { state: 'hidden' });
  assert.deepEqual((await hooks()).skillHooks, [original[2]]);
  const beforeOptOut = fake.stats.chat;
  await site.reload();
  await quiet();
  assert.equal(fake.stats.chat - beforeOptOut, 2);
  console.log('PASS  leaving the checkbox clear keeps the automatic skill enabled');

} finally {
  await ctx.close();
  await fake.close();
  rmSync(ext, { recursive: true, force: true });
}
