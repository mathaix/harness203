// What the hook suites share: a browser with the extension, the scheduled-hook helpers and the runner.
import { saved as readSaved } from './saved.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = fileURLToPath(new URL('../extension', import.meta.url));
export const SETTLED = 1300; // longer than the 750 ms a visit waits before it starts

export const launch = (dir = '') => chromium.launchPersistentContext(dir, { channel: 'chromium', headless: true,
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });

// One browser with the extension, a page open beside it and the fake model connected.
export async function start(dir) {
  const fake = await startFakeServer();
  const ctx = await launch(dir);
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
    // The welcome is drawn once the panel can act on a press. The terms may hide it.
    await ui.waitForSelector('#empty', { state: 'attached' });
    return ui;
  };
  const say = async (ui, text) => { await ui.fill('#input', text); await ui.press('#input', 'Enter'); };
  // Described in Chat, and the fake model drafts exactly this. That one call is not counted.
  const describe = async (ui, rule, save = true) => {
    await ui.click('#nav-chat');
    await say(ui, '/hook ' + (typeof rule === 'string' ? rule : 'Exactly ' + JSON.stringify(rule)));
    await ui.waitForSelector('#hook-edit:visible');
    fake.stats.chat--;
    if (!save) return;
    await ui.click('#hook-create');
    await ui.waitForSelector('#hook-home:visible');
  };
  const runOnLoad = async (ui, { name = 'summarize-page', path = '/' } = {}) => {
    await describe(ui, { event: 'page:load', path, action: 'run', skills: [name] });
    await ui.waitForSelector('#skill-hook-list strong');
    await ui.click('#nav-chat');
  };
  return { id, fake, ctx, worker, site, url, save, page, panel, say, describe, runOnLoad, close: async () => { await ctx.close(); await fake.close(); } };
}

// What the scheduled cases share: the results kept, waiting for something, and an alarm brought forward.
export const schedule = ({ ctx, site, worker }) => {
  const settle = async (test, tries = 100) => { for (let i = 0; i < tries && !await test(); i++) await site.waitForTimeout(200); assert.ok(await test(), 'Timed out waiting for ' + test); };
  return {
    settle,
    runs: (from = worker) => readSaved(from, 'hookRuns').then(data => Object.values(data.hookRuns ?? {}).flat()),
    badge: () => worker.evaluate(() => chrome.action.getBadgeText({})),
    runners: () => ctx.pages().filter((p) => p.url().includes('panel.html?hook=')),
    tabTo: (path) => worker.evaluate(async (end) => (await chrome.tabs.query({})).find((t) => (t.pendingUrl || t.url)?.endsWith(end))?.id, path),
    ring: async () => {
      await settle(() => worker.evaluate(async () => (await chrome.alarms.getAll()).length === 1));
      await worker.evaluate(async () => {
        const [{ name }] = await chrome.alarms.getAll();
        await chrome.alarms.create(name, { when: Date.now() });
      });
    },
  };
};

// Each case gets its own browser. Add part of a name to the command to run only those cases.
export async function runCases(cases) {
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
}
