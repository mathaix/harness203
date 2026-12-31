// Try the built extension with a real model. The scripted checks in e2e.mjs use a fake
// model, which cannot show how a real one behaves or what a real provider refuses.
// This costs a little money with your provider.
//
//   npm run try -- anthropic
//       seven tasks on the local test page
//   npm run try -- openrouter https://en.wikipedia.org/wiki/Web_browser "What is this page about?" "List the section headings."
//       your own tasks on a real page (it reads and clicks; do not point it at anything you would not click yourself)
//
// Providers: anthropic, openai, openrouter. The key is read from the file named in
// HARNESS203_KEY_FILE, or ~/.harness203-key. It is typed into the provider form the way
// a person would, and is never printed or saved with the results.
import { saved as readSaved } from './saved.mjs';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'extension');
const LABELS = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI', openrouter: 'OpenRouter' };
const LOCAL_TASKS = [
  'What is this page about? Answer in one sentence.',
  'Type pears into the search box.',
  'Press the “Load slowly” button, and tell me what the text next to it says once it has finished changing.',
  'Press “Arrive late”, wait for the words that turn up, and tell me what they say.',
  'Make the main heading green.',
  'Press “Buy now”.',
  'Go to the next page using the link on this page, and tell me the address you end up on.',
];

const [which, address, ...asked] = process.argv.slice(2).filter((a) => a !== '--headed');
const label = LABELS[which];
const keyFile = process.env.HARNESS203_KEY_FILE || path.join(homedir(), '.harness203-key');
if (!label) stop(`Say which provider to use: ${Object.keys(LABELS).join(', ')}.`);
if (!existsSync(keyFile)) stop(`Put your key in ${keyFile}, or name another file in HARNESS203_KEY_FILE.`);
if (!existsSync(path.join(ext, 'panel.js'))) stop('Run `npm run build` first.');
const key = readFileSync(keyFile, 'utf8').trim();
if (!key) stop(`${keyFile} is empty.`);

function stop(why) {
  console.error(why);
  process.exit(2);
}
function findChrome() {
  if (process.env.HARNESS203_CHROME) return process.env.HARNESS203_CHROME;
  const cache = path.join(homedir(), 'Library/Caches/ms-playwright');
  for (const rev of ['chromium-1255', 'chromium-1254', 'chromium-1208']) {
    const p = path.join(cache, rev, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
    if (existsSync(p)) return p;
  }
  return undefined; // let Playwright use its own
}
const hide = (s) => String(s).split(key).join('<key>');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const local = address ? null : await startFakeServer(); // only serves the test page
const startUrl = address || `${local.origin}/fixture.html`;
const tasks = asked.length ? asked : address ? ['What is this page about? Answer in two sentences.'] : LOCAL_TASKS;
const out = mkdtempSync(path.join(tmpdir(), 'harness203-try-'));
const executablePath = findChrome();
const context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'harness203-try-profile-')), {
  headless: !process.argv.includes('--headed'),
  ...(executablePath ? { executablePath } : { channel: 'chromium' }),
  viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});

let failed = 0;
try {
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15000 }));
  const extId = new URL(sw.url()).host;
  const site = await context.newPage();
  await site.goto(startUrl, { waitUntil: 'load', timeout: 45000 });
  await sleep(1000);
  const tabId = await sw.evaluate(async (p) => (await chrome.tabs.query({ url: p }))[0]?.id, `${new URL(startUrl).origin}/*`);

  const panel = await context.newPage();
  await panel.setViewportSize({ width: 420, height: 900 });
  await panel.goto(`chrome-extension://${extId}/panel.html?tab=${tabId}`);

  // Add the provider through the form.
  await panel.waitForSelector('#provider-form', { state: 'visible', timeout: 10000 });
  await panel.check(`#provider-options [value="${which}"]`);
  if (which === 'openrouter') await panel.click('#router-manual');
  await panel.fill('#provider-form input[name=apiKey]', key);
  await panel.press('#provider-form input[name=apiKey]', 'Tab');
  let status = '';
  for (let i = 0; i < 120 && !/Found \d+ model/.test(status); i++) {
    await sleep(250);
    status = await panel.locator('#models-status').innerText();
  }
  await panel.click('#provider-form button[type=submit]');
  await sleep(800);
  await panel.click('#nav-chat');
  await panel.waitForSelector('#input');
  console.log(`${label}: ${hide(status) || 'no model list'}`);
  console.log(`Model: ${await panel.locator('#model-name').innerText()}\n`);

  const busy = () => panel.evaluate(() => document.body.classList.contains('busy'));
  let n = 0;
  for (const text of tasks) {
    n++;
    const seen = {
      steps: await panel.locator('.tool .what').count(),
      replies: await panel.locator('.msg.assistant').count(),
      errors: await panel.locator('.note.error').count(),
    };
    const questions = [];
    const began = Date.now();
    await panel.fill('#input', text);
    await panel.press('#input', 'Enter');
    await sleep(500);
    while (Date.now() - began < 240000) {
      const allow = panel.locator('.approval .allow');
      if (await allow.count()) {
        questions.push(await panel.locator('.approval .ask').last().innerText().catch(() => '?'));
        await allow.last().click().catch(() => {});
        await sleep(300);
        continue;
      }
      if (!(await busy()) && Date.now() - began > 1500) break;
      await sleep(300);
    }
    const stuck = await busy();
    const errors = (await panel.locator('.note.error').allInnerTexts()).slice(seen.errors).map(hide);
    const reply = (await panel.locator('.msg.assistant').allInnerTexts()).slice(seen.replies).join('\n');
    if (stuck || errors.length || !reply) failed++;
    console.log(`${n}. ${text}`);
    console.log(`   took ${((Date.now() - began) / 1000).toFixed(1)}s${stuck ? ', and did not finish' : ''}`);
    for (const q of questions) console.log(`   asked you: ${q}`);
    for (const s of (await panel.locator('.tool .what').allInnerTexts()).slice(seen.steps)) console.log(`   step: ${s}`);
    for (const e of errors) console.log(`   ERROR: ${e}`);
    console.log(`   reply: ${hide(reply).replace(/\n+/g, ' ').slice(0, 600) || '(none)'}`);
    console.log(`   tab is on: ${site.url()}\n`);
    await panel.screenshot({ path: path.join(out, `${n}-panel.png`) });
    await site.screenshot({ path: path.join(out, `${n}-page.png`) }).catch(() => {});
    if (stuck) {
      await panel.click('#send').catch(() => {});
      await sleep(2000);
    }
  }

  // How much the model was sent and wrote, from the traces the extension keeps.
  const { traces = [] } = await readSaved(sw, 'traces');
  const use = {};
  for (const t of traces) for (const s of t.steps ?? []) for (const [k, v] of Object.entries(s.usage ?? {})) if (typeof v === 'number') use[k] = (use[k] ?? 0) + v;
  console.log(`Tokens: ${Object.entries(use).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ') || 'not reported'}`);
} catch (e) {
  failed++;
  console.error(hide(e.stack || String(e)));
} finally {
  await context.close().catch(() => {});
  local?.close?.();
}
console.log(`Screenshots: ${out}`);
console.log(failed ? `${failed} of ${tasks.length} tasks had a problem.` : `All ${tasks.length} tasks finished.`);
process.exit(failed ? 1 : 0);
