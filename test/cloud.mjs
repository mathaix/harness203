// Run against --cloud-staging. Exercise the packaged panel without a Google account or live Cloud traffic.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';
import { hosted } from '../src/panel/cloud/client.js';

const ext = resolve('extension');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium',
  viewport: { width: 360, height: 760 }, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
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
  let offline = false, writes = 0, holdConsent = false;
  const release = Promise.withResolvers();
  const replies = {
    'hosted/token': { token: crypto.randomUUID() },
    me: { accountId: 'test', deviceId: 'one', email: 'test@example.org', expiresAt: Date.now() + 86400000 },
    'activity-consent': { available: true, activity: false },
    'sync-settings': { connections: false },
    'file-consent': { available: true, files: false, changedAt: 1 },
    inventory: { items: [], watermark: 'one' }, changes: { changes: [] }, logout: {},
  };
  await ctx.route(/^https?:/, route => {
    const url = route.request().url();
    if (url.startsWith(fake.origin + '/')) return route.continue();
    if (!url.startsWith(hosted + '/v1/') || offline) return route.abort();
    const path = url.slice(hosted.length + 4).split('?')[0];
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
  await panel.evaluate(() => {
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      const start = new URL(url), back = new URL(start.searchParams.get('redirect_uri'));
      back.searchParams.set('state', start.searchParams.get('state'));
      back.searchParams.set('code', 'local');
      return back.href;
    };
  });
  await open();
  assert.equal(await panel.locator('.cloud-fixtures').count(), 0);
  const opened = ctx.waitForEvent('page', { timeout: 8000 });
  await button(menu, 'Continue with Google').click();
  await (await opened).close();
  await open();
  await menu.getByText('Synced at').waitFor();
  offline = true;
  await panel.reload();
  await open();
  await menu.getByText(/Offline\./).waitFor();
  assert.match(await menu.innerText(), /Save chat after reconnecting/);
  await grab();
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
  const files = menu.getByLabel('Also save snaps and files harness203 saves');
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
  await dialog.waitFor();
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
  console.log('PASS Cloud sign-in, offline chat ownership, pending downloads and sign-out');
} finally {
  await ctx.close();
  await fake.close();
}
