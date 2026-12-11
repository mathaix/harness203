// The benchmark: real tasks on real websites, done by a real model through the built
// extension, each checked by rule. One file per task in bench/tasks. This costs money
// with your provider, and visits the sites named in the tasks.
//
//   npm run bench -- claude-sonnet-5-5                    every task, once
//   npm run bench -- claude-haiku-5-5 --runs 3            three times each
//   npm run bench -- claude-opus-5-5 --only youtube-seek,books-price --ask --headed
//   npm run bench:report                                  compare the latest run of each model
//
// A task file: { id, site, url, attach?: [{ url, settle_ms? }], instruction, settle_ms?, timeout_s?, expected_tools?, checks }.
// expected_tools names the tools a good run uses; ones left unused are reported as missing calls, not failed. Checks, all of
// which must hold: answer_all (regular expressions, all found in the answer), answer_min_chars,
// answer_has_from_page (JavaScript run in the page giving strings the answer must contain),
// table_min_rows, video_at { seconds, within }, downloads_min, source_url_unchanged,
// attached_nav_any, attached_final_any, attached_nav_max, answer_or_table_all, table_prices_from_pages.
// ponytail: answers are checked by pattern, not judged for quality; add a judge model if that matters.
//
// The key is read from HARNESS203_KEY_FILE or ~/.harness203-key and is never printed or saved.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.join(here, '..', 'extension');
const PROVIDERS = {
  anthropic: { api: 'anthropic-messages', baseUrl: 'https://api.anthropic.com' },
  openai: { api: 'openai-completions', baseUrl: 'https://api.openai.com/v1' },
  openrouter: { api: 'openai-completions', baseUrl: 'https://openrouter.ai/api/v1' },
};
const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const modelId = args[0];
const provider = PROVIDERS[flag('provider', 'anthropic')];
const runs = Number(flag('runs', 1));
const only = flag('only', '').split(',').filter(Boolean);
const keyFile = process.env.HARNESS203_KEY_FILE || path.join(homedir(), '.harness203-key');
const stop = (why) => (console.error(why), process.exit(2));

// What went wrong, one string per failed check; empty when the task passed.
export function failures(checks, seen) {
  const bad = [];
  const answer = seen.answer || '';
  for (const re of checks.answer_all ?? []) if (!new RegExp(re, 'i').test(answer)) bad.push(`answer lacks /${re}/`);
  if (answer.length < (checks.answer_min_chars ?? 0)) bad.push(`answer shorter than ${checks.answer_min_chars} characters`);
  for (const s of seen.fromPage ?? []) if (!answer.toLowerCase().includes(s.toLowerCase())) bad.push(`answer lacks “${s}” from the page`);
  if (checks.answer_has_from_page && !seen.fromPage?.length) bad.push('nothing to compare with was found on the page');
  if (seen.tableRows < (checks.table_min_rows ?? 0)) bad.push(`table has ${seen.tableRows} rows, needs ${checks.table_min_rows}`);
  if (checks.source_url_unchanged && seen.sourceUrlBefore !== seen.sourceUrlAfter) bad.push(`source tab moved from ${seen.sourceUrlBefore} to ${seen.sourceUrlAfter}`);
  for (const re of checks.attached_nav_any ?? []) if (!seen.attachedNavs.some((url) => new RegExp(re, 'i').test(url))) bad.push(`no attached navigation matches /${re}/`);
  for (const re of checks.attached_final_any ?? []) if (!seen.attachedFinals.some((url) => new RegExp(re, 'i').test(url))) bad.push(`no attached final URL matches /${re}/`);
  if (seen.attachedNavs.length > (checks.attached_nav_max ?? Infinity)) bad.push(`${seen.attachedNavs.length} attached navigations, at most ${checks.attached_nav_max}`);
  const answerOrTable = `${answer}\n${seen.tableText || ''}`;
  for (const re of checks.answer_or_table_all ?? []) if (!new RegExp(re, 'i').test(answerOrTable)) bad.push(`answer or table lacks /${re}/`);
  if (seen.downloads < (checks.downloads_min ?? 0)) bad.push(`${seen.downloads} files saved, needs ${checks.downloads_min}`);
  if (checks.video_at && !(Math.abs(seen.videoAt - checks.video_at.seconds) <= checks.video_at.within)) bad.push(`video at ${seen.videoAt}s, wanted ${checks.video_at.seconds}s`);
  if (checks.table_prices_from_pages) bad.push(...compareTablePrices(seen).failed);
  return bad;
}

// Price values are cents rounded to two decimals, so "$249" and "$249.00" compare alike.
export function pricesFromText(text) {
  const prices = new Set();
  for (const match of String(text ?? '').matchAll(/\$\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d.])/g)) {
    const cents = Number(match[1].replace(/,/g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    if (Number.isSafeInteger(cents)) prices.add(cents / 100);
  }
  return [...prices];
}

const compact = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function storeForRow(cells, stores) {
  const text = compact((cells ?? []).join(' '));
  return Object.entries(stores ?? {}).find(([name, host]) => text.includes(compact(name)) || text.includes(compact(host.replace(/^www\./i, '').split('.')[0])))?.[0] ?? null;
}

const blockedRow = (cells) => /\b(blocked|unavailable|not available|could not access|couldn't access)\b/i.test((cells ?? []).join(' '));
const showPrice = (price) => `$${price.toFixed(2)}`;
// ponytail: this verifies only that a displayed table price appeared somewhere in that store page's visible text during this run.
// It cannot prove that it belongs to the named product, seller, or variant; a person still judges those.
export function compareTablePrices({ tableCells = [], stores = {}, pricesByStore = {}, blockedStores = {} }) {
  const failed = [];
  const rowsByStore = new Map();
  let verifiedRows = 0;
  let checkedRows = 0;
  for (const cells of tableCells) {
    const store = storeForRow(cells, stores);
    if (!store) continue;
    checkedRows++;
    rowsByStore.set(store, (rowsByStore.get(store) ?? 0) + 1);
    const seen = new Set(pricesByStore[store] ?? []);
    if (blockedStores[store] && blockedRow(cells)) {
      verifiedRows++;
      continue;
    }
    const prices = pricesFromText(cells.join(' '));
    if (!prices.length) {
      failed.push(`${store} row has no price (saw ${seen.size} prices on ${stores[store]})`);
      continue;
    }
    const missing = prices.filter((price) => !seen.has(price));
    if (missing.length) {
      for (const price of missing) failed.push(`${store} table price ${showPrice(price)} was not seen on ${stores[store]} (saw ${seen.size} prices)`);
      continue;
    }
    verifiedRows++;
  }
  for (const [store, host] of Object.entries(stores)) if (!rowsByStore.has(store)) failed.push(`${store} (${host}) has no table row`);
  return { failed, verifiedRows, checkedRows };
}

const BLOCKED_BY_SITE = [
  /\/errors\/validateCaptcha/i,
  /Robot or human/i,
  /\/blocked/i,
  /Access Denied/i,
  /Enter the characters you see/i,
  /Verify you are human/i,
  /Just a moment/i,
];
// Costco answers a bot's search with an empty "not able to find a match" page and no block notice, so the body text is checked too.
const EMPTY_SEARCH = /We're sorry\. We were not able to find a match/i;
const blockedBySite = (url, title = '', body = '') => BLOCKED_BY_SITE.some((re) => re.test(url) || re.test(title)) || EMPTY_SEARCH.test(body);
// A page that is busy or showing a dialog can leave evaluate waiting for ever, so every read of a page is cut off after 5 seconds.
const within = (promise, fallback, ms = 5000) => Promise.race([promise.catch(() => fallback), new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);
const pageState = async (page) => ({ url: page.url(), title: await within(page.title(), ''), body: (await within(page.evaluate(() => document.body?.innerText.slice(0, 400) || ''), '')).replace(/\s+/g, ' ').slice(0, 120) });
// Chrome's active tab changes while pages and the panel open. Match the actual address instead.
const chromeTabForUrl = async (url) => {
  for (let i = 0; i < 30; i++) {
    const tab = await sw.evaluate(async (wanted) => (await chrome.tabs.query({})).find((t) => t.url === wanted || t.url?.replace(/\/$/, '') === wanted.replace(/\/$/, '')), url);
    if (tab?.id != null) return tab.id;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Chrome did not list a tab for ${url}`);
};

if (args.includes('--self-check')) {
  const assert = (ok, message) => { if (!ok) throw new Error(`self-check: ${message}`); };
  assert(JSON.stringify(pricesFromText('$249, $1,299 and $19.9')) === JSON.stringify([249, 1299, 19.9]), 'extracts and normalizes currency prices');
  assert(storeForRow(['Best Buy', '$249'], { bestbuy: 'bestbuy.com' }) === 'bestbuy', 'matches a store from row cells');
  const compared = compareTablePrices({
    tableCells: [['Amazon', '$249'], ['Walmart', 'blocked or unavailable']],
    stores: { amazon: 'amazon.com', walmart: 'walmart.com' },
    pricesByStore: { amazon: [249], walmart: [] },
    blockedStores: { walmart: true },
  });
  assert(!compared.failed.length && compared.verifiedRows === 2, 'accepts seen prices and runner-recorded blocked rows');
  assert(compareTablePrices({ tableCells: [['Amazon', '$250']], stores: { amazon: 'amazon.com' }, pricesByStore: { amazon: [249] } }).failed[0].includes('$250.00'), 'rejects a price not seen on its store page');
  console.log('bench/run.mjs self-check passed');
  process.exit(0);
}

if (!modelId || modelId.startsWith('--') || !provider) stop('Usage: npm run bench -- <model id> [--provider anthropic|openai|openrouter] [--runs n] [--only id,id] [--ask] [--headed]');
if (!existsSync(keyFile)) stop(`Put your key in ${keyFile}, or name another file in HARNESS203_KEY_FILE.`);
if (!existsSync(path.join(ext, 'panel.js'))) stop('Run `npm run build` first.');
const apiKey = readFileSync(keyFile, 'utf8').trim();
const hide = (s) => String(s).split(apiKey).join('<key>');
const tasks = readdirSync(path.join(here, 'tasks'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(path.join(here, 'tasks', f), 'utf8')))
  .filter((t) => !only.length || only.includes(t.id));
if (!tasks.length) stop('No task matches.');

const context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'harness203-bench-')), {
  headless: !args.includes('--headed'),
  channel: 'chromium',
  viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15000 }));
const extId = new URL(sw.url()).host;
// Everyday clicks go ahead unasked, as they would for a user who trusts the site; the rest is allowed below.
await sw.evaluate(({ p, autoApprove }) => chrome.storage.local.set({ profiles: [p], activeProfileId: p.id, settings: { traces: true, history: false, autoApprove } }), { p: { id: 'bench', name: 'Bench', ...provider, apiKey, modelId }, autoApprove: !args.includes('--ask') });

const rows = [];
const began = Date.now();
// Saved after every task, so a run that is stopped keeps what it finished.
mkdirSync(path.join(here, 'results'), { recursive: true });
const startedAt = new Date().toISOString();
const file = path.join(here, 'results', `${startedAt.replace(/[:.]/g, '-')}_${modelId.replace(/[^\w.-]+/g, '_')}.json`);
const save = () => writeFileSync(file, JSON.stringify({ model: modelId, at: startedAt, wallSeconds: Math.round((Date.now() - began) / 1000), rows }, null, 2));
for (let run = 1; run <= runs; run++) {
  for (const task of tasks) {
    const row = { task: task.id, site: task.site, url: task.url, instruction: task.instruction, run, pass: false, status: 'fail', failed: [], approvals: [] };
    const site = await context.newPage();
    const attached = [];
    const pricesByStore = Object.fromEntries(Object.keys(task.stores ?? {}).map((store) => [store, new Set()]));
    const blockedStores = {};
    const storeForUrl = (url) => {
      let host = '';
      try { host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase(); } catch {}
      return Object.entries(task.stores ?? {}).find(([, domain]) => host === domain.replace(/^www\./i, '').toLowerCase())?.[0] ?? null;
    };
    // Read only bounded visible text in one page evaluation; this is separate from the small block-page diagnostic below.
    const recordPrices = async (page) => {
      const store = storeForUrl(page.url());
      if (!store) return;
      const matches = await within(page.evaluate(() => {
        const text = (document.body?.innerText || '').slice(0, 100000);
        return [...text.matchAll(/\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?![\d.])/g)].slice(0, 200).map((m) => m[0]);
      }), []);
      for (const price of pricesFromText(matches.join('\n'))) pricesByStore[store].add(price);
    };
    const recordBlocked = (state) => {
      const store = storeForUrl(state.url);
      if (store && blockedBySite(state.url, state.title, state.body)) blockedStores[store] = true;
    };
    const afterNavigation = async (page) => {
      await within(page.waitForLoadState('domcontentloaded', { timeout: 4500 }), null);
      await within(page.waitForTimeout(350), null);
      await recordPrices(page);
      const state = await pageState(page);
      recordBlocked(state);
      return state;
    };
    let sourceBlocked = null;
    site.on('framenavigated', async (frame) => {
      if (frame !== site.mainFrame()) return;
      const url = frame.url();
      const title = await within(site.title(), '');
      if (blockedBySite(url, title)) sourceBlocked = { url, title };
      await afterNavigation(site);
    });
    const since = new Date().toISOString();
    try {
      console.error('  open source');
      await site.goto(task.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await site.waitForTimeout(task.settle_ms ?? 1500);
      for (const spec of task.attach ?? []) {
        const page = await context.newPage();
        const navigations = [];
        const attachment = { page, navigations, blocked: null };
        page.on('framenavigated', async (frame) => {
          if (frame !== page.mainFrame()) return;
          const url = frame.url();
          navigations.push(url);
          const title = await within(page.title(), '');
          if (blockedBySite(url, title)) attachment.blocked = { url, title };
          await afterNavigation(page);
        });
        attached.push(attachment); // before goto, so a failed load is still closed
        await page.goto(spec.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(spec.settle_ms ?? 0);
        const state = await pageState(page);
        if (blockedBySite(state.url, state.title, state.body)) attachment.blocked = state;
        recordBlocked(state);
        await recordPrices(page);
      }
      row.sourceUrlBefore = site.url();
      const sourceState = await pageState(site);
      recordBlocked(sourceState);
      await recordPrices(site);
      const preblocked = [
        blockedBySite(sourceState.url, sourceState.title, sourceState.body) && { page: 'source', ...sourceState },
        ...attached.map((a, index) => a.blocked && { page: `attached ${index + 1}`, ...a.blocked }),
      ].find(Boolean);
      if (preblocked && !task.stores) {
        row.status = 'blocked-by-site';
        row.blockedPage = preblocked;
        row.sourceUrlAfter = site.url();
        row.attached = await Promise.all(attached.map(async (a) => ({ navigations: a.navigations, ...(await pageState(a.page)) })));
      } else {
        console.error('  open panel, attach');
        const tabId = await chromeTabForUrl(site.url());
        await sw.evaluate(() => chrome.storage.local.remove('traces'));
        const panel = await context.newPage();
        // What the panel itself complains about, and which requests it made (addresses only, never headers or bodies).
        row.panelLog = [];
        panel.on('console', (m) => ['error', 'warning'].includes(m.type()) && row.panelLog.push(`console ${m.type()}: ${hide(m.text()).slice(0, 200)}`));
        panel.on('pageerror', (e) => row.panelLog.push(`pageerror: ${hide(e.message).slice(0, 200)}`));
        panel.on('request', (r) => row.panelLog.push(`> ${r.method()} ${new URL(r.url()).host}${new URL(r.url()).pathname}`.slice(0, 120)));
        panel.on('response', (r) => /anthropic|openai|openrouter/.test(r.url()) && row.panelLog.push(`${r.status()} ${new URL(r.url()).pathname}`));
        panel.on('requestfailed', (r) => row.panelLog.push(`request failed ${new URL(r.url()).host}: ${r.failure()?.errorText}`));
        await panel.goto(`chrome-extension://${extId}/panel.html?tab=${tabId}`);
        await panel.waitForSelector('#input');
        for (const tab of attached) {
          const attachedId = await chromeTabForUrl(tab.page.url());
          // The menu stays open after a pick; clicking #tabinfo again would close it.
          if (!(await panel.locator('#tabs-menu').evaluate((m) => m.matches(':popover-open')))) await panel.click('#tabinfo');
          await panel.locator(`#tabs-menu button.tab-opt[data-tab-id="${attachedId}"]`).click();
        }
        await panel.keyboard.press('Escape');
        const expectedAttachedIds = await Promise.all(attached.map((tab) => chromeTabForUrl(tab.page.url())));
        const chipsReady = await panel.waitForFunction((ids) => {
          const chips = [...document.querySelectorAll('#chips .chip.tab-chip')];
          return chips.length === ids.length && ids.every((id) => chips.some((chip) => chip.dataset.tabId === String(id)));
        }, expectedAttachedIds, { timeout: 5000 }).then(() => true, () => false);
        if (!chipsReady) {
          row.status = 'harness-error';
          throw new Error(`attached-tab chips did not show exactly ${expectedAttachedIds.length} selected page${expectedAttachedIds.length === 1 ? '' : 's'} before asking`);
        }
        // A pre-prompt sample covers initial pages even when their navigation event fired before its listener settled.
        await Promise.all([recordPrices(site), ...attached.map((a) => recordPrices(a.page))]);
        await site.bringToFront();
        console.error('  ask');
        const started = Date.now();
        // Only what happens after the question counts: not the first load, nor the picker.
        for (const a of attached) a.navigations.length = 0;
        await panel.fill('#input', task.instruction);
        await panel.press('#input', 'Enter');
        await panel.waitForFunction(() => document.body.classList.contains('busy'), null, { timeout: 15000 }).catch(() => {});
        row.asked = 0;
        let done = false;
        for (const until = started + (task.timeout_s ?? 240) * 1000; Date.now() < until; await panel.waitForTimeout(300)) {
          if (Math.floor((Date.now() - started) / 20000) !== (globalThis.__t ?? -1)) { globalThis.__t = Math.floor((Date.now() - started) / 20000); console.error('  t+' + Math.round((Date.now() - started) / 1000), 'asked', row.asked); }
          const approval = panel.locator('.approval').first();
          if (await approval.count()) {
            row.asked++;
            const text = await approval.innerText().catch(() => '');
            row.approvals.push(text.replace(/\s+/g, ' '));
            if (text.includes('This looks like it spends money') || (await approval.getAttribute('data-risk').catch(() => null)) === 'pay') {
              await approval.locator('.deny').click().catch(() => {});
              row.failed.push(`declined purchase approval: ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
            } else {
              await approval.locator('.allow').click().catch(() => {});
            }
          } else if (!(await panel.evaluate(() => document.body.classList.contains('busy')))) {
            done = true;
            break;
          }
        }
        console.error('  loop ended', done, row.asked);
        row.screenshot = file.replace(/\.json$/, `_${task.id}_${run}.png`);
        await panel.screenshot({ path: row.screenshot, fullPage: true }).catch(() => { row.screenshot = null; });
        row.seconds = Math.round((Date.now() - started) / 100) / 10;
        if (!done) row.failed.push('ran out of time');
        await panel.waitForTimeout(800);
        const steps = (await sw.evaluate(() => chrome.storage.local.get('traces'))).traces?.at(-1)?.steps ?? [];
        console.error('  steps', steps.length);
        const says = steps.filter((s) => s.usage);
        const sum = (k) => says.reduce((n, s) => n + (Number(s.usage[k]) || 0), 0);
        Object.assign(row, { modelCalls: says.length, input: sum('input') + sum('cacheRead') + sum('cacheWrite'), cached: sum('cacheRead'), output: sum('output') });
        row.tools = steps.filter((s) => s.tool).map((s) => s.tool + (s.ok === false ? '!' : '')).join(' ');
        row.failedCalls = steps.filter((s) => s.tool && s.ok === false).length;
        row.missing = (task.expected_tools ?? []).filter((t) => !steps.some((s) => s.tool === t));
        // The trace, cut to size: what the model said, each call, what came back.
        const cut = (v, n) => hide(typeof v === 'string' ? v : JSON.stringify(v ?? '')).slice(0, n);
        row.steps = steps.map((s) => (s.tool ? { tool: s.tool, args: cut(s.args, 400), ok: s.ok !== false, ms: s.ms, output: cut(s.output ?? s.error, 1500) } : s.approval ? { approval: s.approval, allowed: s.allowed } : { say: cut(s.say, 1500), stop: s.stop, error: s.error ? cut(s.error, 400) : undefined, usage: s.usage && { input: s.usage.input, cached: s.usage.cacheRead, written: s.usage.cacheWrite, output: s.usage.output } }));
        row.answer = (await panel.locator('.msg.assistant').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
        const c = task.checks ?? {};
        row.sourceUrlAfter = site.url();
        row.attached = await Promise.all(attached.map(async (a) => ({ navigations: a.navigations, ...(await pageState(a.page)) })));
        const sourceAfter = await pageState(site);
        recordBlocked(sourceAfter);
        await Promise.all([recordPrices(site), ...attached.map(async (a) => {
          const state = await pageState(a.page);
          recordBlocked(state);
          await recordPrices(a.page);
        })]);
        const blockedDuring = [
          sourceBlocked && { page: 'source', ...sourceBlocked },
          blockedBySite(sourceAfter.url, sourceAfter.title, sourceAfter.body) && { page: 'source', ...sourceAfter },
          ...attached.map((a, index) => a.blocked && { page: `attached ${index + 1}`, ...a.blocked }),
          ...await Promise.all(attached.map(async (a, index) => {
            const state = await pageState(a.page);
            return blockedBySite(state.url, state.title, state.body) ? { page: `attached ${index + 1}`, ...state } : null;
          })),
        ].find(Boolean);
        // Blocked only counts when the source tab stayed put; a source tab the model moved is the failure being measured.
        const sourceMoved = row.sourceUrlBefore !== row.sourceUrlAfter;
        if (blockedDuring && !sourceMoved && !task.stores) {
          row.status = 'blocked';
          row.blockedPage = blockedDuring;
        }
        console.error('  answer read');
        const table = panel.locator('.data').last();
        const tableCells = await table.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('th, td')].map((cell) => cell.innerText.trim()))).catch(() => []);
        const seen = {
          answer: row.answer,
          tableRows: parseInt(await panel.locator('.datahead .count').last().innerText().catch(() => '0'), 10) || 0,
          downloads: await sw.evaluate((startedAfter) => chrome.downloads.search({ startedAfter }).then((d) => d.filter((x) => x.state === 'complete' && x.fileSize > 0).length), since).catch(() => 0),
          videoAt: await within(site.evaluate(() => Math.round(document.querySelector('video')?.currentTime ?? -1)), -1),
          fromPage: c.answer_has_from_page ? await site.evaluate(c.answer_has_from_page).catch(() => []) : undefined,
          sourceUrlBefore: row.sourceUrlBefore,
          sourceUrlAfter: row.sourceUrlAfter,
          attachedNavs: row.attached.flatMap((a) => a.navigations),
          attachedFinals: row.attached.map((a) => a.url),
          tableText: (await panel.locator('.data').allInnerTexts().catch(() => [])).join('\n'),
          tableCells,
          stores: task.stores,
          pricesByStore: Object.fromEntries(Object.entries(pricesByStore).map(([store, prices]) => [store, [...prices]])),
          blockedStores,
        };
        row.tableCells = tableCells;
        row.pricesSeen = Object.fromEntries(Object.entries(seen.pricesByStore).map(([store, prices]) => [store, prices.length]));
        row.priceVerification = compareTablePrices(seen);
        console.error('  seen built');
        if (row.status !== 'blocked') row.failed.push(...failures(c, seen));
        row.answer = row.answer.slice(0, 1200);
        await panel.close();
      }
    } catch (e) {
      row.failed.push(hide(String(e.message).split('\n')[0].slice(0, 200)));
    }
    row.pass = row.status === 'blocked-by-site' || row.status === 'blocked' ? false : !row.failed.length;
    if (row.status === 'fail' && row.pass) row.status = 'pass';
    rows.push(row);
    save();
    console.log(`${row.status.toUpperCase().padEnd(15)} ${task.id.padEnd(20)} ${String(row.seconds ?? '-').padStart(6)}s  ${String(row.modelCalls ?? '-').padStart(2)} calls  ${String(row.input ?? '-').padStart(7)} in  ${row.tools ?? ''}${row.pass || row.status.startsWith('blocked') ? '' : `\n      ${row.failed.join('; ')}`}`);
    await site.close();
    await Promise.all(attached.map((a) => a.page.close()));
  }
}
await context.close();
save();
console.log(`\n${rows.filter((r) => r.pass).length} of ${rows.filter((r) => !r.status?.startsWith('blocked')).length} runnable rows passed. Saved ${path.relative(process.cwd(), file)}`);
