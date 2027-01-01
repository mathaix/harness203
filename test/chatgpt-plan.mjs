import { planStream } from './plan-stream.mjs';
// Build with --chatgpt or --store. The panel, callback helper and Pi loop are real.
// All OpenAI traffic is intercepted locally. No account or key is used.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const home = mkdtempSync(resolve(tmpdir(), 'h203-companion-'));
const manifest = JSON.parse(readFileSync('extension/manifest.json', 'utf8'));
const storeBuild = manifest.optional_permissions?.includes('nativeMessaging');
const ext = storeBuild ? resolve(home, 'extension') : resolve('extension');
if (storeBuild) {
  // Headless Chrome cannot click Allow in its own dialog. Exercise the
  // already-granted path in a disposable copy. onboarding.mjs tests denial
  // on the real Store manifest. Never change the submitted package.
  cpSync('extension', ext, { recursive: true });
  assert.deepEqual(manifest.optional_permissions, ['nativeMessaging']);
  delete manifest.optional_permissions;
  manifest.permissions.push('nativeMessaging');
  writeFileSync(resolve(ext, 'manifest.json'), JSON.stringify(manifest));
}
const profile = resolve(home, 'Library/Application Support/Google/Chrome');
const install = (...args) => execFileSync(process.execPath, ['scripts/bridge/install-chatgpt.mjs', ...args], {
  env: { ...process.env, HOME: home }, stdio: 'pipe',
});
install();
const registration = resolve(profile, 'NativeMessagingHosts/com.claramap.harness203.json');
const original = readFileSync(registration, 'utf8') + '\n';
writeFileSync(registration, original);
// A Store companion is isolated from the unpacked development host.
const storeId = storeBuild ? createHash('sha256').update(realpathSync(ext)).digest('hex').slice(0, 32)
  .replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16))) : 'abcdefghijklmnop'.repeat(2);
assert.throws(() => install('--store-id', '*'), /32-letter ID/);
install('--store-id', storeId);
const storeRegistration = resolve(profile, 'NativeMessagingHosts/com.claramap.harness203.store.json');
const storeHost = JSON.parse(readFileSync(storeRegistration, 'utf8'));
assert.deepEqual(storeHost.allowed_origins, ['chrome-extension://' + storeId + '/']);
assert.equal(storeHost.name, 'com.claramap.harness203.store');
assert.ok(storeHost.path.endsWith('/' + storeId + '/companion'));
assert.equal(readFileSync(registration, 'utf8'), original);
install();
assert.equal(readFileSync(registration, 'utf8'), original, 'Reinstall leaves an existing registration intact');
const other = JSON.stringify({ ...JSON.parse(original), path: '/another/installation' });
writeFileSync(registration, other);
assert.throws(install, /already owns this browser registration/);
assert.equal(readFileSync(registration, 'utf8'), other);
writeFileSync(registration, original);
const launch = () => chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', viewport: { width: 360, height: 760 },
  args: ['--host-resolver-rules=MAP *.openai.com ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
let ctx = await launch();
const fake = await startFakeServer();
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const issuer = 'https://auth.openai.com';
const client = 'offline-client';
const planModels = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'];
let expectedModel = planModels[0];
let auth, requests = 0, revoked = 0, mode = 'normal', refresh = 0;

function idToken() {
  const payload = { iss: issuer, sub: mode === 'mismatch' ? 'someone-else' : 'offline-user', aud: client,
    exp: Date.now() / 1000 + 3600, nonce: auth.get('nonce') };
  const raw = encode({ alg: 'RS256', kid: 'test' }) + '.' + encode(payload);
  return raw + '.' + sign('sha256', Buffer.from(raw), privateKey).toString('base64url');
}

const answer = item => planStream(item, requests);

try {
  let sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  let site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
  let tab = await sw.evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, site.url());
  let panel = await ctx.newPage();
  panel.setDefaultTimeout(7000);
  const shot = async name => {
    assert.ok(await panel.evaluate(() => document.querySelector('section:not([hidden])').scrollWidth <= innerWidth));
    if (process.env.HARNESS203_SHOTS) await panel.screenshot({ path: resolve(process.env.HARNESS203_SHOTS, name + '.png') });
  };
  panel.on('pageerror', e => console.error(e.name, e.message.slice(0, 120)));
  const intercept = () => ctx.route(/^https?:/, async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.origin === issuer) {
      if (url.pathname === '/api/accounts/authorize') {
        auth = url.searchParams;
        assert.equal(auth.get('code_challenge_method'), 'S256');
        assert.match(auth.get('ext_agent_host_id'), /^urn:uuid:/);
        if (auth.get('client_id') === 'dynamic_agent_client') assert.equal(auth.get('agent_name_hint'), 'Harness203');
        else assert.equal(auth.get('client_id'), client);
        const callback = new URL(auth.get('redirect_uri'));
        assert.equal(callback.hostname, '127.0.0.1');
        callback.search = new URLSearchParams({ state: auth.get('state'), code: 'fixture-code', client_id: client });
        return route.fulfill({ status: 302, headers: { location: callback.href } });
      }
      if (url.pathname === '/.well-known/jwks.json') return route.fulfill({ json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test' }] } });
      const fields = new URLSearchParams(req.postData());
      if (url.pathname === '/api/accounts/oauth/revoke') {
        revoked++;
        return route.fulfill({ status: 200 });
      }
      assert.equal(url.pathname, '/api/accounts/oauth/token');
      assert.equal(fields.get('client_id'), client);
      if (fields.get('grant_type') === 'refresh_token') refresh++;
      else assert.equal(createHash('sha256').update(fields.get('code_verifier')).digest('base64url'), auth.get('code_challenge'));
      if (mode === 'expired-code') return route.fulfill({ status: 400, json: { error: 'private provider text' } });
      const scope = mode === 'no-plan' ? 'openid' : 'chatgpt.tokens.use.direct';
      return route.fulfill({ json: { id_token: idToken(), scope, expires_in: refresh ? 3600 : 5,
        access_token: 'offline-access-' + refresh, refresh_token: 'offline-rotate-' + refresh } });
    }
    if (url.origin !== 'https://api.openai.com') return route.abort();
    assert.equal(req.headers().authorization, 'Bearer offline-access-' + refresh);
    if (url.pathname === '/v1/models' && mode === 'no-models')
      return route.fulfill({ status: 403, json: { message: 'private provider text' } });
    if (url.pathname === '/v1/models') return route.fulfill({ json: { models: [
      { visibility: 'hidden', slug: 'hidden' },
      ...planModels.map((slug, index) => ({ visibility: 'list', slug, display_name: index ? slug : 'Sample model' })),
    ] } });
    assert.equal(url.pathname, '/v1/responses');
    const p = req.postDataJSON();
    requests++;
    assert.equal(p.model, expectedModel);
    assert.equal(p.stream, true);
    assert.equal(p.reasoning, undefined, 'The plan model chooses the reasoning default. GPT-6 rejects effort none.');
    if (p.input[0]?.tools?.[0]?.name === 'check_connection') {
      assert.equal(p.input[0].tools.length, 1);
      assert.doesNotMatch(JSON.stringify(p), /fixture.html|harness203 test page/i);
      return route.fulfill({ contentType: 'text/event-stream', body: answer({
        type: 'message', role: 'assistant', id: 'probe', content: [{ type: 'output_text', text: 'ready', annotations: [] }],
      }) });
    }
    assert.ok(p.input.some(item => item.role === 'developer' && item.content));
    assert.equal(p.store, false);
    assert(!p.tools && !p.temperature && !p.max_output_tokens);
    assert(!p.input.some(m => m.role === 'system'));
    assert(p.input.some(m => m.type === 'additional_tools' && m.tools.some(t => t.name === 'read_text')));
    const functions = p.input.filter(item => item.type === 'additional_tools').flatMap(item => item.tools);
    assert.ok(functions.length > 0 && functions.every(tool => tool.strict === false),
      expectedModel + ' must receive explicit non-strict tool definitions');
    if (mode === 'bad-effort') return route.fulfill({ status: 400, json: { error: {
      code: 'unsupported_value', param: 'reasoning.effort', message: 'private provider text',
    } } });
    if (mode === 'limit') return route.fulfill({ status: 429, json: { message: 'private provider text' } });
    const prev = p.input.at(-1);
    const call = (name, args) => ({ type: 'function_call', id: 'fc_' + requests, call_id: 'call_' + requests, name, arguments: JSON.stringify(args) });
    let item = { type: 'message', role: 'assistant', id: 'msg_' + requests, content: [{ type: 'output_text', text: 'Finished the offline check.', annotations: [] }] };
    if (prev.role === 'user') item = call('read_text', {});
    else if (p.input.findLast(m => m.type === 'function_call')?.name === 'read_text') {
      assert.match(JSON.stringify(prev), /harness203 test page/i);
      item = call('click', { target: '#buy' });
    }
    return route.fulfill({ contentType: 'text/event-stream', body: answer(item) });
  });
  await intercept();
  // Intercept Chrome-owned popups before navigation, including after reload.
  const login = async () => {
    await panel.evaluate(() => {
      chrome.windows.create = async ({ url }) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error('Simulated callback failed');
      };
    });
    assert.equal(await panel.locator('.chatgpt-connect input').count(), 0);
    await panel.click('.chatgpt-connect .primary');
    await panel.waitForSelector('#provider-ready:not([hidden]), .chatgpt-connect [role=status]:not(:empty)');
    await panel.waitForFunction(() => !document.querySelector('#provider-ready').hidden ||
      !document.querySelector('.chatgpt-connect .primary')?.disabled, null, { timeout: 8500 });
    assert.equal(await panel.isVisible('#provider-ready'), mode === 'normal');
  };
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await panel.click('#terms-accept');
  await panel.check('#provider-options input[value=chatgpt]');
  await shot('chatgpt-setup');
  // After Allow, Chrome 159 keeps the original document's runtime bindings.
  // The test profile already has the grant. Only a new document should see it.
  if (storeBuild) await panel.evaluate(() => {
    chrome.runtime.connectNative = undefined;
    chrome.runtime.sendNativeMessage = undefined;
  });
  // Closing the popup before a callback should enable another attempt immediately.
  await panel.evaluate(() => {
    const create = chrome.windows.create.bind(chrome.windows);
    chrome.windows.create = async () => {
      const popup = await create({ url: 'about:blank', type: 'popup' });
      setTimeout(() => chrome.windows.remove(popup.id), 100);
      return popup;
    };
  });
  await panel.click('.chatgpt-connect .primary');
  await panel.waitForSelector('.chatgpt-connect [role=status]:text("Sign-in window closed")');
  assert.equal(await panel.locator('iframe[src$="companion.html"]').count(), 0);
  // Skip the wait without changing the production timeout. No browser
  // navigation or sign-in request should happen during this attempt.
  await panel.evaluate(() => {
    const original = AbortSignal.timeout.bind(AbortSignal);
    chrome.windows.create = async () => ({ id: 10001 });
    AbortSignal.timeout = ms => {
      if (ms !== 600000) return original(ms);
      AbortSignal.timeout = original;
      return original(500);
    };
  });
  await panel.click('.chatgpt-connect .primary');
  await panel.waitForSelector('.chatgpt-connect [role=status]:text("Sign-in timed out")');
  assert.ok(await panel.isEnabled('.chatgpt-connect .primary'));
  await shot('passkey-after');
  assert.equal(auth, undefined);
  await login();
  await panel.waitForSelector('#provider-ready.ok');
  await shot('chatgpt-ready');
  assert.equal(await panel.locator('iframe[src$="companion.html"]').count(), 0);
  await panel.click('#provider-go-chat');
  assert.equal(await panel.innerText('#model-name'), 'Sample model · ChatGPT subscription');
  // Switch in the same conversation. The tools must keep their wire format.
  for (const [i, model] of [...planModels.slice(1), planModels[0]].entries()) {
    const action = i === planModels.length - 1 ? '.allow' : i === 1 ? '#send' : '.deny';
    await panel.click('#model');
    await panel.click('#model-menu [data-model="' + model + '"]');
    await panel.waitForFunction(label => document.querySelector('#model-name').textContent.startsWith(label),
      model === planModels[0] ? 'Sample model' : model);
    expectedModel = model;
    await panel.fill('#input', 'Read this page and click Buy');
    await panel.press('#input', 'Enter');
    const card = panel.locator('.approval:not(.allowed):not(.denied)');
    await card.waitFor();
    assert.equal(await site.getAttribute('#buy', 'data-clicks'), null);
    if (action === '#send') await panel.click('#send');
    else await card.locator(action).click();
    await panel.waitForSelector('body:not(.busy)');
    assert.equal(await site.getAttribute('#buy', 'data-clicks'), action === '.allow' ? '1' : null);
  }
  assert.equal(refresh, 1);
  assert.doesNotMatch(JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))), /offline-access|offline-rotate|fixture-code/);
  // A separately billed provider is available throughout quota and sign-out checks.
  await sw.evaluate(async () => {
    const { providers } = await chrome.storage.local.get('providers');
    await chrome.storage.local.set({ providers: [...providers, {
      id: 'api', name: 'OpenAI API', api: 'openai-completions', baseUrl: 'https://api.openai.com/v1', models: ['api-model'],
    }] });
  });
  mode = 'bad-effort';
  const prior = requests;
  await panel.fill('#input', 'Check request validation');
  await panel.press('#input', 'Enter');
  await panel.waitForSelector('text=/rejected the reasoning effort/');
  await panel.waitForSelector('body:not(.busy)');
  assert.equal(requests, prior + 1);
  assert.match(await panel.innerText('body'), /rejected the reasoning effort.*\(HTTP 400\)/);
  assert.doesNotMatch(await panel.innerText('body'), /OpenAI API error|private provider text|\{"message":/);
  const before = requests;
  mode = 'limit';
  await panel.fill('#input', 'Test quota');
  await panel.press('#input', 'Enter');
  await panel.waitForSelector('body:not(.busy)');
  assert.equal(requests, before + 1);
  assert.match(await panel.innerText('body'), /subscription limit/);
  await panel.click('#nav-settings');
  await panel.click('[aria-label="Choose model for OpenAI API"]');
  await panel.click('#providers-list [data-model="api-model"]');
  await panel.waitForSelector('#providers-list .row:has(.active-provider) .sub:text("api-model")');
  await panel.click('[aria-label="Choose model for ChatGPT subscription"]');
  await panel.click('#providers-list [data-model="gpt-6.3-astra"]');
  await panel.waitForSelector('#providers-list .row:has(.active-provider) .sub:text("Sample model")');
  assert.equal((await sw.evaluate(async () => (await chrome.storage.local.get('activeModel')).activeModel)).plan, true);
  assert.equal(requests, before + 1);
  await panel.click('[aria-label="Edit ChatGPT subscription"]');
  assert.equal(await panel.innerText('.chatgpt-connect .primary'), 'Reconnect with ChatGPT');
  await shot('chatgpt-edit');
  for (const [failure, expected] of [
    ['expired-code', /sign-in code .HTTP 400/],
    ['no-plan', /did not grant ChatGPT subscription access/],
    ['no-models', /load your models .HTTP 403/],
    ['mismatch', /different ChatGPT account/],
  ]) {
    mode = failure;
    await login();
    const message = await panel.innerText('.chatgpt-connect');
    assert.match(message, expected);
    assert.doesNotMatch(message, /private provider text|offline-access|offline-rotate|fixture-code/);
    assert.equal(auth.get('client_id'), client);
  }
  await panel.click('#provider-cancel');
  assert.ok(await panel.getByText('Sign out', { exact: true }).isVisible());
  // Restart the entire browser using the same temporary profile. No new login.
  await ctx.close();
  ctx = await launch();
  await intercept();
  sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const newPanel = async () => {
    site = await ctx.newPage();
    await site.goto(fake.origin + '/fixture.html?' + Math.random());
    tab = await sw.evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, site.url());
    const page = await ctx.newPage();
    page.setDefaultTimeout(8500);
    await page.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
    await page.waitForSelector('#model-name:text("Sample model")');
    return page;
  };
  panel = await newPanel();
  const second = await newPanel();
  mode = 'limit';
  for (const page of [panel, second]) {
    await page.fill('#input', 'Use my saved ChatGPT session');
    await page.press('#input', 'Enter');
    await page.waitForSelector('text=/subscription limit reached/');
  }
  assert.equal(requests, before + 3);
  const afterRestart = requests;
  await panel.click('#nav-settings');
  await panel.click('[aria-label="Edit ChatGPT subscription"]');
  mode = 'normal';
  await login();
  assert.equal(auth.get('client_id'), client);
  assert.equal(await panel.textContent('#model-name'), 'Sample model · ChatGPT subscription');
  const beforeSignOut = revoked;
  await panel.getByText('Sign out', { exact: true }).click();
  await panel.waitForSelector('#providers-list .sub:text("Reconnect")');
  await second.waitForSelector('#model-name:text("Reconnect")');
  await second.fill('#input', 'This must stay offline');
  await second.press('#input', 'Enter');
  await second.waitForSelector('text=Reconnect your ChatGPT subscription in Settings.');
  assert.ok(revoked > beforeSignOut);
  assert.ok(await panel.isHidden('#provider-ready'));
  const saved = await sw.evaluate(() => chrome.storage.local.get(null));
  assert.doesNotMatch(JSON.stringify(saved), /offline-access|offline-rotate|private provider text|fixture-code/);
  assert.deepEqual(saved.providers[0].models, planModels);
  await panel.click('[aria-label="Remove ChatGPT subscription"]');
  await panel.waitForFunction(() => document.querySelector('#model-name').textContent === 'Add a model');
  assert.equal(requests, afterRestart);
  assert.deepEqual((await sw.evaluate(() => chrome.storage.local.get('providers'))).providers.map(p => p.id), ['api']);
  console.log('PASS native login, timeout and retry, access errors, Keychain, identity, plan models, simulated browser tools, decline, Stop, approval, refresh, quota, browser restart, second tab, reconnect, sign out and no billing fallback');
} finally {
  // Clean up only the test's randomly named Keychain entry on assertion failure.
  await ctx.serviceWorkers()[0]?.evaluate(async host => {
    const { providers } = await chrome.storage.local.get('providers');
    for (const p of providers ?? []) {
      if (p.slot) await chrome.runtime.sendNativeMessage(host, { op: 'delete', slot: p.slot });
    }
  }, storeBuild ? storeHost.name : 'com.claramap.harness203').catch(() => {});
  await ctx.close();
  await fake.close();
  rmSync(home, { recursive: true, force: true });
}
