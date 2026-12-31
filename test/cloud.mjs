// Run against --cloud-staging or --store. Exercise the packaged panel without a Google account or live Cloud traffic.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';
// Independent expectations also catch a build accidentally targeting the wrong service.
const store = process.argv[3] === '--store';
const website = store ? 'https://harness203.dev' : 'https://staging.harness203.dev';
const hosted = website + '/api/harnesscloud';

const ext = resolve(process.argv[2] ?? 'dist/chrome/cloud-staging');
assert.notEqual(ext, resolve('extension'), 'Cloud tests must leave the default unpacked build alone');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium',
  viewport: { width: 360, height: 760 }, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
  assert.equal(manifest.name, store ? 'Harness203: Open-Source AI Browser Agent' : 'Harness203 • Cloud staging');
  assert.equal(!!manifest.key, !store);
  assert.equal(!!manifest.optional_permissions?.includes('nativeMessaging'), store);
  await ctx.route(/^https?:/, route => route.abort());
  // Real first install, before any fixture settings or account are present.
  const start = await ctx.newPage();
  const callsBeforeLogin = [];
  await start.route(/^https?:/, route => { callsBeforeLogin.push(route.request().resourceType()); return route.abort(); });
  await start.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html');
  await start.locator('#terms-accept').click();
  await start.locator('#settings-view.first-connect').waitFor();
  assert.equal(await start.locator('#nav-chat').isVisible(), false);
  assert.equal(await start.locator('#doc-skip-setup').evaluate(el => el.hidden), true);
  await start.getByRole('button', { name: 'Model', exact: true }).waitFor();
  assert.ok(await start.locator('#nav-settings').evaluate(el =>
    !!(el.compareDocumentPosition(document.getElementById('nav-account')) & Node.DOCUMENT_POSITION_FOLLOWING)));
  await start.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  assert.equal(await start.locator('#recbar i').evaluate(el => getComputedStyle(el).animationName), 'none');
  await start.locator('#nav-account').click();
  await start.locator('#account-view #cloud-preview').click();
  const ratio = await start.getByRole('searchbox').evaluate(el => {
    function light(color) {
      const [r, g, b] = color.match(/\d+/g).map(n => n / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    }
    return (light(getComputedStyle(el, '::placeholder').color) + .05) / (light(getComputedStyle(el).backgroundColor) + .05);
  });
  assert.ok(ratio >= 4.5);
  await start.getByRole('searchbox').fill('Higashiyama');
  await start.getByText('2 sample items').waitFor();
  await start.getByRole('searchbox').clear();
  await start.keyboard.press('Escape');
  await start.locator('#account-view').waitFor();
  assert.equal(await start.evaluate(() => document.activeElement.id), 'cloud-preview');
  for (const key of ['Escape', 'Enter']) {
    await start.getByRole('button', { name: 'Close account' }).press(key);
    assert.equal(await start.evaluate(() => document.activeElement.id), 'nav-settings');
    await start.locator('#nav-account').click();
  }
  await start.locator('#nav-settings').click();
  await start.locator('#settings-view.first-connect #router-login').waitFor();
  // Simulate a provider arriving from another panel, then its removal.
  const restored = { id: 'restored', name: 'Restored', api: 'openai-completions', baseUrl: 'https://example.test', models: ['local'] };
  const restore = () => sw.evaluate(provider => chrome.storage.local.set({ providers: [provider] }), restored);
  await restore();
  await start.locator('#chat-view').waitFor();
  await start.getByRole('button', { name: 'Settings', exact: true }).click();
  await start.getByRole('button', { name: 'Remove Restored' }).click();
  await start.locator('#settings-view.first-connect').waitFor();
  assert.equal(await start.locator('#settings-view [data-back]').isVisible(), false);
  await start.locator('#router-manual').click();
  const key = start.locator('#provider-form [name=apiKey]');
  await key.fill('local draft');
  await restore();
  await start.locator('#nav-chat').waitFor();
  assert.ok(await key.isVisible() && (await key.inputValue()) === 'local draft', 'a sync cannot interrupt an edit');
  assert.deepEqual(callsBeforeLogin, []);
  await start.close();
  const site = await ctx.newPage();
  await site.route(fake.origin + '/**', route => route.continue());
  await site.goto(fake.origin + '/fixture.html');
  // Enough text to check that sign-out reports the size of the waiting CSV in KB.
  await site.locator('#feed li').first().evaluate(item => { item.textContent = 'sample '.repeat(220); });
  const tab = await sw.evaluate(async url => {
    await chrome.storage.local.set({
      settings: { termsAccepted: '2026-12-25' },
      providers: [{ id: 'mock', name: 'Local', api: 'openai-completions', baseUrl: new URL(url).origin + '/v1', models: ['fake-model'] }],
      activeModel: { providerId: 'mock', modelId: 'fake-model' },
    });
    return (await chrome.tabs.query({})).find(t => t.url === url).id;
  }, site.url());
  const panel = await ctx.newPage();
  panel.setDefaultTimeout(8000);
  const menu = panel.locator('#account-menu');
  const open = async () => { if (!await menu.isVisible()) await panel.locator('#nav-account').click(); };
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const grab = async () => {
    if (await menu.isVisible()) await panel.keyboard.press('Escape');
    await panel.locator('#input').fill('grab the feed');
    await panel.locator('#input').press('Enter');
    await panel.locator('body:not(.busy) .msg.assistant').getByText('Done: grabbed.').first().waitFor();
  };
  let offline = false, writes = 0, holdConsent = false, expiredPath = '', refused = 0;
  const release = Promise.withResolvers();
  let resume;
  const replies = {
    'hosted/token': { token: crypto.randomUUID() },
    me: { accountId: 'test', deviceId: 'one', email: 'test@example.org', beta: store, trial: store ? null : { endsAt: Date.now() + 14 * 86400000, active: true }, expiresAt: Date.now() + 86400000 },
    'activity-consent': { available: true, activity: false },
    'sync-settings': { connections: false },
    'file-consent': { available: true, files: false, changedAt: 1 },
    devices: { devices: [{ deviceId: 'session-11111', current: true, lastSeen: Date.now() },
      { deviceId: 'session-22222', label: 'Work laptop', lastSeen: Date.now() }] },
    inventory: { items: [], watermark: 'one' }, changes: { changes: [] }, logout: {},
  };
  await ctx.route(/^https?:/, route => {
    const url = route.request().url();
    if (url === website + '/account/?signin&from=extension') return route.fulfill({ body: 'Account' });
    if (url.startsWith(fake.origin + '/')) return route.continue();
    if (!url.startsWith(hosted + '/v1/') || offline) return route.abort();
    const path = url.slice(hosted.length + 4).split('?')[0];
    if (path === 'me' && resume) return resume.promise.then(() => route.fulfill({ json: replies.me }));
    if (expiredPath && path.startsWith(expiredPath)) {
      refused++;
      return route.fulfill({ status: 402, json: { error: { code: 'subscription_ended' } } });
    }
    if (path === 'file-consent') {
      if (route.request().method() === 'PUT') {
        replies[path] = { available: true, files: true, changedAt: 2, since: 2 };
      } else if (holdConsent) {
        holdConsent = false;
        const stale = replies[path];
        return release.promise.then(() => route.fulfill({ json: stale }));
      }
    }
    if (path === 'mutations') writes++;
    if (!Object.hasOwn(replies, path)) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: replies[path] });
  });
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await panel.evaluate(api => {
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      const start = new URL(url), back = new URL(start.searchParams.get('redirect_uri'));
      if (start.origin + start.pathname !== api + '/v1/hosted/start' ||
          back.href !== chrome.identity.getRedirectURL()) throw new Error('Unexpected sign-in target');
      back.searchParams.set('state', start.searchParams.get('state'));
      back.searchParams.set('code', 'local');
      return back.href;
    };
  }, hosted);
  await panel.locator('#input').fill('Draft before sign-in');
  await open();
  await panel.keyboard.press('Escape');
  assert.equal(await panel.locator('#input').inputValue(), 'Draft before sign-in');
  await open();
  assert.equal(await panel.locator('.cloud-fixtures').count(), 0);
  assert.ok(await menu.getByText(store ? 'Free during beta.' : 'Staging account for testing.').isVisible());
  assert.ok(await menu.getByText('to ' + new URL(website).host + '. Clara LLC can read').isVisible());
  const opened = ctx.waitForEvent('page', { timeout: 8000 });
  await button(menu, 'Continue with Google').click();
  const account = await opened;
  await account.waitForURL(website + '/account/?signin&from=extension', { timeout: 8000 });
  await account.close();
  assert.ok(await panel.locator('#chat-view').isVisible(), 'interactive sign-in returns to Chat');
  await open();
  await menu.getByText('Synced at').waitFor();
  if (store) {
    await menu.getByText('Free during beta.', { exact: true }).waitFor();
    assert.equal(await menu.getByText(/(Free|Staging) trial ends/).count(), 0);
  } else {
    await menu.getByText(/^Staging trial ends /).waitFor();
    assert.equal(await menu.getByText('Free during beta.').count(), 0);
  }
  assert.equal(await panel.locator('#input').inputValue(), 'Draft before sign-in');
  const [manage] = await Promise.all([ctx.waitForEvent('page'), button(menu, 'Cloud account').click()]);
  await manage.waitForURL(website + '/account/?signin&from=extension', { timeout: 8000 });
  await manage.close();
  await open();
  await button(menu, 'Devices').click();
  const connected = panel.getByRole('dialog', { name: 'Connected devices' });
  await connected.getByText('Work laptop').waitFor();
  assert.equal(await connected.getByText('session-22222').count(), 0);
  await button(connected, 'Close').click();
  await open();
  // Open Account during a paused session's restart, before the service replies.
  const pause = menu.getByLabel('Pause sync on this browser');
  const paused = menu.getByText('Sync is paused on this browser.');
  await pause.check();
  await paused.waitFor();
  resume = Promise.withResolvers();
  await Promise.all([panel.waitForRequest(hosted + '/v1/me'), panel.reload()]);
  await open();
  await menu.waitFor();
  resume.resolve();
  resume = null;
  await paused.waitFor();
  assert.ok(await pause.isChecked());
  if (store) await menu.getByText('Free during beta.').waitFor();
  await pause.uncheck();
  await menu.getByText('Synced at').waitFor();
  // A signed-in panel must still handle the built-in commands locally.
  await panel.keyboard.press('Escape');
  await panel.fill('#input', '/video-workspace');
  await panel.locator('#slash-menu [data-command="video-workspace"]').waitFor();
  await panel.fill('#input', '/snap');
  const calls = fake.stats.chat;
  const [snap] = await Promise.all([panel.waitForEvent('download'), panel.press('#input', 'Enter')]);
  assert.deepEqual((await readFile(await snap.path())).subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
  assert.equal(fake.stats.chat, calls, '/snap never goes to the model');
  console.log('ok - signed-in Chat offers Video Workspace and /snap saves a PNG locally');
  offline = true;
  await panel.reload();
  await open();
  await menu.getByText(/Offline\./).waitFor();
  assert.match(await menu.innerText(), /Save chat after reconnecting/);
  await grab();
  const view = panel.locator('.data-actions .view-table').last();
  for (const colorScheme of ['dark', 'light']) {
    await panel.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await panel.mouse.move(0, 0);
    const colors = () => view.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
    const accent = await colors();
    await view.hover();
    assert.ok(await view.evaluate(el => el.matches(':hover')));
    assert.deepEqual(await colors(), accent, 'View table keeps its accent and text color on hover in ' + colorScheme);
  }
  offline = false;
  await open();
  await button(menu, 'Retry').click();
  await menu.getByText('Synced at').waitFor({ state: 'attached' });
  await panel.locator('.cloud-bar').getByText(/Choose Save chat/).waitFor();
  assert.equal(writes, 0, 'a chat started offline stays local after reconnecting');

  await panel.reload();
  await open();
  await menu.getByText('Synced at').waitFor();
  // The previous sync's GET returns only after the account has enabled files and queued one.
  holdConsent = true;
  await Promise.all([panel.waitForRequest(hosted + '/v1/file-consent'),
    panel.evaluate(() => window.dispatchEvent(new Event('focus')))]);
  const files = menu.getByLabel('Also save snaps and files Harness203 saves');
  await files.check();
  await panel.waitForFunction(() => document.querySelector('.account-files input:checked:enabled'));
  await grab();
  const csv = panel.locator('.data .csv').last();
  const [original] = await Promise.all([panel.waitForEvent('download'), csv.click()]);
  await open();
  await menu.getByText('1 file waiting to upload.').waitFor();
  release.resolve();
  await menu.getByText('Offline or unavailable.').waitFor();
  assert.equal(await files.isChecked(), true, 'an older sync cannot undo the newer setting');
  await button(menu, 'Sign out').click();
  const dialog = panel.getByRole('dialog', { name: 'Sign out of this profile?' });
  await dialog.getByText(/1 unsynced file .* KB/).waitFor();
  await dialog.getByText('Download waiting files').click();
  const [exported] = await Promise.all([panel.waitForEvent('download'),
    button(dialog, 'Download ' + original.suggestedFilename()).click()]);
  assert.deepEqual(await readFile(await exported.path()), await readFile(await original.path()));
  // A save finishing after the dialog opened needs a fresh review.
  await csv.evaluate(el => el.click());
  await menu.getByText('2 files waiting to upload.').waitFor({ state: 'attached' });
  await button(dialog, 'Discard changes and sign out').click();
  await dialog.getByText(/More files are waiting/).waitFor();
  await button(dialog, 'Cancel').click();
  await open();
  await button(menu, 'Sign out').click();
  await dialog.getByText(/2 unsynced files/).waitFor();
  await button(dialog, 'Discard changes and sign out').click();
  await panel.locator('#nav-account:not(.signed-in)').waitFor();
  // A website-first login completes on this tab. An expired trial keeps
  // the account reachable but must never start another sync or upload.
  replies.me.beta = false;
  replies.me.trial = null;
  await panel.evaluate(api => {
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      const start = new URL(url), back = new URL(start.searchParams.get('redirect_uri'));
      if (start.origin + start.pathname !== api + '/v1/hosted/start' ||
          back.href !== chrome.identity.getRedirectURL()) throw new Error('Unexpected sign-in target');
      back.searchParams.set('state', start.searchParams.get('state'));
      back.searchParams.set('code', 'local');
      back.searchParams.set('continued', '1');
      return back.href;
    };
  }, hosted);
  // A paid account starts on a second browser without a provider or a trial
  // timer. Restore its model from the service, then expire the subscription.
  await sw.evaluate(() => chrome.storage.local.set({ providers: [] }));
  await panel.locator('#settings-view.first-connect').waitFor();
  replies['sync-settings'].connections = true;
  replies.connections = { revision: 1, providers: [{ id: 'mock', name: 'Restored', api: 'openai-completions',
    baseUrl: fake.origin + '/v1', apiKey: 'local-fixture', models: ['fake-model'] }], servers: [] };
  const openedBefore = ctx.pages().length, writesBefore = writes;
  await open();
  await button(menu, 'Continue with Google').click();
  await panel.locator('#chat-view').waitFor();
  await menu.getByText('Synced at').waitFor({ state: 'attached' });
  assert.equal(await menu.getByText('Free during beta.').count(), 0);
  expiredPath = 'connections';
  await panel.evaluate(() => window.dispatchEvent(new Event('focus')));
  await open();
  await menu.getByText(/Subscription ended/).waitFor();
  await panel.evaluate(() => window.dispatchEvent(new Event('focus')));
  assert.equal(refused, 1);
  assert.equal(await panel.locator('#nav-chat').isVisible(), true);
  await button(menu, 'Sign out').click();
  await button(dialog, 'Sign out').click();
  await panel.locator('#nav-account:not(.signed-in)').waitFor();

  // A trial expires while a file is going up. Keep it downloadable.
  replies.me.trial = { active: true, endsAt: Date.now() + 86400000 };
  expiredPath = 'files/';
  await open();
  await button(menu, 'Continue with Google').click();
  await panel.locator('#nav-account.signed-in').waitFor();
  await menu.getByText('Synced at').waitFor({ state: 'attached' });
  await panel.fill('#input', '/snap');
  const [localSnap, uploaded] = await Promise.all([panel.waitForEvent('download'),
    panel.waitForRequest(r => r.url().startsWith(hosted + '/v1/files/') && r.method() === 'PUT'), panel.press('#input', 'Enter')]);
  const bytes = uploaded.postDataBuffer();
  assert.equal(JSON.parse(bytes.subarray(0, bytes.indexOf(10)).toString()).kind, 'snap');
  await open();
  await menu.getByText(/Trial ended/).waitFor();
  await button(menu, 'Sign out').click();
  await dialog.getByText('Download waiting files').click();
  const waiting = dialog.locator('details button');
  assert.equal(await waiting.count(), 1);
  const [retained] = await Promise.all([panel.waitForEvent('download'), waiting.click({ timeout: 4000 })]);
  assert.ok((await readFile(await retained.path())).equals(await readFile(await localSnap.path())));
  await button(dialog, 'Discard changes and sign out').click();
  await panel.locator('#nav-account:not(.signed-in)').waitFor();
  assert.equal(refused, 2);
  replies.me.trial = { active: false, endsAt: Date.now() - 1 };
  expiredPath = '';
  await open();
  await button(menu, 'Continue with Google').click();
  await panel.locator('#nav-account.signed-in').waitFor();
  await open();
  await menu.getByText(/Trial ended/).waitFor();
  await grab();
  assert.equal(await button(panel, 'Save chat').isVisible(), false);
  assert.equal(writes, writesBefore);
  assert.equal(ctx.pages().length, openedBefore);
  console.log('PASS Cloud sign-in, offline chat ownership, pending downloads and sign-out');
} finally {
  await ctx.close();
  await fake.close();
}
