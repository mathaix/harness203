// The benchmark: real tasks on real websites, done by a real model through the built
// extension, each checked by rule. One file per task in bench/tasks. This costs money
// with your provider, and visits the sites named in the tasks.
//
//   npm run bench -- claude-sonnet-5-5                    every task, once
//   npm run bench -- claude-haiku-5-5 --runs 3            three times each
//   npm run bench -- claude-opus-5-5 --only youtube-seek,books-price
//   npm run bench:report                                  compare the latest run of each model
//
// A task file: { id, site, url, instruction, settle_ms?, timeout_s?, expected_tools?, checks }.
// expected_tools names the tools a good run uses; ones left unused are reported as missing calls, not failed. Checks, all of
// which must hold: answer_all (regular expressions, all found in the answer), answer_min_chars,
// answer_has_from_page (JavaScript run in the page giving strings the answer must contain),
// table_min_rows, video_at { seconds, within }, downloads_min.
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
if (!modelId || modelId.startsWith('--') || !provider) stop('Usage: npm run bench -- <model id> [--provider anthropic|openai|openrouter] [--runs n] [--only id,id]');
if (!existsSync(keyFile)) stop(`Put your key in ${keyFile}, or name another file in HARNESS203_KEY_FILE.`);
if (!existsSync(path.join(ext, 'panel.js'))) stop('Run `npm run build` first.');
const apiKey = readFileSync(keyFile, 'utf8').trim();
const hide = (s) => String(s).split(apiKey).join('<key>');

const tasks = readdirSync(path.join(here, 'tasks'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(path.join(here, 'tasks', f), 'utf8')))
  .filter((t) => !only.length || only.includes(t.id));
if (!tasks.length) stop('No task matches.');

// What went wrong, one string per failed check; empty when the task passed.
export function failures(checks, seen) {
  const bad = [];
  const answer = seen.answer || '';
  for (const re of checks.answer_all ?? []) if (!new RegExp(re, 'i').test(answer)) bad.push(`answer lacks /${re}/`);
  if (answer.length < (checks.answer_min_chars ?? 0)) bad.push(`answer shorter than ${checks.answer_min_chars} characters`);
  for (const s of seen.fromPage ?? []) if (!answer.toLowerCase().includes(s.toLowerCase())) bad.push(`answer lacks “${s}” from the page`);
  if (checks.answer_has_from_page && !seen.fromPage?.length) bad.push('nothing to compare with was found on the page');
  if (seen.tableRows < (checks.table_min_rows ?? 0)) bad.push(`table has ${seen.tableRows} rows, needs ${checks.table_min_rows}`);
  if (seen.downloads < (checks.downloads_min ?? 0)) bad.push(`${seen.downloads} files saved, needs ${checks.downloads_min}`);
  if (checks.video_at && !(Math.abs(seen.videoAt - checks.video_at.seconds) <= checks.video_at.within)) bad.push(`video at ${seen.videoAt}s, wanted ${checks.video_at.seconds}s`);
  return bad;
}

const context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'harness203-bench-')), {
  headless: !args.includes('--headed'),
  channel: 'chromium',
  viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15000 }));
const extId = new URL(sw.url()).host;
// Everyday clicks go ahead unasked, as they would for a user who trusts the site; the rest is allowed below.
await sw.evaluate((p) => chrome.storage.local.set({ profiles: [p], activeProfileId: p.id, settings: { traces: true, history: false, autoApprove: true } }), { id: 'bench', name: 'Bench', ...provider, apiKey, modelId });

const rows = [];
const began = Date.now();
// Saved after every task, so a run that is stopped keeps what it finished.
mkdirSync(path.join(here, 'results'), { recursive: true });
const startedAt = new Date().toISOString();
const file = path.join(here, 'results', `${startedAt.replace(/[:.]/g, '-')}_${modelId.replace(/[^\w.-]+/g, '_')}.json`);
const save = () => writeFileSync(file, JSON.stringify({ model: modelId, at: startedAt, wallSeconds: Math.round((Date.now() - began) / 1000), rows }, null, 2));
for (let run = 1; run <= runs; run++) {
  for (const task of tasks) {
    const row = { task: task.id, site: task.site, url: task.url, instruction: task.instruction, run, pass: false, failed: [] };
    const site = await context.newPage();
    const since = new Date().toISOString();
    try {
      await site.goto(task.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await site.waitForTimeout(task.settle_ms ?? 1500);
      const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.id);
      await sw.evaluate(() => chrome.storage.local.remove('traces'));
      const panel = await context.newPage();
      await panel.goto(`chrome-extension://${extId}/panel.html?tab=${tabId}`);
      await panel.waitForSelector('#input');
      await site.bringToFront();
      const started = Date.now();
      await panel.fill('#input', task.instruction);
      await panel.press('#input', 'Enter');
      await panel.waitForFunction(() => document.body.classList.contains('busy'), null, { timeout: 15000 }).catch(() => {});
      row.asked = 0;
      let done = false;
      for (const until = started + (task.timeout_s ?? 240) * 1000; Date.now() < until; await panel.waitForTimeout(300)) {
        const card = panel.locator('.approval .allow').first();
        if (await card.count()) {
          row.asked++;
          await card.click().catch(() => {});
        } else if (!(await panel.evaluate(() => document.body.classList.contains('busy')))) {
          done = true;
          break;
        }
      }
      row.seconds = Math.round((Date.now() - started) / 100) / 10;
      if (!done) row.failed.push('ran out of time');
      await panel.waitForTimeout(800);
      const steps = (await sw.evaluate(() => chrome.storage.local.get('traces'))).traces?.at(-1)?.steps ?? [];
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
      const seen = {
        answer: row.answer,
        tableRows: parseInt(await panel.locator('.datahead .count').last().innerText().catch(() => '0'), 10) || 0,
        downloads: await sw.evaluate((startedAfter) => chrome.downloads.search({ startedAfter }).then((d) => d.filter((x) => x.state === 'complete' && x.fileSize > 0).length), since).catch(() => 0),
        videoAt: await site.evaluate(() => Math.round(document.querySelector('video')?.currentTime ?? -1)).catch(() => -1),
        fromPage: c.answer_has_from_page ? await site.evaluate(c.answer_has_from_page).catch(() => []) : undefined,
      };
      row.failed.push(...failures(c, seen));
      row.answer = row.answer.slice(0, 1200);
      await panel.close();
    } catch (e) {
      row.failed.push(hide(String(e.message).split('\n')[0].slice(0, 200)));
    }
    row.pass = !row.failed.length;
    rows.push(row);
    save();
    console.log(`${row.pass ? 'PASS' : 'FAIL'}  ${task.id.padEnd(20)} ${String(row.seconds ?? '-').padStart(6)}s  ${String(row.modelCalls ?? '-').padStart(2)} calls  ${String(row.input ?? '-').padStart(7)} in  ${row.tools ?? ''}${row.pass ? '' : `\n      ${row.failed.join('; ')}`}`);
    await site.close();
  }
}
await context.close();
save();
console.log(`\n${rows.filter((r) => r.pass).length} of ${rows.length} passed. Saved ${path.relative(process.cwd(), file)}`);
