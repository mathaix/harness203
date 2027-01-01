// Compare the latest benchmark run of each model, side by side: npm run bench:report
// Write a Markdown comparison for GitHub and an HTML report with every trace.
//   npm run bench:report -- <results folder> <output file>   to build from another set of runs
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The results folder can be named, to build a report from another set of runs.
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, 'results');
const outFile = process.argv[3] && path.resolve(process.argv[3]);
const latest = new Map(); // file names start with the time, so sorted order is oldest first
const taskCount = (r) => new Set((r.rows ?? []).map((x) => x.task)).size;
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const r = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  // The newest run of a model, unless it covers fewer distinct tasks than one already seen:
  // trying one task does not replace a full run, but a newer full run with fewer repetitions does.
  const label = r.variant ? r.model + ' · ' + r.variant : r.model;
  if (!latest.has(label) || taskCount(r) >= taskCount(latest.get(label))) latest.set(label, r);
}
const models = [...latest.keys()];
const rowsOf = (m, t) => latest.get(m).rows.filter((r) => !t || r.task === t);
const runnable = (rows) => rows.filter((r) => !r.status?.startsWith('blocked') && r.status !== 'harness-error');
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const total = (rows, k) => rows.reduce((n, r) => n + (Array.isArray(r[k]) ? r[k].length : r[k] ?? 0), 0);
const stats = (rows) => {
  const active = runnable(rows);
  return {
    passed: active.filter((r) => r.pass).length,
    runs: active.length,
    seconds: mean(active.map((r) => r.seconds ?? 0)).toFixed(1),
    calls: mean(active.map((r) => r.modelCalls ?? 0)).toFixed(1),
    input: Math.round(mean(active.map((r) => r.input ?? 0)) / 1000),
    failedCalls: total(active, 'failedCalls'),
    missing: total(active, 'missing'),
  };
};
const blockedCount = (rows) => rows.filter((r) => r.status?.startsWith('blocked')).length;
const harnessErrorCount = (rows) => rows.filter((r) => r.status === 'harness-error').length;
const cell = (rows) => {
  const s = stats(rows);
  // The time of each run in order, so a second run can be compared with the first.
  const times = rows.length > 1 && rows.length <= 5 ? rows.map((r) => `${r.seconds ?? '-'}s`).join(', ') : `${s.seconds}s`;
  return rows.length ? `${s.passed}/${s.runs} · ${times} · ${s.calls} calls · ${s.input}k in` : '-';
};
const tasks = [...new Set(models.flatMap((m) => latest.get(m).rows.map((r) => r.task)))];
console.log(`| Task | ${models.join(' | ')} |\n|---|${models.map(() => '---').join('|')}|`);
for (const t of tasks) console.log(`| ${t} | ${models.map((m) => cell(rowsOf(m, t))).join(' | ')} |`);
console.log(`| **All** | ${models.map((m) => `**${cell(rowsOf(m))}**`).join(' | ')} |`);
const perRun = (m) => [...new Set(rowsOf(m).map((r) => r.run))].map((n) => { const all = rowsOf(m).filter((r) => r.run === n); const rows = runnable(all); return `run ${n}: ${rows.filter((r) => r.pass).length}/${rows.length} passed, ${blockedCount(all)} blocked, ${harnessErrorCount(all)} harness errors, ${rows.reduce((a, r) => a + (r.seconds ?? 0), 0).toFixed(0)}s of model work`; }).join('; ');
for (const m of models) console.log(`${m} — ${perRun(m)}; ${latest.get(m).wallSeconds ?? '?'}s start to finish`);
console.log('\nEach cell: passed/runs · seconds for each run · mean model calls · mean input tokens (most of them cached).');
for (const m of models) for (const r of rowsOf(m).filter((r) => !r.pass && !r.status?.startsWith('blocked') && r.status !== 'harness-error')) console.log(`FAIL ${m} ${r.task}: ${r.failed.join('; ')}`);

// The page: models side by side, everywhere. Everything from a run is text from a model or a
// website, so all of it is escaped.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const short = (m) => m.replace(/^claude-/, '');
const num = (rows, k) => mean(rows.map((r) => r[k] ?? 0));
// One row of the summary: a value for each model, the best one marked.
const METRICS = [
  ['Tasks passed', (rows) => runnable(rows).filter((r) => r.pass).length, (v, rows) => `${v} of ${runnable(rows).length}`, 'high'],
  ['Blocked rows', blockedCount, String, 'low'],
  ['Harness errors', harnessErrorCount, String, 'low'],
  ['Time per task', (rows) => num(runnable(rows), 'seconds'), (v) => `${v.toFixed(1)} s`, 'low'],
  ['Model calls per task', (rows) => num(runnable(rows), 'modelCalls'), (v) => v.toFixed(1), 'low'],
  ['Input tokens per task', (rows) => num(runnable(rows), 'input'), (v) => `${Math.round(v / 1000)}k`, 'low'],
  ['Output tokens per task', (rows) => num(runnable(rows), 'output'), (v) => String(Math.round(v)), 'low'],
  ['Tool calls that failed', (rows) => total(runnable(rows), 'failedCalls'), String, 'low'],
  ['Expected tools never called', (rows) => total(runnable(rows), 'missing'), String, 'low'],
];
const summary = METRICS.map(([name, value, show, better]) => {
  const vals = models.map((m) => value(rowsOf(m)));
  const best = better === 'high' ? Math.max(...vals) : Math.min(...vals);
  return `<tr><th>${name}</th>${models.map((m, i) => `<td class="${vals.some((v) => v !== best) && vals[i] === best ? 'best' : ''}">${esc(show(vals[i], rowsOf(m)))}</td>`).join('')}</tr>`;
}).join('\n');
// One cell of the task grid: each run as a pass or fail mark with its time, then the averages.
const taskCell = (rows) =>
  rows.length
    ? `<td class="${runnable(rows).length && runnable(rows).every((r) => r.pass) ? 'ok' : rows.some((r) => r.pass) ? 'mixed' : 'no'}">${rows.map((r) => `<span class="run ${r.status?.startsWith('blocked') ? 'b' : r.pass ? 'p' : 'f'}">${r.status?.startsWith('blocked') ? '– blocked' : r.pass ? '✓' : '✗'} ${r.seconds ?? '–'}s</span>`).join(' ')}<br><small>${num(rows, 'modelCalls').toFixed(1)} calls · ${Math.round(num(rows, 'input') / 1000)}k in</small></td>`
    : '<td>–</td>';
const step = (s) =>
  s.tool
    ? `<div class="step ${s.ok ? '' : 'bad'}"><b>${esc(s.tool)}</b> <code>${esc(s.args)}</code> <i>${s.ok ? '' : 'failed · '}${s.ms ?? '?'} ms</i><pre>${esc(s.output)}</pre></div>`
    : s.approval
      ? `<div class="step">Asked: ${esc(s.approval)} (${s.allowed ? 'allowed' : 'declined'})</div>`
      : `<div class="step say ${s.error ? 'bad' : ''}"><i>model${s.usage ? ` · ${(s.usage.input ?? 0) + (s.usage.cached ?? 0) + (s.usage.written ?? 0)} in (${s.usage.cached ?? 0} cached) · ${s.usage.output ?? 0} out` : ''}</i>${s.error ? `<pre>${esc(s.error)}</pre>` : ''}${s.say ? `<pre>${esc(s.say)}</pre>` : ''}</div>`;
// One run, as a card in its model's column.
const run = (r) => `<div class="card ${r.status?.startsWith('blocked') ? 'blocked' : r.pass ? 'pass' : 'fail'}"><div class="top"><span class="mark">${r.status?.startsWith('blocked') ? esc(r.status) : r.pass ? 'PASS' : 'FAIL'}</span> run ${r.run} · ${r.seconds ?? '–'}s · ${r.modelCalls ?? '–'} calls · ${Math.round((r.input ?? 0) / 1000)}k in</div>
${r.failed.length ? `<p class="why">${esc(r.failed.join('; '))}</p>` : ''}${r.failedCalls ? `<p class="warn">${r.failedCalls} tool call${r.failedCalls > 1 ? 's' : ''} failed</p>` : ''}${r.missing?.length ? `<p class="warn">Never called: ${esc(r.missing.join(', '))}</p>` : ''}
${r.blockedPage ? `<p class="warn">Blocked by site: ${esc(r.blockedPage.page)} — ${esc(r.blockedPage.url || r.blockedPage.title)}</p>` : ''}
${r.priceVerification ? `<p><small>Prices verified ${r.priceVerification.verifiedPrices ?? r.priceVerification.verifiedRows}/${r.priceVerification.checkedPrices ?? r.priceVerification.checkedRows} cells${r.pricesSeen ? ` — ${esc(Object.entries(r.pricesSeen).map(([store, prices]) => `${store}: ${Array.isArray(prices) ? prices.length : prices} seen`).join(', '))}` : ''}</small></p>` : ''}
<p><small>Approvals: ${r.approvals?.length ?? r.asked ?? 0}${r.approvals?.length ? ` — ${esc(r.approvals.join(' | '))}` : ''}<br>Source tab: ${r.sourceUrlBefore === undefined ? '–' : r.sourceUrlBefore === r.sourceUrlAfter ? 'stayed put' : 'moved'}${r.sourceUrlBefore ? ` (${esc(r.sourceUrlBefore)}${r.sourceUrlAfter && r.sourceUrlAfter !== r.sourceUrlBefore ? ` → ${esc(r.sourceUrlAfter)}` : ''})` : ''}</small></p>
<p class="tools">${(r.tools || 'no tools').split(' ').map((t) => (t.endsWith('!') ? `<span class="warn">${esc(t.slice(0, -1))}✗</span>` : esc(t))).join(' → ')}</p>
<p class="answer">${esc(r.answer)}</p>
<details><summary>Trace, ${(r.steps ?? []).length} steps</summary>${(r.steps ?? []).map(step).join('')}</details></div>`;
const cols = `style="grid-template-columns: repeat(${models.length}, minmax(0, 1fr))"`;
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>harness203 benchmark</title>
<style>
body{font:14px/1.5 system-ui,sans-serif;max-width:${Math.max(900, 420 * models.length + 220)}px;margin:2rem auto;padding:0 1rem;color:#1a1a1a;background:#fff}
h2{margin-top:2.4rem;border-top:1px solid #ddd;padding-top:1.2rem}
table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{border:1px solid #ccc;padding:6px 10px;text-align:left;vertical-align:top}
thead th{background:#f3f3f3;position:sticky;top:0}
tbody th{font-weight:500;width:220px;background:#fafafa}
td.best{font-weight:700;color:#0a6b2d}
td.ok{background:#eef8f0}td.mixed{background:#fff6e0}td.no{background:#fdecec}
.run{white-space:nowrap;font-weight:600}.run.p{color:#0a6b2d}.run.f{color:#a4161a}.run.b,.blocked .mark{color:#8a5a00}
.grid{display:grid;gap:12px;align-items:start}
.grid h4{margin:0 0 6px;font-size:13px}
.card{border:1px solid #ccc;border-left:4px solid #0a6b2d;border-radius:6px;padding:8px 10px;margin-bottom:8px;min-width:0}
.card.fail{border-left-color:#a4161a}.card.blocked{border-left-color:#8a5a00}
.card p{margin:4px 0}.top{font-weight:600}.pass .mark{color:#0a6b2d}.fail .mark,.why,.warn{color:#a4161a}
.tools{font-family:ui-monospace,monospace;font-size:12px;overflow-wrap:anywhere}
.answer{font-size:13px;max-height:6.2em;overflow:auto;color:#333}
details{margin-top:6px}summary{cursor:pointer;color:#555;font-size:12.5px}
.step{border-top:1px solid #e3e3e3;padding:6px 0}.step.bad{background:#fdecec}
pre{white-space:pre-wrap;word-break:break-word;margin:4px 0;font-size:12px;max-height:240px;overflow:auto;background:#f7f7f7;padding:6px}
code{font-size:12px;overflow-wrap:anywhere}small,i{color:#555}
</style>
<h1>harness203 benchmark</h1>
<p><small>The latest run of each model, side by side. ${models.map((m) => `${esc(m)}: ${esc(latest.get(m).at.slice(0, 16).replace('T', ' '))}, ${[...new Set(rowsOf(m).map((r) => r.run))].length} run(s) per task`).join(' · ')}</small></p>
<table><thead><tr><th></th>${models.map((m) => `<th>${esc(short(m))}</th>`).join('')}</tr></thead><tbody>
${summary}</tbody></table>
<p><small>Per-task figures are averages over every run. Where the models differ, the best value in a row is in green. Most input tokens are served from the provider's cache.</small></p>
<h2>By task</h2>
<table><thead><tr><th>Task</th>${models.map((m) => `<th>${esc(short(m))}</th>`).join('')}</tr></thead><tbody>
${tasks.map((t) => `<tr><th><a href="#${esc(t)}">${esc(t)}</a></th>${models.map((m) => taskCell(rowsOf(m, t))).join('')}</tr>`).join('\n')}</tbody></table>
<p><small>Each mark is one run with its time: ✓ passed, ✗ failed, and – blocked by a site. Below it, model calls and input tokens per run.</small></p>
${tasks.map((t) => { const first = models.flatMap((m) => rowsOf(m, t))[0]; return `<h2 id="${esc(t)}">${esc(t)}</h2><p>${esc(first.instruction)}<br><small>${esc(first.url ?? first.site)}</small></p><div class="grid" ${cols}>${models.map((m) => `<div><h4>${esc(short(m))}</h4>${rowsOf(m, t).map(run).join('') || '<p><small>Not run.</small></p>'}</div>`).join('')}</div>`; }).join('\n')}`;

// Keep text from runs inside its table cell. Only the HTML report includes page and model output.
const plain = (s) => String(s).replace(/\s+/g, ' ').replace(/[^a-zA-Z0-9 ._-]/gu, (c) => '&#' + c.codePointAt(0) + ';');
function attempt(r) {
  if (r.status?.startsWith('blocked')) return 'Blocked';
  if (r.status === 'harness-error') return 'Harness error';
  const time = Number.isFinite(r.seconds) ? ' ' + r.seconds + 's' : '';
  return r.pass ? '✓' + time : '**✗' + time + '**';
}
// Older runs record failure messages, but not the task definition. Label today's
// rules separately and never use them to recompute a saved result.
function currentCheck(task) {
  if (!/^[a-z0-9_-]+$/.test(task)) return '';
  const file = 'tasks/' + task + '.json';
  if (!existsSync(path.join(here, file))) return '';
  const { checks } = JSON.parse(readFileSync(path.join(here, file), 'utf8'));
  const rules = [];
  for (const [key, value] of Object.entries(checks ?? {})) {
    switch (key) {
      case 'answer_all':
        rules.push('The answer must match every pattern (case insensitive) — ' + value.map(re => '<code>' + plain(re) + '</code>').join(', ') + '.');
        break;
      case 'answer_min_chars': rules.push('The answer must contain at least ' + plain(value) + ' characters.'); break;
      case 'answer_has_from_page': rules.push('The answer must include every text fragment selected from the page.'); break;
      case 'table_min_rows': rules.push('The table must contain at least ' + plain(value) + ' rows.'); break;
      case 'downloads_min': rules.push('Save at least ' + plain(value) + ' files.'); break;
      case 'video_at': rules.push('The playback position must be within ' + plain(value.within) + ' seconds of ' + Math.floor(value.seconds / 60) + ':' + String(value.seconds % 60).padStart(2, '0') + '.'); break;
      default: return '[See the current scoring rules](' + file + ')';
    }
  }
  return '[Current check](' + file + ') · ' + rules.join(' ');
}

function taskDetails(task, title, inRepo) {
  const entries = models.flatMap(m => rowsOf(m, task).map(r => [m, r]));
  const lines = ['### ' + title, ''];
  const prompts = new Set(entries.map(([, r]) => plain(r.instruction ?? task)));
  for (const prompt of prompts) lines.push('> ' + prompt, '');
  const sites = [...new Set(entries.map(([, r]) => r.site).filter(Boolean))];
  const context = [...sites.map(plain), inRepo && currentCheck(task)].filter(Boolean);
  if (context.length) lines.push(context.join(' · '), '');
  const label = models.every(m => m.startsWith('claude-')) ? short : String;
  lines.push('| Model | Run | Result | Time | Model calls | Tokens (in / out) |', '| --- | ---: | --- | ---: | ---: | ---: |');
  const tools = [];
  for (const [model, r] of entries) {
    const status = !runnable([r]).length ? attempt(r) : r.pass ? 'Pass' : '**Fail**';
    const result = [status, ...r.failed.map(plain)].join(' · ');
    const time = Number.isFinite(r.seconds) ? r.seconds + 's' : '—';
    const count = n => Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
    lines.push('| ' + [plain(label(model)), plain(r.run), result, time, count(r.modelCalls), count(r.input) + ' / ' + count(r.output)].join(' | ') + ' |');
    if (r.tools) {
      const sequence = r.tools.split(' ').map(tool => tool.endsWith('!') ? '**' + plain(tool.slice(0, -1)) + ' (failed)**' : plain(tool));
      tools.push('- ' + plain(label(model)) + ' · Run ' + plain(r.run) + ' · ' + sequence.join(' → '));
    }
  }
  if (tools.length) lines.push('', '<details>', '<summary>Tool calls in order</summary>', '', ...tools, '', '</details>');
  lines.push('', '[Back to task results](#task-results)');
  return lines;
}

function markdown(file) {
  const row = (label, render) => '| ' + [label, ...models.map(render)].join(' | ') + ' |';
  const header = (label) => row(label, plain) + '\n' + row('---', () => '---:');
  const dates = [...new Set(models.map((m) => plain(latest.get(m).at.slice(0, 10))))].sort();
  const excluded = models.some((m) => runnable(rowsOf(m)).length !== rowsOf(m).length);
  const lines = [
    '# Harness203 browser benchmark', '',
    dates.join(', ') + ' · ' + tasks.length + ' browser tasks · ' + models.reduce((n, m) => n + rowsOf(m).length, 0) + ' attempts', '',
    header('Metric'),
    row('Pass rate', (m) => {
      const { passed, runs } = stats(rowsOf(m));
      return runs ? '**' + Math.round(100 * passed / runs) + '%** (' + passed + '/' + runs + ')' : '—';
    }),
  ];
  for (const [name, value, show] of METRICS.slice(1)) {
    const count = value === blockedCount || value === harnessErrorCount;
    if (count && !excluded) continue;
    lines.push(row(name, (m) => {
      const rows = rowsOf(m);
      return count || runnable(rows).length ? plain(show(value(rows), rows)) : '—';
    }));
  }
  if (excluded) lines.push('', 'Pass rates and averages exclude blocked attempts and harness errors.');
  lines.push('', '## Task results', '', 'Select a task to see the prompt, results and tool calls. ✓ Passed · **✗ Failed** · — Not run', '', header('Task'));
  const inRepo = file === path.join(here, 'report.md');
  const titles = tasks.map((task, i) => /^[a-z0-9_-]+$/.test(task) ? (i + 1) + '. ' + task : 'Task ' + (i + 1));
  tasks.forEach((task, i) => {
    const anchor = titles[i].toLowerCase().replace('.', '').replace(' ', '-');
    lines.push(row('[' + plain(task) + '](#' + anchor + ')', (m) => rowsOf(m, task).map(attempt).join(' · ') || '—'));
  });
  if (inRepo) {
    lines.push('', '[How the benchmark works](../DEVELOPMENT.md#the-benchmark) · Download [report.html](report.html) and open it locally to read the full traces.');
  }
  lines.push('', '## Task details');
  if (inRepo) lines.push('', 'Results and failure messages come from the saved runs. Current checks may have changed since then.');
  tasks.forEach((task, i) => lines.push('', ...taskDetails(task, titles[i], inRepo)));
  return lines.join('\n') + '\n';
}

for (const file of outFile ? [outFile] : [path.join(here, 'report.html'), path.join(here, 'report.md')]) {
  writeFileSync(file, file.endsWith('.md') ? markdown(file) : html);
  console.log('\nWrote ' + file);
}
