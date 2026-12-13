// Exercise the built extension without a real search account or provider.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';
import { resolve } from 'node:path';

const ext = resolve('extension');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', viewport: { width: 360, height: 760 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const url = fake.origin + '/fixture.html';
  const p = await ctx.newPage();
  await p.goto(url);
  const id = await sw.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.url === url).id, url);
  await sw.evaluate((baseUrl) => chrome.storage.local.set({
    settings: { termsAccepted: '2026-12-12' },
    profiles: [{ id: 'fake', name: 'Fake', api: 'openai-completions', baseUrl, modelId: 'fake-model', apiKey: 'placeholder' }],
    activeProfileId: 'fake', servers: [{ id: 'search', name: 'Web Search', url: 'https://mcp.tavily.com/mcp', ask: true }],
  }), fake.origin + '/v1');
  const panel = await ctx.newPage();
  const requests = [];
  const clubPhoto = Promise.withResolvers();
  let bakeryPhotos = Promise.withResolvers();
  let threePending = Promise.withResolvers();
  let pendingPhotos = 0;
  const waitForPhotos = () => Promise.race([threePending.promise, new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Missing automatic photo requests')), 3000).unref())]);
  await panel.route(/^https:\/\/(?!mcp\.tavily\.com\/)/, async (route) => {
    const req = route.request();
    requests.push(req);
    const url = new URL(req.url());
    if (/^\/(pastry\.notes|localbrunch|beachguide|coffeewalks|weekendtea|reel\/bakery)/.test(url.pathname)) {
      if (++pendingPhotos === 3) threePending.resolve();
      await bakeryPhotos.promise;
      return route.abort();
    }
    if (url.pathname === '/@fixture_club') {
      await clubPhoto.promise;
      const user = { uniqueId: 'fixture_club', avatarMedium: 'https://p19-common-sign.tiktokcdn-us.com/fixture.png' };
      const data = { __DEFAULT_SCOPE__: { 'webapp.user-detail': { userInfo: { user } } } };
      return route.fulfill({ contentType: 'text/html', body: `<script type="application/json" id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify(data)}</script>` });
    }
    if (url.pathname === '/reel/Guide123/') {
      return route.fulfill({ contentType: 'text/html', body: `<link rel="canonical" href="${url.href}">
        <meta property="og:url" content="https://www.instagram.com/guide.trails/reel/Guide123/">
        <meta property="og:image" content="https://images.cdninstagram.com/trails.png">` });
    }
    if (url.pathname === '/p/fake1/') {
      return route.fulfill({ contentType: 'text/html', body: `<meta property="og:url" content="${url.href}">
        <meta property="og:image" content="https://cdninstagram.com.other.example/track.png">` });
    }
    if (url.pathname === '/reel/fake2/') {
      return route.fulfill({ status: 302, headers: { location: 'https://other.example/login' } });
    }
    if (url.hostname === 'www.instagram.com' || url.hostname === 'www.tiktok.com') {
      const instagram = url.hostname === 'www.instagram.com';
      const canonical = instagram ? url.href : 'https://www.tiktok.com/@different';
      const image = instagram ? 'https://images.cdninstagram.com/avatar.png' : 'https://p16.tiktokcdn.com/avatar.png';
      return route.fulfill({ contentType: 'text/html', body: `<head><meta property="og:url" content="${canonical}">
        <meta property="og:image" content="${image}"></head><img src="https://other.example/tracking.png">` });
    }
    if (url.hostname === 'www.youtube.com') {
      return route.fulfill({ contentType: 'text/html', body: `<head></head><body>
        <link rel="canonical" href="https://www.youtube.com/channel/fixture">
        <link rel="alternate" href="https://m.youtube.com/@fixture_notes">
        <meta property="og:image" content="https://yt3.googleusercontent.com/fixture">` });
    }
    if (url.hostname === 'p19-common-sign.tiktokcdn-us.com' || url.hostname === 'yt3.googleusercontent.com' || url.hostname === 'images.cdninstagram.com' || url.hostname === 'i.ytimg.com') {
      return route.fulfill({ path: resolve('static/icons/128.png'), contentType: 'image/png' });
    }
    return route.abort();
  });
  const bakeryExtracts = [];
  const firstBatch = Promise.withResolvers();
  let active = 0, peak = 0, searches = 0, extracts = 0;
  panel.on('pageerror', (e) => console.error(e.message));
  await panel.route('https://mcp.tavily.com/**', async (route) => {
    const { id, method, params } = route.request().postDataJSON();
    let result = {};
    if (method === 'initialize') result = { protocolVersion: '2025-06-18' };
    if (method === 'tools/list') result = { tools: ['tavily_search', 'tavily_extract'].map((name) => ({
      name, inputSchema: { type: 'object', properties: { query: { type: 'string' }, urls: { type: 'array', items: { type: 'string' } }, max_results: { type: 'number' } } },
    })) };
    if (method === 'tools/call') {
      if (params.arguments.query === 'fixture bakery') {
        const results = [
          { url: 'https://www.instagram.com/pastry.notes?hl=en' },
          ...['localbrunch', 'beachguide', 'coffeewalks', 'weekendtea'].map((handle, i) => ({
            url: 'https://www.instagram.com/reel/bakery' + i + '?hl=en',
            content: 'Review\n- Author: @' + handle + ' (Local guide)\n- Mentions: @taggedonly',
          })),
        ];
        result = { content: [{ type: 'text', text: JSON.stringify({ results }) }] };
      } else if (params.arguments.urls?.some((u) => u.includes('pastry.notes'))) {
        bakeryExtracts.push(params.arguments.urls);
        result = { content: [{ type: 'text', text: 'Local bakery reviews.' }] };
      } else if (params.name === 'tavily_search') {
        searches++;
        peak = Math.max(peak, ++active);
        await new Promise((r) => setTimeout(r, 100));
        active--;
        result = { content: [{ type: 'text', text: 'https://www.instagram.com/fixture_weekend/ https://www.tiktok.com/@fixture_club https://ride.example/homes https://www.tiktok.com/@fixture_family https://www.youtube.com/@fixture_notes' }] };
      } else {
        extracts++;
        await firstBatch.promise;
        result = { content: [{ type: 'text', text: 'Weekend ride guide https://www.youtube.com/watch?v=example0001 https://www.youtube.com/watch?v=example0002 https://www.instagram.com/p/fake1/ https://www.instagram.com/reel/fake2/ https://www.instagram.com/reel/Guide123/ https://ride.example/e https://www.youtube.com/watch?v=example0003' }] };
      }
    }
    await route.fulfill({ status: 200, json: { jsonrpc: '2.0', id, result } });
  });
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + id);
  await panel.click('#nav-skills');
  await panel.getByText(/Needs Web Search \(connected\)/).first().waitFor({ timeout: 5000 });
  await panel.click('#nav-skills');
  await panel.fill('#input', '/find-local-creators fixture rides in Acton, Concord and Maynard');
  await panel.press('#input', 'Enter');
  try {
    await panel.locator('.creator-pick').first().waitFor({ timeout: 4500 });
    assert.equal(await panel.locator('.creator-pick').count(), 3);
    assert.equal(await panel.locator('.data').count(), 0);
    // Photos start without a click. Hold one request across the next render.
    await panel.locator('.creator-pick').first().locator('.creator-avatar img').waitFor({ timeout: 2500 });
    assert.equal(await panel.getByRole('button', { name: /Load photos/ }).count(), 0);
    await panel.getByRole('button', { name: 'Partners', exact: true }).click();
    await panel.locator('.creator-pick:visible summary').click();
    assert.match(await panel.locator('.creator-pick:visible').innerText(), /free bike check/);
    assert.equal(await panel.locator('.creator-pick:visible .creator-avatar').innerText(), 'MB');
    assert.equal(requests.length, 3);
  } finally { firstBatch.resolve(); }
  await panel.getByText('Done: compared local ride guides.').first().waitFor({ timeout: 5500 }).catch(() => {});
  console.log({ searches, peak, extracts });
  if (!await panel.locator('.creator-pick').count()) console.log((await panel.locator('body').innerText()).slice(-1100));
  assert.equal(peak, 3);
  assert.equal(searches, 6);
  assert.equal(extracts, 1);
  const view = panel.locator('.creator-results');
  assert.equal(await view.count(), 1);
  assert.equal(await view.locator('.creator-pick').count(), 5);
  assert.equal(await view.locator('.creator-pick:visible').count(), 1);
  assert.match(await view.locator('.creator-pick:visible').innerText(), /free bike check/);
  assert.equal(requests.length, 3, 'no duplicate or hidden-card requests during the second batch');
  clubPhoto.resolve();
  await view.locator('.creator-pick:visible .creator-avatar img').waitFor({ timeout: 3000 });
  const filter = (name) => view.getByRole('button', { name, exact: true }).click();
  await filter('Excluded');
  assert.match(await view.locator('.creator-pick:visible').innerText(), /real estate/);
  await filter('Creators');
  assert.equal(await view.locator('.creator-pick:visible').count(), 3);
  assert.match(await view.locator('.creator-pick:visible').first().innerText(), /6 of 28 comments/);
  assert.match(await view.innerText(), /Audience (interest )?unconfirmed/);
  assert.match(await view.innerText(), /Unverified/);
  await filter('All');
  assert.equal(await panel.locator('.data').count(), 1);
  assert.equal(await panel.locator('.data tbody tr').count(), 2);
  assert.equal(await panel.locator('table tbody').getByText('Weekend ride guide').count(), 1);
  const picks = view.locator('.creator-pick');
  await picks.first().locator('.creator-avatar img').waitFor({ timeout: 3000 });
  await picks.first().locator('.creator-posts img').nth(2).waitFor({ timeout: 3000 });
  assert.equal(await picks.nth(1).locator('.creator-avatar').innerText(), 'FT');
  await picks.nth(2).locator('.creator-avatar img').waitFor({ timeout: 3000 });
  await view.locator('.creator-load').waitFor({ state: 'hidden', timeout: 3000 });
  assert.equal(await picks.first().locator('.sources a:visible').count(), 1);
  assert.equal(await picks.nth(1).locator('.sources a:visible').count(), 3);
  await picks.nth(3).locator('.creator-avatar img').waitFor({ timeout: 3000 });
  assert.equal(await picks.nth(1).locator('.creator-posts img').count(), 1);
  assert.equal(requests.length, 14);
  for (const req of requests) {
    assert.equal(req.headers().cookie, undefined);
    assert.equal(req.headers().referer, undefined);
    assert.equal(req.headers().authorization, undefined);
    assert.ok(['www.instagram.com', 'images.cdninstagram.com', 'www.tiktok.com', 'i.ytimg.com', 'www.youtube.com', 'yt3.googleusercontent.com', 'p19-common-sign.tiktokcdn-us.com'].includes(new URL(req.url()).hostname));
  }
  await filter('Partners');
  await filter('All');
  assert.equal(await picks.first().locator('img').count(), 4);
  for (const [width, colorScheme] of [[360, 'light'], [320, 'dark'], [470, 'light']]) {
    await panel.setViewportSize({ width, height: 800 });
    await panel.emulateMedia({ colorScheme });
    await view.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    assert.ok(await view.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
    if (process.env.HARNESS203_SHOTS) await panel.screenshot({ animations: 'disabled', path: resolve(process.env.HARNESS203_SHOTS, 'creators-' + width + '.png') });
  }
  // A mixed extract, links from reel authors, and a final answer longer than the viewport.
  await panel.click('#clear');
  await panel.setViewportSize({ width: 360, height: 800 });
  await panel.fill('#input', '/find-local-creators fixture bakery');
  await panel.press('#input', 'Enter');
  await panel.getByText(/Bakery results complete/).first().waitFor({ timeout: 6000 });
  await panel.locator('#clear:enabled').waitFor({ timeout: 3000 });
  await waitForPhotos();
  assert.equal(pendingPhotos, 3, 'at most three new requests in flight');
  await view.getByRole('button', { name: 'Cancel loading photos' }).click({ timeout: 2000 });
  bakeryPhotos.resolve();
  await view.locator('.creator-load').waitFor({ state: 'hidden', timeout: 3000 });
  assert.equal(await view.locator('.creator-avatar').first().innerText(), 'PN');
  if (process.env.HARNESS203_SHOTS) await panel.screenshot({ animations: 'disabled', path: resolve(process.env.HARNESS203_SHOTS, 'bakery.png') });
  assert.equal(await panel.locator('.creator-pick:visible').count(), 6);
  assert.equal(await view.locator('.data').count(), 0);
  assert.equal(await view.locator('.creator-pick').last().locator('a').count(), 0);
  assert.equal(await view.locator('.creator-pick').nth(1).locator('a[href*="/reel/bakery0"]:visible').count(), 1);
  assert.deepEqual(bakeryExtracts, [['https://www.instagram.com/pastry.notes/']]);
  const inPanel = () => view.locator('.creator-pick').first().evaluate((node) => {
    const panel = document.getElementById('messages').getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return box.top >= panel.top && box.top < panel.bottom - 100;
  });
  assert.ok(await inPanel(), 'first lead is visible after the long final answer');
  await panel.getByRole('button', { name: 'View 6 local leads' }).click({ timeout: 2000 });
  assert.ok(await inPanel(), 'the final reply links back to the cards');
  await filter('Creators');
  assert.equal(pendingPhotos, 3, 'cancelled loads stay cancelled');

  // The model can finish while previews are in flight. Starting over should
  // cancel them before even the first image host can be contacted.
  await panel.click('#clear');
  pendingPhotos = 0;
  bakeryPhotos = Promise.withResolvers();
  threePending = Promise.withResolvers();
  await panel.fill('#input', '/find-local-creators fixture bakery');
  await panel.press('#input', 'Enter');
  await panel.getByText(/Bakery results complete/).first().waitFor({ timeout: 6000 });
  await waitForPhotos();
  const aborted = panel.waitForEvent('requestfailed', {
    predicate: req => req.url().includes('/pastry.notes/') && req.failure().errorText.includes('ABORTED'),
    timeout: 3000,
  });
  await panel.click('#clear');
  try { await aborted; } finally { bakeryPhotos.resolve(); }
  assert.equal(await view.count(), 0);
  assert.equal(pendingPhotos, 3, 'new chat cancels the remaining previews');
} finally {
  await ctx.close();
  await fake.close();
}
