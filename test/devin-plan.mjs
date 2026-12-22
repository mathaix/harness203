// The Devin subscription on macOS, offline: the real helper and the real
// sandbox with a scripted agent. Run: npm run build -- --devin && node test/devin-plan.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = resolve('extension');
const home = realpathSync(mkdtempSync(resolve(tmpdir(), 'h203-devin-')));
const profile = resolve(home, 'Library/Application Support/Google/Chrome');
const script = (file, ...args) => execFileSync(process.execPath, ['scripts/bridge/' + file, ...args], { env: { ...process.env, HOME: home }, stdio: 'pipe' });
const hosts = resolve(profile, 'NativeMessagingHosts');
const registration = resolve(hosts, 'com.claramap.harness203.devin.json');
const chatgpt = resolve(hosts, 'com.claramap.harness203.json');

// The ChatGPT companion must come through every helper change untouched.
mkdirSync(hosts, { recursive: true });
writeFileSync(chatgpt, 'chatgpt-registration');

const cli = resolve(home, 'cli');
mkdirSync(cli);
const node = realpathSync(process.execPath);
const fakeCli = resolve(cli, 'devin.mjs');
const setCli = version => {
  writeFileSync(fakeCli, '#!' + node + '\n' + readFileSync('test/fake-devin.mjs', 'utf8').replace("'3000.17.27'", JSON.stringify(version)));
  chmodSync(fakeCli, 0o755);
};
let helperDir;
// Point the installed copy at the scripted agent. Its interpreter is the only addition to the sandbox.
const install = () => {
  script('install-devin.mjs');
  helperDir = resolve(JSON.parse(readFileSync(registration, 'utf8')).path, '..');
  const file = resolve(helperDir, 'devin.mjs');
  const source = readFileSync(file, 'utf8');
  const patched = source
    .replace(/const paths = \[.*\];/, `const paths = [${JSON.stringify(fakeCli)}];`)
    .replace('(allow process-exec* (literal (param "DEVIN")))', `(allow process-exec* (literal (param "DEVIN")) (literal ${JSON.stringify(node)}))`);
  assert.notEqual(patched, source);
  writeFileSync(file, patched);
};

const ctx = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', viewport: { width: 360, height: 760 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
const fake = await startFakeServer();
try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
  const tab = await sw.evaluate(async url => (await chrome.tabs.query({ url }))[0]?.id, site.url());
  const panel = await ctx.newPage();
  panel.setDefaultTimeout(15000);
  const shot = async name => {
    for (const width of [320, 360]) {
      await panel.setViewportSize({ width, height: 760 });
      assert.ok(await panel.evaluate(() => (document.querySelector('section:not([hidden])') ?? document.body).scrollWidth <= innerWidth), name + ' fits ' + width);
      if (process.env.HARNESS203_SHOTS) await panel.screenshot({ path: resolve(process.env.HARNESS203_SHOTS, `${name}-${width}.png`) });
    }
  };
  const setupSays = async text => {
    await panel.click('.chatgpt-connect .primary');
    await panel.waitForSelector(`.chatgpt-connect [role=status]:has-text("${text}")`);
    await panel.waitForSelector('.chatgpt-connect .primary:enabled');
  };
  const ask = async text => {
    await panel.fill('#input', text);
    await panel.press('#input', 'Enter');
  };
  const idle = () => panel.waitForSelector('body:not(.busy)');
  const clicks = () => site.getAttribute('#buy', 'data-clicks');
  const runs = () => { try { return readdirSync(resolve(helperDir, 'runs')); } catch { return []; } };
  const cleared = async () => {
    for (let i = 0; i < 40 && runs().length; i++) await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(runs(), [], 'No run folder is left behind');
  };

  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/panel.html?tab=' + tab);
  await panel.click('#terms-accept');
  await panel.check('#provider-options input[value=devin]');
  await shot('devin-setup');

  await setupSays('Install Devin helper.command');
  await shot('devin-no-helper');
  install();
  await setupSays('Devin CLI isn’t installed');
  setCli('2999.1.0');
  await setupSays('too old');
  setCli('3000.17.27');
  // An expired sign-in left by an earlier install must lead to a new one.
  const credential = resolve(helperDir, 'account/devin/credentials.toml');
  mkdirSync(resolve(credential, '..'), { recursive: true });
  writeFileSync(credential, 'expired');
  await panel.click('.chatgpt-connect .primary');
  await panel.waitForSelector('#provider-ready:not([hidden])');
  await shot('devin-ready');
  await cleared();
  await panel.click('#provider-go-chat');
  assert.equal(await panel.innerText('#model-name'), 'Fake Two · Devin subscription');

  // A separately billed provider is available from here on. It must never be used.
  await sw.evaluate(async origin => {
    const { providers } = await chrome.storage.local.get('providers');
    await chrome.storage.local.set({ providers: [...providers, { id: 'api', name: 'Paid API', api: 'openai-completions', baseUrl: origin + '/v1', apiKey: 'k', models: ['paid'] }] });
  }, fake.origin);

  for (const action of ['.deny', '#send', '.allow']) {
    await ask('Read this page and click Buy');
    const card = panel.locator('.approval:not(.allowed):not(.denied)');
    await card.waitFor();
    assert.equal(await clicks(), null);
    if (action === '#send') await panel.click('#send');
    else await card.locator(action).click();
    await idle();
    assert.equal(await clicks(), action === '.allow' ? '1' : null);
    if (action === '.deny') await panel.waitForSelector('text=Click refused.');
    if (action === '.allow') await panel.waitForSelector('text=Model fake-two. Read the page. Click done.');
    await cleared();
  }
  await shot('devin-chat');
  assert.doesNotMatch(await panel.innerText('body'), /private reasoning/);

  await ask('fixture sandbox');
  await panel.waitForSelector('text=exec blocked, home blocked, account blocked, write blocked.');
  await idle();
  assert.ok(!existsSync(resolve(helperDir, 'escaped')));

  await ask('fixture long result');
  await panel.waitForSelector('text=Read the long result.');
  await idle();
  await cleared();

  await ask('fixture renew');
  await panel.waitForSelector('text=Renewed.');
  await idle();
  await cleared();
  assert.equal(readFileSync(credential, 'utf8'), 'offline-devin-credential-renewed', 'A renewed sign-in is kept');

  await ask('fixture hang');
  await panel.waitForSelector('text=Working…');
  await panel.click('#send');
  await idle();
  await cleared();

  for (const [words, says] of [
    ['fixture quota', 'Devin usage limit reached'], ['fixture expired', 'Your Devin sign-in is missing or has expired'],
    ['fixture crash', 'The Devin helper stopped'], ['fixture foreign tool', 'tried to use a tool outside Harness203'],
    ['fixture credential', 'tried to use a tool outside Harness203'],
  ]) {
    await ask(words);
    // The last reply, because two of these end with the same words.
    await panel.waitForFunction(([words, says]) => document.body.innerText.split(words).at(-1).includes(says), [words, says]);
    await idle();
    await cleared();
  }
  await shot('devin-errors');
  assert.doesNotMatch(await panel.innerText('body'), /private provider text/);

  // Upgrading the helper keeps the sign-in.
  install();
  await panel.click('#nav-settings');
  await panel.click('[aria-label="Edit Devin subscription"]');
  await shot('devin-edit');
  await panel.click('.chatgpt-connect .primary');
  await panel.waitForSelector('#provider-ready:not([hidden])');
  const saved = () => sw.evaluate(() => chrome.storage.local.get(null));
  assert.doesNotMatch(JSON.stringify(await saved()), /offline-devin-credential/);
  assert.equal((await saved()).providers.filter(p => p.auth === 'devin').length, 1);

  await panel.click('[aria-label="Sign out of Devin subscription"]');
  await panel.waitForSelector('#providers-list .sub:text("Reconnect")');
  for (let i = 0; i < 40 && existsSync(resolve(helperDir, 'account')); i++) await new Promise(r => setTimeout(r, 100));
  assert.ok(!existsSync(resolve(helperDir, 'account')));
  await panel.click('#nav-chat');
  await ask('This must not reach any provider');
  await panel.waitForSelector('text=Reconnect your Devin subscription in Settings.');
  assert.equal(fake.stats.chat, 0, 'No paid provider was called');

  script('install-devin.mjs', '--remove');
  assert.ok(!existsSync(registration) && !existsSync(helperDir));
  assert.equal(readFileSync(chatgpt, 'utf8'), 'chatgpt-registration');
  console.log('PASS missing helper, missing and old CLI, sign-in, page read, decline, Stop, approved click, sandbox, quota, expired sign-in, crash, foreign tool, helper upgrade, reconnect, sign out, removal, ChatGPT companion untouched, no billing fallback, 320 and 360 px');
} finally {
  await ctx.close();
  await fake.close();
  rmSync(home, { recursive: true, force: true });
}
