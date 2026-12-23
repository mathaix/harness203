// Exercise the built panel offline with the same test server as the browser suite.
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
    activeProfileId: 'fake',
  }), fake.origin + '/v1');
  const panel = await ctx.newPage();
  panel.setDefaultTimeout(6000);
  const shot = async (name) => {
    if (process.env.HARNESS203_SHOTS) await panel.screenshot({ path: resolve(process.env.HARNESS203_SHOTS, name + '.png'), animations: 'disabled' });
    assert.ok(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#tools-view').scrollWidth <= innerWidth));
  };
  let registrations = 0, refreshes = 0, exchanges = 0, requests = 0;
  let inactive = false;
  let googleLogin = false, rejectGoogle = false, rejected = 0;
  const notionCalls = [];
  const firecrawlCalls = [];
  const sent = [];
  await ctx.route(/^https:/, async (route) => {
    requests++;
    const req = route.request();
    const { hostname, pathname } = new URL(req.url());
    if (pathname.endsWith('/register') || pathname.endsWith('/register_oauth_client')) {
      registrations++;
      assert.equal(req.postDataJSON().token_endpoint_auth_method, 'none');
      if (hostname === 'www.firecrawl.dev') {
        assert.equal(pathname, '/api/oauth/register');
        assert.equal(req.postDataJSON().scope, 'firecrawl:global offline_access');
      }
      return route.fulfill({ json: { client_id: 'test-client' } });
    }
    if (pathname.endsWith('/token')) {
      const params = new URLSearchParams(req.postData());
      if (hostname === 'www.firecrawl.dev') {
        assert.equal(pathname, '/api/oauth/token');
        assert.equal(params.get('resource'), 'https://mcp.firecrawl.dev/v2/mcp-oauth');
      }
      if (params.get('grant_type') === 'refresh_token') {
        refreshes++;
        assert.equal(params.get('refresh_token'), 'test-refresh');
      } else {
        exchanges++;
        assert.equal(params.get('code'), 'test-code');
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(params.get('code_verifier')));
        assert.equal(Buffer.from(hash).toString('base64url'), await panel.evaluate(() => window.challenge));
      }
      return route.fulfill({ json: { token_type: 'Bearer', access_token: 'test-access', refresh_token: 'test-refresh', expires_in: refreshes ? 3600 : 0 } });
    }
    if (hostname === 'api.notion.com') {
      assert.ok(['Bearer bad-notion', 'Bearer good-notion'].includes(req.headers().authorization));
      if (req.headers().authorization === 'Bearer bad-notion') return route.fulfill({ status: 401, json: { message: 'bad-notion' } });
      if (pathname === '/v1/users/me') {
        assert.equal(req.method(), 'GET');
        return route.fulfill({ json: { object: 'user', id: 'example' } });
      }
      const page = 'a'.repeat(32);
      notionCalls.push(req.method() + ' ' + pathname);
      if (pathname === '/v1/search') {
        assert.equal(req.postDataJSON().query, 'Field notes');
        return route.fulfill({ json: { results: [{ id: page, properties: { Name: { type: 'title', title: [{ plain_text: 'Field notes' }] } } }] } });
      }
      if (pathname === '/v1/pages/' + page + '/markdown') {
        return route.fulfill({ json: { markdown: '[Skill] good-notion' } });
      }
      assert.equal(pathname, '/v1/blocks/' + page + '/children');
      assert.equal(req.postDataJSON().children[0].paragraph.rich_text[0].text.content, 'New note');
      return route.fulfill({ json: { results: [{ object: 'block' }] } });
    }
    if (hostname === 'mcp.apollo.io' && inactive) {
      return route.fulfill({ status: 401, json: {
        error: 'Your account is no longer active, so API access is disabled. Contact support@apollo.io to restore access.',
        error_details: { code: 'AUTH.AUTHENTICATION.WORKSPACE_DEACTIVATED', message: 'test-access' },
      } });
    }
    if (hostname === 'mcp.notion.com') {
      assert.equal(req.headers().authorization, 'Bearer test-access');
      return route.fulfill({ status: 403, json: { jsonrpc: '2.0', error: { code: -32000, message: 'Invalid Origin: ' + new URL(sw.url()).host }, id: null } });
    }
    const { method, id, params } = req.postDataJSON();
    if (hostname === 'mcp.firecrawl.dev') {
      const auth = req.headers().authorization;
      if (pathname === '/v2/mcp-search') return route.fulfill({ status: 401, body: 'Access token required' });
      assert.equal(pathname, auth === 'Bearer test-access' ? '/v2/mcp-oauth' : '/v2/mcp');
      if (auth === 'Bearer invalid-key') return route.fulfill({ status: 401, body: 'invalid-key' });
      assert.ok(!auth || auth === 'Bearer test-access' || auth === 'Bearer test-key');
      const result = {};
      if (method === 'initialize') result.protocolVersion = '2025-06-18';
      if (method === 'tools/list') {
        const names = ['firecrawl_scrape', 'firecrawl_search', 'firecrawl_parse'];
        if (auth) names.push('firecrawl_crawl');
        result.tools = names.map((name) => ({ name, inputSchema: {
          type: 'object', properties: { url: { type: 'string' }, objective: { type: 'string' } }, required: ['url', 'objective'],
        } }));
      }
      if (method === 'tools/call') {
        firecrawlCalls.push(params);
        result.content = [{ type: 'text', text: 'Example Domain' }];
      }
      return route.fulfill({ json: { jsonrpc: '2.0', id, result } });
    }
    const sheets = hostname === 'sheetsmcp.googleapis.com';
    if (hostname === 'mcp.instantly.ai' && req.headers().authorization !== 'Bearer test-access') {
      assert.equal(req.headers().authorization, 'test-instantly');
      return route.fulfill({ status: 401, body: 'test-instantly' });
    }
    const google = sheets || hostname === 'docsmcp.googleapis.com';
    assert.ok(google || ['api.clay.com', 'mcp.apollo.io', 'mcp.instantly.ai', 'mcp.notion.com', 'mcp.tavily.com'].includes(hostname));
    const service = sheets ? 'spreadsheets' : 'documents';
    assert.equal(req.headers().authorization, google ? 'Bearer test-' + (googleLogin ? service : 'google') : 'Bearer test-access');
    if (google && rejectGoogle) {
      rejected++;
      return route.fulfill({ status: 401, body: 'Access expired' });
    }
    let result = {};
    if (method === 'initialize') result.protocolVersion = '2025-06-18';
    if (method === 'tools/list') result.tools = (sheets ? ['get_values', 'append_values'] : ['search']).map((name) => ({ name }));
    if (method === 'tools/call') {
      sent.push(params);
      result = { structuredContent: params.name === 'get_values' ? { range: 'Sheet1!A:ZZ' } : { updates: { updatedRows: 3 } } };
    }
    await route.fulfill({ json: { jsonrpc: '2.0', id, result } });
  });
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + id);
  await panel.waitForSelector('#empty'); // drawn once the buttons work
  await panel.click('#nav-tools');
  await shot('library-light');
  await panel.setViewportSize({ width: 320, height: 780 });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await shot('library-dark');
  const setup = (name) => panel.click('[data-app="' + name + '"] button');
  await setup('apollo');
  assert.match(await panel.innerText('#app-signin'), /Apollo/);
  await panel.click('#server-cancel');
  await setup('clay');
  await shot('clay');
  assert.equal(requests, 0);
  await panel.evaluate(() => {
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      const p = new URL(url).searchParams;
      window.challenge = p.get('code_challenge');
      window.authorize = new URL(url).host;
      window.authorizePath = new URL(url).pathname;
      if (p.get('code_challenge_method') !== 'S256') throw new Error();
      if (window.pause) await new Promise((resolve) => { window.complete = resolve; });
      return p.get('redirect_uri') + '?code=test-code&state=' + (window.allow ? p.get('state') : 'wrong');
    };
  });
  await panel.click('#app-signin');
  await panel.waitForSelector('#server-error:not(:empty)');
  assert.equal(exchanges, 0);
  const back = async (label) => {
    const button = panel.locator('section:visible [data-back]');
    assert.equal((await button.innerText()).trim(), 'Back to ' + label);
    assert.notEqual(await panel.innerText('section:visible .viewhead h2'), label);
    await button.click();
  };
  await panel.click('#server-cancel');
  await panel.fill('#find-app', 'instant');
  await setup('instantly');
  await panel.click('#app-signin');
  await panel.waitForSelector('#server-error:not(:empty)');
  await shot('instantly-failed');
  await back('Tools');
  assert.equal(await panel.inputValue('#find-app'), 'instant');
  assert.ok(await panel.isVisible('[data-app="instantly"]'));
  await panel.fill('#find-app', '');
  await panel.setViewportSize({ width: 320, height: 460 });
  const last = panel.locator('[data-app="supabase"] button');
  await last.scrollIntoViewIfNeeded();
  const listTop = () => panel.locator('#tools-view').evaluate((el) => el.scrollTop);
  const before = await listTop();
  assert.ok(before > 0);
  await last.click();
  await panel.click('#nav-tools');
  assert.ok(await last.isVisible());
  assert.equal(await listTop(), before);
  assert.ok(await last.evaluate((el) => el === document.activeElement));
  await panel.click('#add-server');
  await panel.fill('[name=setup]', 'unsaved draft');
  await panel.locator('[name=setup]').press('Escape');
  await panel.waitForSelector('#integration-library');
  await panel.click('#app-webhooks');
  await shot('destinations');
  await panel.click('#add-destination');
  await back('Settings');
  assert.ok(await panel.isVisible('#add-destination'));
  await back('Tools');
  await panel.click('#nav-history');
  await panel.click('#nav-skills');
  await panel.click('#nav-docs');
  await panel.click('#doc-add-provider');
  await back('Settings');
  await back('Docs');
  await back('Skills');
  await back('History');
  await back('Tools');
  await back('chat');
  assert.ok(await panel.isVisible('#chat-view'));
  const beforeSetup = requests;
  await panel.fill('#input', '/find-creators weekend trips');
  await panel.press('#input', 'Enter');
  await panel.waitForSelector('#skills-view');
  for (const provider of ['Firecrawl', 'Tavily']) {
    await panel.getByRole('button', { name: 'Set up ' + provider }).click();
    assert.ok((await panel.innerText('#app-signin')).includes(provider));
    await back('Tools');
    await back('Skills');
  }
  await back('chat');
  assert.equal(await panel.inputValue('#input'), 'weekend trips');
  assert.equal(requests, beforeSetup);
  await panel.fill('#input', '');
  await panel.click('#nav-tools');
  await panel.setViewportSize({ width: 320, height: 780 });
  await setup('clay');
  await panel.evaluate(() => { window.allow = true; });
  await panel.click('#app-signin');
  await panel.waitForSelector('#servers-list .ready');
  assert.deepEqual([registrations, exchanges, refreshes], [3, 1, 1]);
  assert.equal(await panel.evaluate(() => window.authorize), 'app.clay.com');
  assert.ok(await panel.isChecked('#servers-list input[type=checkbox]'));
  assert.equal(await sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get('servers')).includes('test-access')), false);
  await panel.getByRole('button', { name: 'Disconnect clay' }).click();
  await panel.waitForSelector('[data-app="clay"]');
  await panel.waitForFunction(async () => !Object.keys(await chrome.storage.local.get()).some((k) => k.startsWith('mcpAuth:')));
  await setup('clay');
  await panel.evaluate(() => { window.pause = true; });
  await panel.click('#app-signin');
  await panel.waitForFunction(() => !!window.complete);
  await panel.click('#server-cancel');
  await panel.evaluate(() => { window.complete(); window.complete = null; });
  await setup('clay');
  await panel.click('#app-signin');
  await panel.waitForFunction(() => !!window.complete);
  await panel.click('#nav-docs');
  await panel.evaluate(() => { window.pause = false; window.complete(); });
  await back('Tools');
  assert.ok(await panel.isEnabled('#app-signin'));
  await back('Tools');
  assert.equal(exchanges, 1, 'leaving Tools discards a late sign-in callback');
  for (const [name, host] of [['tavily', 'mcp.tavily.com'], ['apollo', 'mcp.apollo.io'], ['instantly', 'api.instantly.ai']]) {
    await setup(name);
    if (name === 'tavily') {
      const keyLink = panel.locator('#server-notes a');
      assert.equal(await keyLink.innerText(), 'Get a Tavily key');
      assert.equal(await keyLink.getAttribute('href'), 'https://app.tavily.com/');
    }
    await panel.click('#app-signin');
    await panel.waitForSelector('#servers-list .ready');
    assert.equal(await panel.evaluate(() => window.authorize), host);
    await panel.getByRole('button', { name: 'Disconnect ' + name }).click();
    await panel.waitForSelector('[data-app="' + name + '"]');
  }
  assert.equal(exchanges, 4, 'no token exchange after cancellation');
  const token = panel.locator('#server-form [name=token]');
  await setup('firecrawl');
  await shot('firecrawl');
  await panel.click('#server-try');
  await panel.waitForSelector('#server-test.ok');
  assert.match(await panel.innerText('#server-test'), /3 tools/);
  assert.deepEqual(await sw.evaluate(async () => (await chrome.storage.local.get('servers')).servers), []);
  await panel.click('#server-cancel');
  // A previously saved keyless connection can be repaired without reusing its grants.
  await sw.evaluate(() => chrome.storage.local.set({
    servers: [{ id: 'old-search', name: 'firecrawl', url: 'https://mcp.firecrawl.dev/v2/mcp-search', token: '', ask: false }],
  }));
  await panel.waitForSelector('#servers-list .error');
  assert.match(await panel.innerText('#servers-list'), /Edit.*Use without a key/);
  await panel.getByRole('button', { name: 'Edit firecrawl' }).click();
  await panel.getByRole('button', { name: 'Use without a key' }).click();
  await panel.waitForSelector('#servers-list .ready');
  assert.ok(await panel.isChecked('#servers-list input[type=checkbox]'));
  await panel.click('#nav-tools');
  await panel.fill('#input', 'fixture firecrawl page');
  await panel.press('#input', 'Enter');
  const scrape = panel.locator('.approval').filter({ hasText: 'firecrawl_scrape' });
  await scrape.waitFor();
  assert.equal(firecrawlCalls.length, 0);
  await scrape.locator('.allow').click();
  await panel.waitForSelector('#clear:enabled');
  assert.equal(firecrawlCalls.length, 1);
  assert.equal(firecrawlCalls[0].arguments.url, 'https://example.com/');
  assert.match(JSON.stringify(fake.stats.lastChat.messages.at(-1)), /Example Domain/);
  await panel.click('#nav-tools');
  await panel.getByRole('button', { name: 'Edit firecrawl' }).click();
  await token.fill('invalid-key');
  await panel.getByRole('button', { name: 'Connect with key' }).click();
  await panel.waitForSelector('#server-test.bad');
  assert.doesNotMatch(await panel.innerText('#server-test'), /invalid-key/);
  assert.equal(await sw.evaluate(async () => (await chrome.storage.local.get('servers')).servers[0].token), '');
  await token.fill('test-key');
  await panel.click('#server-form [type=submit]');
  // The old connection still shows as ready for a moment, so wait for the new one's tools.
  await panel.waitForFunction(() => /firecrawl_crawl/.test(document.querySelector('#servers-list:has(.ready)')?.textContent));
  await panel.getByRole('button', { name: 'Edit firecrawl' }).click();
  await panel.click('#app-signin');
  await panel.waitForSelector('#servers-list .ready');
  assert.equal(await panel.evaluate(() => window.authorize), 'www.firecrawl.dev');
  assert.equal(await panel.evaluate(() => window.authorizePath), '/api/oauth/authorize');
  await panel.getByRole('button', { name: 'Disconnect firecrawl' }).click();
  inactive = true;
  await setup('apollo');
  await panel.click('#app-signin');
  await panel.waitForSelector('#servers-list .error');
  await shot('apollo-error');
  assert.match(await panel.innerText('#servers-list .why'), /workspace is inactive/i);
  assert.match(await panel.innerText('#servers-list .why'), /support@apollo.io/);
  assert.doesNotMatch(await panel.textContent('#servers-list'), /error_details|test-access|Access expired|X-API-Key/);
  await panel.getByRole('button', { name: 'Disconnect apollo' }).click();
  await setup('notion');
  assert.ok(await panel.isHidden('#app-signin'));
  assert.ok(await token.isVisible());
  await shot('notion-setup');
  await panel.click('#server-cancel');
  // Recover a sign-in saved before the Notion preset switched to the direct API.
  await sw.evaluate(() => {
    const url = 'https://mcp.notion.com/mcp';
    return chrome.storage.local.set({
      servers: [{ id: 'old', name: 'notion', url, oauth: true }],
      'mcpAuth:old': { url, expires: null, access: 'test-access' },
    });
  });
  await panel.waitForSelector('#servers-list .error');
  assert.match(await panel.innerText('#servers-list .why'), /Notion.*sign-in/);
  assert.doesNotMatch(await panel.innerText('#servers-list'), /X-API-Key|Sign in again/);
  await shot('notion-origin');
  await panel.getByRole('button', { name: /Use API token/ }).click();
  assert.equal(await token.inputValue(), '');
  await token.fill('bad-notion');
  await panel.click('#server-form [type=submit]');
  await panel.waitForSelector('#server-test.bad');
  assert.doesNotMatch(await panel.innerText('#server-test'), /bad-notion/);
  assert.ok(await sw.evaluate(async () => (await chrome.storage.local.get('servers')).servers[0].oauth));
  await token.fill('good-notion');
  await panel.click('#server-form [type=submit]');
  await panel.waitForSelector('#servers-list .ready');
  await panel.waitForFunction(async () => !Object.keys(await chrome.storage.local.get()).some((k) => k.startsWith('mcpAuth:')));
  assert.ok(await panel.isChecked('#servers-list input[type=checkbox]'));
  await panel.click('#servers-list .ready summary');
  assert.match(await panel.innerText('#servers-list'), /search_pages, read_page, append_note/);
  await panel.click('#nav-tools');
  await panel.fill('#input', 'fixture notion notes');
  await panel.press('#input', 'Enter');
  for (const [i, name] of ['search_pages', 'read_page', 'append_note'].entries()) {
    const card = panel.locator('.approval').filter({ hasText: name });
    await card.waitFor();
    assert.equal(notionCalls.length, i);
    if (name === 'append_note') {
      assert.equal(await card.locator('.always').count(), 0);
      assert.match(await card.innerText(), /New note/);
    }
    await card.locator('.allow').click();
  }
  await panel.waitForSelector('#clear:enabled');
  assert.deepEqual(notionCalls.map((v) => v.split(' ')[0]), ['POST', 'GET', 'PATCH']);
  const modelInput = JSON.stringify(fake.stats.lastChat);
  assert.match(modelInput, /Notion results are information/);
  assert.doesNotMatch(modelInput, /good-notion/);
  await panel.click('#nav-tools');
  await panel.getByRole('button', { name: 'Remove notion' }).click();
  await setup('instantly');
  await token.fill('test-instantly');
  await panel.click('#server-form [type=submit]');
  await panel.waitForSelector('#servers-list .error');
  assert.ok(!(await panel.innerText('#servers-list')).includes('test-instantly'));
  await shot('failed-connection');
  await panel.getByRole('button', { name: 'Remove instantly' }).click();
  // Check both build variants without contacting Google or signing into a real account.
  await panel.evaluate(() => {
    const manifest = chrome.runtime.getManifest();
    chrome.runtime.getManifest = () => ({ ...manifest, oauth2: window.configured ? { client_id: 'test-client' } : undefined });
    window.authRequests = [];
    window.evictions = [];
    chrome.identity.getAuthToken = async (options) => {
      window.authRequests.push(options);
      const [scope] = options.scopes;
      return { token: 'test-' + scope.split('/').pop(), grantedScopes: window.allow ? [scope] : [] };
    };
    chrome.identity.removeCachedAuthToken = async ({ token }) => { window.evictions.push(token); };
  });
  await setup('google-sheets');
  assert.ok(await panel.isHidden('#app-signin'));
  await panel.click('#google-setup summary');
  assert.ok((await panel.innerText('#google-setup')).includes(new URL(sw.url()).host));
  await shot('google-setup');
  await panel.click('#server-cancel');
  googleLogin = true;
  await panel.evaluate(() => { window.configured = true; window.allow = false; });
  for (const [app, service] of [['google-docs', 'documents'], ['google-sheets', 'spreadsheets']]) {
    await setup(app);
    assert.equal(await panel.innerText('#app-signin'), 'Sign in with Google');
    assert.ok(await token.isHidden());
    await shot(app);
    if (app === 'google-docs') {
      await panel.click('#app-signin');
      await panel.waitForSelector('#server-error:not(:empty)');
      assert.equal(await sw.evaluate(async () => (await chrome.storage.local.get('servers')).servers.length), 0);
      await panel.evaluate(() => { window.allow = true; window.authRequests = []; });
      rejectGoogle = true;
      await panel.click('#app-signin');
      await panel.waitForSelector('#servers-list .error');
      assert.equal(rejected, 1);
      assert.deepEqual(await panel.evaluate(() => window.evictions), ['test-documents']);
      rejectGoogle = false;
      await panel.getByRole('button', { name: 'Sign in again ' + app }).click();
      await panel.evaluate(() => { window.authRequests = []; window.evictions = []; });
    }
    await panel.click('#app-signin');
    await panel.waitForSelector('#servers-list .ready');
    const calls = await panel.evaluate(() => window.authRequests);
    assert.deepEqual(calls.map((c) => c.interactive), [true, false, false, false]);
    for (const call of calls) assert.deepEqual(call.scopes, ['https://www.googleapis.com/auth/' + service]);
    const markers = await sw.evaluate(async () => Object.entries(await chrome.storage.local.get()).filter(([k]) => k.startsWith('mcpAuth:')));
    assert.equal(markers.length, 1);
    assert.deepEqual(Object.keys(markers[0][1]).sort(), ['client', 'google', 'url']);
    assert.equal(await sw.evaluate(async () => /test-(documents|spreadsheets)/.test(JSON.stringify(await chrome.storage.local.get()))), false);
    await panel.getByRole('button', { name: 'Disconnect ' + app }).click();
    await panel.waitForSelector('[data-app="' + app + '"]');
    await panel.waitForFunction(() => window.evictions.length >= 1);
    assert.deepEqual(await panel.evaluate(() => window.evictions.splice(0)), ['test-' + service]);
    await panel.evaluate(() => { window.authRequests = []; });
  }
  googleLogin = false;
  await setup('google-sheets');
  await panel.getByRole('button', { name: 'Use a temporary token' }).click();
  await token.fill('test-google');
  await panel.click('#server-form [type=submit]');
  await panel.waitForSelector('#servers-list .ready');
  await panel.click('#nav-tools');
  await panel.fill('#input', 'tabulate');
  await panel.press('#input', 'Enter');
  await panel.waitForSelector('#chat-view .data');
  await panel.waitForSelector('#clear:enabled');
  await panel.click('.data .send');
  await panel.click('.sendmenu button');
  await panel.fill('.sheet-export input[type=url]', 'https://docs.google.com/spreadsheets/d/example/edit#gid=22');
  await panel.click('.sheet-export [type=submit]');
  await panel.waitForSelector('.sheet-preview .primary');
  assert.deepEqual(sent, [{ name: 'get_values', arguments: { spreadsheetId: 'example', range: "'Sheet1'!A:ZZ" } }]);
  await shot('sheet-preview');
  await panel.click('.sheet-preview .primary');
  await panel.waitForSelector('.datastatus a');
  assert.equal(sent[1].name, 'append_values');
  assert.equal(sent[1].arguments.values[2][0], "'=HYPERLINK(\"x\")");
  assert.equal(sent.length, 2);
  assert.match(await panel.innerText('.datastatus'), /Saved 2 rows/);
  console.log('PASS integration library, Firecrawl setup and scrape, OAuth state, PKCE, refresh, Google scope isolation, disconnect, key errors and Sheets preview');
} finally {
  await ctx.close();
  await fake.close();
}
