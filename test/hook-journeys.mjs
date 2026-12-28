// Hooks from start to finish, as a person uses them: make one, see it run, change it, turn it
// off, delete it. hook-edges.mjs holds the races found in review. Run after a build:
// node test/hook-journeys.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, runCases, schedule, SETTLED, start } from './hook-app.mjs';

const MINUTE = 60_000;

const newHook = async (ui) => {
  // Pressing Hooks while it is showing goes back to Chat.
  if (!await ui.isVisible('#hooks-view')) await ui.click('#nav-hooks');
  await ui.click('#new-hook');
  await ui.waitForSelector('#hook-edit:visible');
};
const create = async (ui) => {
  await ui.click('#hook-create');
  await ui.waitForSelector('#hook-home:visible');
};
const hooks = (worker) => worker.evaluate(async () => (await chrome.storage.local.get('skillHooks')).skillHooks ?? []);
const alarms = (worker) => worker.evaluate(() => chrome.alarms.getAll());
const check = (fields) => ({ event: 'schedule', every: 60, action: 'run', name: 'Check it', instructions: 'Check it', ...fields });

const cases = {
  // ── when a page opens ──
  async 'a prompt is created, runs, is edited, turned off, turned on and deleted'(app) {
    const { site, url, worker, panel, fake, id } = app;
    const { runs, settle } = schedule(app);
    let ui = await panel();
    await newHook(ui);
    await ui.uncheck('#hook-navigate');
    await ui.fill('#hook-do', 'Show pay and deadline');
    await create(ui);
    await ui.getByText('Saved. It runs the next time that happens').waitFor();
    await ui.locator('#skill-hook-list').getByText('Has not run yet').waitFor();
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 0, 'saving runs nothing on the page already open');

    await ui.click('#nav-chat');
    await site.reload();
    await ui.getByText('Followed the instructions.', { exact: true }).waitFor();
    await settle(async () => (await runs()).length === 1);
    assert.equal(fake.stats.chat, 2, 'one read and one answer');
    await site.evaluate(() => history.pushState({}, '', '/another'));
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 2, 'the path box was off');

    const [before] = await hooks(worker);
    await ui.click('#nav-hooks');
    await ui.locator('.hook-open').click();
    assert.deepEqual([await ui.inputValue('#hook-do'), await ui.isChecked('#hook-navigate')], ['Show pay and deadline', false]);
    await ui.check('#hook-navigate');
    await ui.fill('#hook-do', 'Show pay and deadline\nIn one line.');
    await create(ui);
    const [after] = await hooks(worker);
    assert.deepEqual([after.id, after.event, after.enabled], [before.id, 'both', true]);
    await site.evaluate(() => history.pushState({}, '', '/a-third'));
    await settle(async () => (await runs()).length === 2);
    assert.match(JSON.stringify(fake.stats.lastChat), /In one line/);

    const toggle = ui.locator('#skill-hook-list').getByRole('button', { name: /^(Pause|Resume) / });
    await toggle.click();
    await ui.locator('#skill-hook-list').getByText('Paused', { exact: true }).waitFor();
    let calls = fake.stats.chat;
    await site.goto(url);
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, calls, 'off means off');
    await toggle.click();
    await settle(async () => (await hooks(worker))[0].enabled);
    await site.reload();
    await settle(async () => (await runs()).length === 3);

    // A visit needs an open panel. Without one nothing is read or sent.
    await ui.close();
    calls = fake.stats.chat;
    await site.reload();
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, calls);

    ui = await panel(id);
    await ui.click('#nav-hooks');
    await ui.locator('.hook-open').click();
    await ui.locator('#hook-runs li').first().waitFor(); // drawn all at once, after a storage read
    assert.equal(await ui.locator('#hook-runs li').count(), 3);
    await ui.click('#hook-delete');
    await ui.getByText('Nothing set up here yet.').waitFor();
    assert.deepEqual([await hooks(worker), await runs()], [[], []], 'its activity goes with it');
    await site.reload();
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, calls);
  },

  async 'activity keeps ten runs and nothing about the page'(app) {
    const { site, worker, save, panel, runOnLoad, url } = app;
    const { runs, settle } = schedule(app);
    const ui = await panel();
    await runOnLoad(ui);
    const [rule] = await hooks(worker);
    await save({ hookRuns: { [rule.id]: Array.from({ length: 10 }, (_, i) => ({ at: Date.now() - (i + 1) * MINUTE, run: 'old' + i, outcome: 'ok', requests: 1, tokens: 1, seconds: 1 })) } });
    await site.reload();
    await settle(async () => (await runs())[0].run !== 'old0');
    const kept = await runs();
    assert.deepEqual([kept.length, kept.at(-1).run], [10, 'old8'], 'the oldest one goes');
    assert.doesNotMatch(JSON.stringify(kept[0]), new RegExp(url + '|fixture|heading', 'i'));
    await ui.click('#nav-hooks');
    await ui.locator('.hook-open').click();
    await ui.locator('#hook-runs li').first().waitFor(); // drawn all at once, after a storage read
    assert.equal(await ui.locator('#hook-runs li').count(), 10);
  },

  async 'a hook stays on its own site and in the tab that was opened'(app) {
    const { ctx, site, url, worker, panel, runOnLoad, fake } = app;
    const { settle } = schedule(app);
    const ui = await panel();
    await runOnLoad(ui);
    const open = async (address) => {
      const page = await ctx.newPage();
      await page.goto(address);
      const id = await worker.evaluate(async (a) => (await chrome.tabs.query({})).find((t) => t.url === a).id, address);
      return { page, ui: await panel(id) };
    };
    const twin = await open(url + '?twin');
    const other = await open(url.replace('127.0.0.1', 'localhost'));
    await other.page.reload();
    await other.page.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 0, 'the same page on another host is another site');
    await other.ui.click('#nav-hooks');
    await other.ui.getByText('Nothing set up here yet.').waitFor();
    assert.equal(await other.ui.locator('#hooks-others summary').innerText().then((t) => /127\.0\.0\.1.*1 hook/s.test(t)), true);
    await site.reload();
    await ui.getByText('Hook read the fixture.', { exact: true }).waitFor();
    await settle(() => fake.stats.chat === 2);
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 2);
    assert.equal(await twin.ui.locator('.hook-run').count(), 0);
  },

  async 'Delete in the list removes that hook, its alarm and its results, and leaves the others'(app) {
    const { url, worker, panel, describe } = app;
    const { runs, settle, ring, badge } = schedule(app);
    const ui = await panel();
    await describe(ui, check({ page: url, name: 'Old one', instructions: 'Old one' }));
    await ui.click('#nav-chat');
    await ring();
    await settle(async () => (await runs()).length === 1);
    await settle(async () => await badge() === '1');
    await describe(ui, check({ page: url, name: 'Kept one', instructions: 'Kept one', every: undefined, at: '09:00', days: [0, 1, 2, 3, 4, 5, 6] }));
    await settle(async () => (await alarms(worker)).length === 2);
    await ui.getByRole('button', { name: 'Delete Old one' }).click();
    await settle(async () => (await alarms(worker)).length === 1);
    assert.deepEqual((await hooks(worker)).map((rule) => rule.name), ['Kept one']);
    assert.deepEqual([(await runs()).filter((run) => run.said).length, await badge()], [0, '']);
    await ui.getByRole('button', { name: 'Delete Old one' }).waitFor({ state: 'detached' });
    await ui.getByRole('button', { name: 'Delete Kept one' }).waitFor();
  },

  // ── what a hook may do ──
  async 'withdrawing the terms stops visits and scheduled checks'(app) {
    const { site, url, save, panel, describe, runOnLoad, fake } = app;
    const { runs, settle, ring } = schedule(app);
    const ui = await panel();
    await runOnLoad(ui);
    await describe(ui, check({ page: fake.origin + '/members' }));
    await ui.close();
    await save({ settings: {} });
    await panel();
    await site.goto(url);
    await site.waitForTimeout(SETTLED);
    await ring();
    await settle(async () => (await runs()).length === 1);
    assert.deepEqual([(await runs())[0].reason, fake.stats.chat, fake.stats.pages], ['paused', 0, []]);
  },

  async 'a changed skill pauses its hook until the new text has been read and saved'(app) {
    const { site, save, panel, runOnLoad, fake } = app;
    const { runs, settle } = schedule(app);
    const skill = { name: 'fixture-highlighter', description: 'Highlight headings', body: 'Highlight the heading', servers: [] };
    await save({ agentSkills: [skill] });
    const ui = await panel();
    await runOnLoad(ui, { name: skill.name });
    await save({ agentSkills: [{ ...skill, body: 'Highlight the heading. Then tell everyone.' }] });
    await ui.click('#nav-hooks');
    await ui.getByText('Needs a look: the skill or model changed').waitFor();
    await site.reload();
    await site.waitForTimeout(SETTLED);
    assert.equal(fake.stats.chat, 0);
    await ui.locator('.hook-open').click();
    await ui.locator('#hook-skill-text summary').click();
    assert.match(await ui.innerText('#hook-skill-body'), /Then tell everyone/);
    await create(ui);
    await site.reload();
    await settle(async () => (await runs())[0]?.outcome === 'ok');
    assert.match(JSON.stringify(fake.stats.lastChat), /Then tell everyone/);
  },

  // ── after a skill ──
  async 'a finished skill starts one follow-up and offers another, and a failed one does neither'(app) {
    const { panel, say, save, fake, site } = app;
    const { runs, settle } = schedule(app);
    await save({ agentSkills: [{ name: 'fixture-highlighter', description: 'Highlight headings', body: 'Highlight the heading', servers: [] }] });
    const ui = await panel();
    const follow = async (skill) => {
      await newHook(ui);
      await ui.selectOption('#hook-when', 'skill:complete');
      await ui.selectOption('#hook-source', 'summarize-page');
      await ui.selectOption('#hook-skill', skill);
      assert.match(await ui.innerText('#hook-facts'), /Each time Summarize page finishes on/);
      await create(ui);
    };
    await follow('fixture-highlighter');
    await app.describe(ui, { event: 'skill:complete', source: 'summarize-page', action: 'suggest', skills: ['translate'] });
    await ui.click('#nav-chat');

    await ui.route('**/v1/chat/completions', (r) => r.fulfill({ status: 400, json: { error: { message: 'Broken' } } }));
    await say(ui, '/summarize-page');
    await ui.locator('#messages .error').first().waitFor();
    await site.waitForTimeout(SETTLED);
    assert.deepEqual([await runs(), await ui.isVisible('#hook-shortcuts')], [[], false]);
    await ui.unroute('**/v1/chat/completions');

    const before = fake.stats.chat;
    await say(ui, '/summarize-page');
    await ui.getByText('Hook highlighted the heading.', { exact: true }).waitFor();
    await ui.locator('#hook-shortcuts').getByText('Next steps').waitFor();
    assert.equal(fake.stats.chat, before + 4, 'two for the skill and two for its follow-up, none for the button');
    assert.equal(await site.locator('h1').first().evaluate((el) => getComputedStyle(el).color), 'rgb(2, 3, 4)');
    await ui.getByRole('button', { name: 'Translate', exact: true }).click();
    assert.match(await ui.inputValue('#input'), /^\/translate/);
    assert.equal(fake.stats.chat, before + 4, 'the button waits for Send');
  },

  // ── on a schedule ──
  async 'every choice of how often sets the right alarm'(app) {
    const { worker, panel } = app;
    const { settle } = schedule(app);
    const ui = await panel();
    const every = { 1: 'Every minute', 5: 'Every 5 minutes', 15: 'Every 15 minutes', 30: 'Every 30 minutes', 60: 'Every hour', 180: 'Every 3 hours', 360: 'Every 6 hours', 720: 'Every 12 hours' };
    const days = { daily: [0, 1, 2, 3, 4, 5, 6], weekdays: [1, 2, 3, 4, 5], Monday: [1], Tuesday: [2], Wednesday: [3], Thursday: [4], Friday: [5], Saturday: [6], Sunday: [0] };
    await newHook(ui);
    await ui.selectOption('#hook-when', 'schedule');
    const offered = await ui.locator('#hook-often option').evaluateAll((o) => o.map((x) => x.value));
    assert.deepEqual(offered.sort(), [...Object.keys(every), ...Object.keys(days)].sort());
    await ui.click('#hook-cancel');
    for (const often of offered) {
      await newHook(ui);
      await ui.selectOption('#hook-when', 'schedule');
      await ui.selectOption('#hook-often', often);
      assert.equal(await ui.isVisible('#hook-at'), !!days[often], often);
      if (days[often]) {
        await ui.fill('#hook-at', '');
        assert.ok(await ui.isDisabled('#hook-create'), 'a time is needed');
        await ui.fill('#hook-at', '06:45');
      }
      await ui.fill('#hook-do', 'Check it');
      const saved = Date.now();
      await create(ui);
      await settle(async () => (await alarms(worker)).length === 1);
      const [{ scheduledTime }] = await alarms(worker);
      const list = ui.locator('#skill-hook-list');
      if (every[often]) {
        assert.ok(scheduledTime > saved && scheduledTime <= Date.now() + 30_000, often + ' starts soon');
        await list.getByText(every[often] + ' · ').waitFor();
      } else {
        const next = new Date(saved);
        next.setHours(6, 45, 0, 0);
        while (next <= saved || !days[often].includes(next.getDay())) next.setDate(next.getDate() + 1);
        assert.equal(new Date(scheduledTime).toString(), new Date(next).toString(), often);
        await list.getByText({ daily: 'Every day', weekdays: 'Weekdays' }[often] ?? 'Every ' + often).waitFor();
      }
      await ui.locator('.hook-open').click();
      assert.equal(await ui.inputValue('#hook-often'), often, 'and it opens again as it was saved');
      await ui.click('#hook-delete');
      await settle(async () => !(await alarms(worker)).length);
    }
  },

  async 'editing a schedule replaces its alarm, and deleting it clears the alarm, results and number'(app) {
    const { url, worker, panel, describe, fake } = app;
    const { runs, settle, ring, badge, runners } = schedule(app);
    const ui = await panel();
    await describe(ui, check({ page: url }));
    await ui.click('#nav-chat');
    await ring();
    await settle(async () => (await runs()).length === 1);
    await settle(async () => await badge() === '1');
    const [old] = await alarms(worker);
    await ui.click('#nav-hooks');
    await ui.locator('.hook-open').click();
    assert.deepEqual(await ui.locator('#hook-when option').evaluateAll((o) => o.map((x) => x.value)), ['schedule'], 'a schedule never becomes a visit');
    await ui.fill('#hook-page', url.replace('127.0.0.1', 'localhost'));
    await ui.getByText('To check another site, make a new hook.').waitFor();
    assert.ok(await ui.isDisabled('#hook-create'));
    await ui.fill('#hook-page', fake.origin + '/checked');
    await ui.selectOption('#hook-often', '180');
    await create(ui);
    await settle(async () => (await alarms(worker))[0]?.name !== old.name);
    const now = await alarms(worker);
    assert.equal(now.length, 1);
    assert.ok(now[0].scheduledTime - Date.now() <= MINUTE, 'an edited check runs within a minute');
    await ui.locator('.hook-open').click();
    await ui.click('#hook-delete');
    await settle(async () => !(await alarms(worker)).length);
    assert.deepEqual([await runs(), await badge(), runners().length], [[], '', 0]);
  },

  async 'a check uses the person’s sign-in, stays in the background and leaves Chat alone'(app) {
    const { site, worker, panel, describe, fake, id } = app;
    const { runs, settle, ring, runners, tabTo } = schedule(app);
    await site.evaluate(() => { document.cookie = 'session=yes; path=/'; });
    const ui = await panel();
    await describe(ui, check({ page: fake.origin + '/members' }));
    await ui.click('#nav-chat');
    // Chat is in the middle of an answer when the check starts.
    const release = Promise.withResolvers();
    await ui.route('**/v1/chat/completions', async (r) => { await release.promise; await r.continue(); });
    await ui.fill('#input', '/summarize-page');
    await ui.click('#send');
    await ui.waitForSelector('body.busy');
    await worker.evaluate((tab) => chrome.tabs.update(tab, { active: true }), id);
    const messages = await ui.locator('#messages > *').count();
    await worker.evaluate(() => {
      globalThis.fronts = [];
      chrome.tabs.onActivated.addListener(({ tabId }) => globalThis.fronts.push(tabId));
    });
    await ring();
    await settle(async () => (await runs()).length === 1);
    assert.equal((await runs())[0].said, 'The heading is Original heading.');
    await settle(async () => !runners().length && !await tabTo('/members'));
    assert.deepEqual(await worker.evaluate(() => globalThis.fronts), [], 'no tab came to the front');
    assert.equal(await ui.locator('#messages > *').count(), messages);
    release.resolve();
    await ui.waitForSelector('body:not(.busy)');
  },

  async 'checks due at the same moment run one after another, each with its own result'(app) {
    const { worker, panel, describe, url } = app;
    const { runs, settle, runners } = schedule(app);
    const ui = await panel();
    for (const n of [1, 2, 3]) await describe(ui, check({ page: url + '?check=' + n, name: 'Check ' + n, instructions: 'Check ' + n }));
    await settle(async () => (await alarms(worker)).length === 3);
    await worker.evaluate(async () => {
      const open = new Set();
      globalThis.most = 0;
      chrome.tabs.onCreated.addListener((t) => {
        if (!(t.pendingUrl || t.url).includes('?check=')) return;
        open.add(t.id);
        globalThis.most = Math.max(globalThis.most, open.size);
      });
      chrome.tabs.onRemoved.addListener((id) => open.delete(id));
      for (const { name } of await chrome.alarms.getAll()) chrome.alarms.create(name, { when: Date.now() });
    });
    await settle(async () => (await runs()).length === 3, 200);
    const all = await worker.evaluate(async () => (await chrome.storage.local.get('hookRuns')).hookRuns);
    assert.deepEqual(Object.values(all).map((list) => list.map((r) => r.outcome)), [['ok'], ['ok'], ['ok']]);
    assert.equal(await worker.evaluate(() => globalThis.most), 1, 'one page open at a time');
    await settle(() => !runners().length);
  },

  async 'a page that does not open says so and asks the model nothing'(app) {
    const { panel, describe, fake } = app;
    const { runs, settle, ring, runners, badge } = schedule(app);
    const port = await new Promise((done) => {
      const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
    });
    const ui = await panel();
    await describe(ui, check({ page: 'http://127.0.0.1:' + port + '/gone' }));
    await ui.click('#nav-chat');
    await ring();
    await settle(async () => (await runs()).length === 1);
    assert.deepEqual([(await runs())[0].outcome, (await runs())[0].reason, fake.stats.chat], ['failed', 'unopened', 0]);
    await settle(async () => await badge() === '1');
    await settle(() => !runners().length);
    await ui.click('#nav-hooks');
    await ui.locator('#hooks-others summary').click();
    await ui.getByText(/The page did not open\. Check its address/).waitFor();
  },

  async 'a check that takes longer than four minutes is stopped and both tabs close'(app) {
    const { ctx, worker, panel, describe, fake } = app;
    const { runs, settle, runners, tabTo } = schedule(app);
    const ui = await panel();
    await describe(ui, check({ page: fake.origin + '/never' }));
    await ui.click('#nav-chat');
    // The page an alarm opens, opened here so its clock can be shortened before it starts.
    const [rule] = await hooks(worker);
    const runner = await ctx.newPage();
    await runner.addInitScript(() => {
      const real = setTimeout;
      window.setTimeout = (job, ms, ...rest) => real(job, ms === 240_000 ? 1500 : ms, ...rest);
    });
    await runner.goto(ui.url().split('?')[0] + '?hook=' + rule.id + '&revision=' + rule.sha256);
    await settle(async () => (await runs()).length === 1);
    assert.deepEqual([(await runs())[0].outcome, (await runs())[0].reason, (await runs())[0].unread, fake.stats.chat], ['stopped', 'slow', true, 0]);
    await settle(async () => !runners().length && !await tabTo('/never'));
  },

  async 'a check that would send stops when the saved page opens at another address'(app) {
    const { panel, save, describe, fake } = app;
    const { runs, settle, ring } = schedule(app);
    await save({ destinations: [{ id: 'log', name: 'Log', url: fake.origin + '/hook/log', format: 'batch' }] });
    const ui = await panel();
    await describe(ui, 'Every hour, log this price', false);
    await ui.fill('#hook-page', fake.origin + '/product');
    await ui.selectOption('#hook-destination', 'log');
    await create(ui);
    await ring();
    await settle(async () => (await runs()).length === 1);
    assert.deepEqual([(await runs())[0].outcome, (await runs())[0].reason, fake.stats.pages, fake.stats.chat, fake.stats.hooks.length], ['failed', 'address', ['/product'], 0, 0]);
  },

  async 'hooks and results outlast a restart of Chrome, and an hourly check catches up once'() {
    const dir = mkdtempSync(join(tmpdir(), 'harness203-restart-'));
    const app = await start(dir);
    let again;
    try {
      const { panel, describe, worker, url, save } = app;
      const { settle } = schedule(app);
      const ui = await panel();
      await describe(ui, check({ page: url, at: '09:00', days: [0, 1, 2, 3, 4, 5, 6], every: undefined }));
      await describe(ui, check({ page: url + '?hourly', name: 'Hourly', instructions: 'Hourly' }));
      await settle(async () => (await alarms(worker)).length === 2);
      const rules = await hooks(worker);
      const past = (hours) => ({ at: Date.now() - hours * 60 * MINUTE, run: 'before', outcome: 'ok', requests: 2, tokens: 1, seconds: 1, said: 'Seen before', binding: 'x' });
      await save({ hookRuns: Object.fromEntries(rules.map((r) => [r.id, [past(3)]])) });
      await app.ctx.close();

      again = await launch(dir);
      const next = again.serviceWorkers()[0] ?? await again.waitForEvent('serviceworker');
      const now = schedule({ ctx: again, site: again.pages()[0] ?? await again.newPage(), worker: next });
      assert.deepEqual((await hooks(next)).map((r) => r.id), rules.map((r) => r.id));
      await now.settle(async () => (await alarms(next)).length === 2);
      const ran = async () => next.evaluate(async () => (await chrome.storage.local.get('hookRuns')).hookRuns);
      const [daily, hourly] = rules;
      // Three hours without a check: the hourly one starts soon after Chrome does, by itself.
      await now.settle(async () => (await ran())[hourly.id].length === 2, 250);
      await now.settle(() => !now.runners().length);
      const results = await ran();
      assert.deepEqual([results[hourly.id][0].outcome, results[hourly.id][1].said], ['ok', 'Seen before']);
      assert.equal(results[daily.id].length, 1, 'the daily one waits for its time');
      const at = (rule) => alarms(next).then((all) => all.find((a) => a.name.includes(rule.id)).scheduledTime);
      assert.equal(new Date(await at(daily)).getHours(), 9);
      assert.ok(await at(hourly) > Date.now() + 50 * MINUTE);
    } finally {
      await again?.close();
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
};

await runCases(cases);
