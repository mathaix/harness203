// The readable view of one trace, including its non-overlapping timing picture.
import { download, h, icon, plural } from './dom.js';
import { currentTracePhase, exportTrace } from './traces.js';

const number = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
const reply = (step) => 'say' in step || 'stop' in step || 'usage' in step;
const words = (value, fallback, n = 72) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim() || fallback;
  return text.length > n ? text.slice(0, n - 1) + '…' : text;
};
// Saying no to a question is not a failure. The step ends with the message from approve.js.
const declinedStep = (step) => step?.ok === false && /declined this action/i.test(String(step.output ?? step.error ?? ''));
const failedStep = (step) => (step?.ok === false || !!step?.error || step?.stop === 'error') && !declinedStep(step);

// Convert overlapping events into one complete, non-overlapping account of the run.
export function timeline(trace) {
  const duration = number(trace?.ms);
  const steps = Array.isArray(trace?.steps) ? trace.steps : [];
  const intervals = [];
  const tools = [];
  let ready = 0;

  steps.forEach((step, index) => {
    if (step?.tool) {
      const from = number(step.at);
      const to = from + number(step.ms);
      const interval = { kind: 'tool', from, to, step: index, label: words(step.summary, step.tool), failed: failedStep(step) };
      if (to > from) intervals.push(interval);
      tools.push(interval);
      ready = Math.max(ready, to);
    } else if (reply(step ?? {})) {
      const to = number(step.at);
      if (to > ready) intervals.push({ kind: 'model', from: ready, to, step: index, label: words(step.say, 'Model reply'), failed: !!step.error || step.stop === 'error' });
      ready = Math.max(ready, to);
    }
  });

  steps.forEach((step, index) => {
    if (!step?.approval) return;
    const answered = number(step.at);
    const tool = tools.filter((item) => item.from <= answered && item.to >= answered).sort((a, b) => b.from - a.from)[0];
    if (!tool) return;
    const from = Math.max(tool.from, Math.min(answered, step.asked == null ? tool.from : number(step.asked)));
    if (answered > from) intervals.push({ kind: 'wait', from, to: answered, step: index, label: words(step.approval, 'Waiting for you'), failed: false });
  });

  const clipped = intervals
    .map((item) => ({ ...item, from: Math.min(duration, item.from), to: Math.min(duration, item.to) }))
    .filter((item) => item.to > item.from);
  const points = [...new Set([0, duration, ...clipped.flatMap((item) => [item.from, item.to])])].sort((a, b) => a - b);
  const segments = [];
  const priority = { wait: 3, tool: 2, model: 1 };

  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const active = clipped.filter((item) => item.from < to && item.to > from).sort((a, b) => priority[b.kind] - priority[a.kind] || Number(b.failed) - Number(a.failed) || a.step - b.step);
    const top = active[0];
    const next = top ? { ...top, from, to } : { kind: 'other', from, to, step: null, label: 'Other time', failed: false };
    const previous = segments.at(-1);
    if (previous && previous.kind === next.kind && previous.step === next.step && previous.label === next.label && previous.failed === next.failed && previous.to === next.from) previous.to = next.to;
    else segments.push(next);
  }
  if (!segments.length) segments.push({ kind: 'other', from: 0, to: duration, step: null, label: 'Other time', failed: false });

  const totals = { model: 0, tool: 0, wait: 0, other: 0, modelCalls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 };
  for (const segment of segments) totals[segment.kind] += segment.to - segment.from;
  for (const step of steps.filter((item) => reply(item ?? {}))) {
    totals.modelCalls++;
    for (const key of ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens']) totals[key] += number(step.usage?.[key]);
  }
  return { segments, totals };
}

const seconds = (ms) => `${(number(ms) / 1000).toFixed(1)} s`;
// Short moments in milliseconds, so that "15 ms" does not read as "0.0 s".
export const duration = (ms) => (number(ms) < 1000 ? `${Math.round(number(ms))} ms` : seconds(ms));
// Share of what the model was sent that came from the cache.
export const reusePercent = ({ input = 0, cacheRead = 0, cacheWrite = 0 }) => (input + cacheRead + cacheWrite ? Math.round((cacheRead / (input + cacheRead + cacheWrite)) * 100) : 0);
export const modelSpeed = ({ model = 0, output = 0 } = {}) => (number(model) >= 500 && number(output) ? Math.round(number(output) / (number(model) / 1000)) : null);
const count = (n) => number(n).toLocaleString();
const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const outcome = (trace) => (trace.outcome === 'ok' ? (trace.failedSteps ? `finished, ${plural(trace.failedSteps, 'step')} failed` : 'finished') : trace.outcome === 'stopped' ? 'stopped' : 'failed');
export const failedCount = (trace) => (trace.steps ?? []).filter(failedStep).length;
// What the person saw happen: tool actions only. Model calls and questions are counted in the totals.
export const actionCount = (trace) => (trace?.steps ?? []).filter((step) => step?.tool).length;
export const actionsText = (trace) => (actionCount(trace) ? plural(actionCount(trace), 'action') : '');
// A run with no steps has no picture to draw.
export const hasPicture = (trace) => (trace?.steps ?? []).length > 0;

// One plain sentence about where the run's time went. A failure always comes first.
export function headline(trace) {
  const steps = trace?.steps ?? [];
  const total = number(trace?.ms);
  const failures = steps.filter(failedStep);
  if (!failures.length) {
    // The question is in the step after the declined one.
    const no = steps.findIndex(declinedStep);
    if (no >= 0) return `You declined: ${words(steps[no + 1]?.approval || steps[no].summary || steps[no].tool, 'a step', 80)}`;
  }
  if (failures.length) {
    const first = failures[0];
    const why = words(first.summary || first.error || first.output || first.tool, 'it did not work', 80);
    return failures.length === 1 ? `One step failed: ${why}` : `${failures.length} steps failed, the first was: ${why}`;
  }
  if (trace?.outcome === 'error') return `The run failed${trace.error ? `: ${words(trace.error, '', 80)}` : ''}`;
  if (trace?.outcome === 'stopped') return `Stopped after ${duration(total)}`;
  if (total < 2000) return `Finished in ${duration(total)}`;
  const picture = timeline(trace);
  const perStep = new Map();
  for (const segment of picture.segments) if (segment.kind === 'tool' && segment.step != null) perStep.set(segment.step, (perStep.get(segment.step) ?? 0) + segment.to - segment.from);
  const [slowest, took] = [...perStep.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (took > total * 0.4) return `Mostly one slow step: ${words(steps[slowest].summary, steps[slowest].tool, 60)} (${seconds(took)} of ${seconds(total)})`;
  const [kind, ms] = [['model', 'the model thinking'], ['tool', 'tools working'], ['wait', 'waiting for you']].map(([k, name]) => [name, picture.totals[k]]).sort((a, b) => b[1] - a[1])[0];
  const share = ms / total;
  const figures = `(${(ms / 1000).toFixed(1)} of ${seconds(total)})`;
  if (share >= 0.9) return `Almost all of this was ${kind} ${figures}`;
  if (share >= 0.6) return `Mostly ${kind} ${figures}`;
  if (share >= 0.4) return `About half of this was ${kind} ${figures}`;
  return `Took ${seconds(total)}, spread across the model, tools and waiting`;
}

export function traceMatchesFilter(trace, filter) {
  if (filter === 'failed') return trace?.outcome !== 'ok' || failedCount(trace) > 0;
  if (filter === 'slow') return number(trace?.ms) > 20_000;
  if (filter === 'asked') return (trace?.steps ?? []).some((step) => !!step?.approval);
  return true;
}

function totalsText(trace, picture = timeline(trace)) {
  const sent = picture.totals.input + picture.totals.cacheRead + picture.totals.cacheWrite;
  const speed = modelSpeed(picture.totals);
  return `Model ${seconds(picture.totals.model)}${speed ? ` · ${speed} tokens/s` : ''} · Tools ${seconds(picture.totals.tool)} · Waiting for you ${seconds(picture.totals.wait)}${picture.totals.other >= 50 ? ` · Other ${seconds(picture.totals.other)}` : ''} · ${plural(picture.totals.modelCalls, 'model call')} · ${count(sent)} tokens in (${reusePercent(picture.totals)}% reused), ${count(picture.totals.output)} out`;
}

function stepTiming(step, index, picture) {
  const own = picture.segments.filter((segment) => segment.step === index);
  if (step.tool) return { from: number(step.at), elapsed: number(step.ms) };
  if (step.approval) return { from: number(step.asked ?? step.at), elapsed: number(step.at) - number(step.asked ?? step.at) };
  return { from: own.length ? Math.min(...own.map((segment) => segment.from)) : number(step.at), elapsed: own.reduce((sum, segment) => sum + segment.to - segment.from, 0) };
}

function stepLabel(step) {
  if (step.tool) return words(step.summary, step.tool, 300);
  if (reply(step ?? {})) return words(step.say, 'Decided what to do next', 60);
  return `${words(step.approval, 'Approval', 260)}: ${step.allowed ? 'Allowed' : 'Declined'}`;
}

const plainHost = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return url || 'No page';
  }
};

// A compact issue-ready rendering. It contains no more trace data than Copy JSON.
export function traceText(trace) {
  const picture = timeline(trace);
  const lines = [
    words(trace?.prompt, '(selection only)', 200),
    `Page: ${plainHost(trace?.page?.url)}`,
    `Model: ${trace?.model?.model ?? 'No model'}`,
    `Total time: ${duration(trace?.ms)}`,
    `Outcome: ${outcome(trace)}`,
  ];
  (trace?.steps ?? []).forEach((step, index) => {
    const { from, elapsed } = stepTiming(step, index, picture);
    const failure = failedStep(step);
    const failureText = failure ? words(step.error || step.output, '', 300) : '';
    const label = `${failure ? 'FAILED: ' : ''}${stepLabel(step)}${failureText ? `: ${failureText}` : ''}`;
    lines.push(`${duration(elapsed).padStart(7)}  +${duration(from).padStart(7)}  ${label}`);
  });
  lines.push(`Totals: ${totalsText(trace, picture)}`);
  return lines.join('\n');
}

function livePicture(trace) {
  const ms = Math.max(1, Date.now() - Date.parse(trace.startedAt));
  const picture = timeline({ ...trace, ms });
  const phase = currentTracePhase(trace);
  if (!phase || phase.at >= ms) return { ...picture, ms };
  const before = [];
  for (const segment of picture.segments) {
    if (segment.from >= phase.at) continue;
    before.push(segment.to > phase.at ? { ...segment, to: phase.at } : segment);
  }
  before.push({ kind: phase.kind, from: phase.at, to: ms, step: phase.step ?? null, label: phase.label, failed: false, live: true });
  return { ...picture, segments: before, ms };
}

// The six-pixel visual signature shared by live runs, chat replies and Settings.
export function runStrip(trace, { live = false, compact = false, caption = null, onActivate = null } = {}) {
  // Live and compact strips are pictures only: the caption or the reply summary says it in words.
  const still = live || compact;
  const root = h(compact ? 'span' : 'div', { class: `run-strip${live ? ' live' : ''}${compact ? ' compact' : ''}`, ...(still ? { 'aria-hidden': 'true' } : { role: 'group' }) });
  let signature = '';
  let nodes = [];
  const restoreCaption = () => root.onrestorecaption?.();
  const inspect = (node) => {
    if (caption) caption.textContent = node.traceDescription;
  };
  root.update = (structure = true) => {
    const picture = live ? livePicture(trace) : { ...timeline(trace), ms: number(trace.ms) };
    const nextSignature = picture.segments.map((segment) => [segment.kind, segment.step, segment.failed, segment.label, segment.live].join(':')).join('|');
    if (structure && signature !== nextSignature) {
      signature = nextSignature;
      nodes = picture.segments.map((segment) => {
        const interactive = !still && segment.step != null;
        const node = h(interactive ? 'button' : 'span', {
          ...(interactive ? { type: 'button' } : {}),
          ...(!still ? { tabindex: '-1' } : {}),
          ...(!still && !interactive ? { role: 'img' } : {}),
          class: `trace-segment run-segment ${segment.kind}${segment.failed ? ' hatched' : ''}${segment.live ? ' live-current' : ''}`,
          ...(interactive ? { onclick: () => onActivate?.(segment.step) } : {}),
        });
        if (!compact) {
          node.addEventListener('pointerenter', () => inspect(node));
          node.addEventListener('pointerleave', restoreCaption);
          node.addEventListener('focus', () => inspect(node));
          node.addEventListener('blur', restoreCaption);
        }
        return node;
      });
      root.replaceChildren(...nodes);
      if (!still) nodes[0]?.setAttribute('tabindex', '0');
    }
    picture.segments.forEach((segment, index) => {
      const length = segment.to - segment.from;
      const description = `${segment.label} · ${duration(length)}${segment.failed ? ' · Failed' : ''}`;
      const node = nodes[index];
      if (!node) return;
      // Weights, not percentages: the segments always add up to the whole bar, even while it grows.
      node.style.flexGrow = String(Math.max(length, 1));
      node.traceDescription = description;
      if (!still) node.setAttribute('aria-label', description);
    });
    if (!still) root.setAttribute('aria-label', `Run timeline, ${duration(picture.ms)}`);
    return picture;
  };
  // One tab stop for the whole strip; the arrow keys move along it.
  if (!still)
    root.addEventListener('keydown', (e) => {
      const at = nodes.indexOf(document.activeElement);
      const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: nodes.length - 1 }[e.key];
      if (at < 0 || to == null || !nodes[to]) return;
      e.preventDefault();
      nodes[at].setAttribute('tabindex', '-1');
      nodes[to].setAttribute('tabindex', '0');
      nodes[to].focus();
    });
  root.update(true);
  return root;
}

function detail(label, text) {
  if (text == null || text === '') return null;
  return h('div', { class: 'trace-detail' }, h('div', { class: 'label', text: label }), h('pre', { text: String(text) }));
}

function stepView(step, index, picture, id) {
  const { from, elapsed } = stepTiming(step, index, picture);
  const isReply = reply(step ?? {});
  const failed = failedStep(step);
  const usage = isReply && step.usage ? `${count(step.usage.input)} in · ${count(step.usage.output)} out` : '';
  return h(
    'details',
    { class: `trace-step${failed ? ' failed' : ''}`, id: `${id}-step-${index}` },
    h('summary', {}, h('span', { class: 'step-time', text: `${duration(from)} · ${duration(elapsed)}` }), h('span', { class: 'step-label' }, `${failed ? 'Failed: ' : ''}${stepLabel(step)}`, usage ? h('span', { class: 'step-usage', text: usage }) : null)),
    h(
      'div',
      { class: 'step-details' },
      step.tool ? detail('Arguments', step.args ?? '{}') : null,
      step.tool ? detail('Output', step.output ?? '(no output)') : null,
      isReply ? detail('Model reply', step.say || '(no text)') : null,
      step.approval ? detail('Question', step.approval) : null,
      step.approval ? detail('Answer', step.allowed ? `Allowed${step.choice ? ` for ${step.choice}` : ''}` : 'Declined') : null,
      detail('Error', step.error),
    ),
  );
}

let viewSequence = 0;

export function traceBody(trace, { onClose = null } = {}) {
  const picture = timeline(trace);
  const id = `trace-${String(trace.id).replace(/[^a-z0-9_-]/gi, '-')}-${++viewSequence}`;
  const stepViews = (trace.steps ?? []).map((step, index) => stepView(step, index, picture, id));
  const sent = picture.totals.input + picture.totals.cacheRead + picture.totals.cacheWrite;
  const speed = modelSpeed(picture.totals);
  const empty = !picture.totals.modelCalls && !(trace.steps ?? []).length;
  const legend = empty ? `${seconds(trace.ms)} · no steps were recorded` : totalsText(trace, picture);
  const key = (kind, text, failed = false) => h('span', { class: 'swatch' }, h('i', { class: `trace-segment run-segment ${kind}${failed ? ' hatched' : ''}`, 'aria-hidden': 'true' }), text);
  const legendView = h(
    'div',
    { class: 'trace-legend' },
    empty
      ? h('div', { text: legend })
      : h(
          'div',
          { class: 'swatches' },
          key('model', `Model ${seconds(picture.totals.model)}${speed ? ` · ${speed} tokens/s` : ''}`),
          key('tool', `Tools ${seconds(picture.totals.tool)}`),
          key('wait', `Waiting for you ${seconds(picture.totals.wait)}`),
          picture.totals.other >= 50 ? key('other', `Other ${seconds(picture.totals.other)}`) : null,
          picture.segments.some((segment) => segment.failed) ? key('tool', 'Failed', true) : null,
        ),
    empty ? null : h('div', { text: `${plural(picture.totals.modelCalls, 'model call')} · ${count(sent)} tokens in (${reusePercent(picture.totals)}% reused), ${count(picture.totals.output)} out` }),
  );
  const caption = h('div', { class: 'trace-caption', text: 'Point to a segment to see its time.', });
  const strip = runStrip(trace, {
    caption,
    onActivate: (index) => {
      const target = stepViews[index];
      if (!target) return;
      target.open = true;
      target.scrollIntoView({ block: 'nearest' });
    },
  });
  strip.onrestorecaption = () => (caption.textContent = 'Point to a segment to see its time.');
  const flashCopy = (button, label, text) => async () => {
    try {
      await navigator.clipboard.writeText(await text());
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy failed';
    } finally {
      setTimeout(() => (button.textContent = label), 1500);
    }
  };
  const copyJson = h('button', { type: 'button', class: 'ghost trace-copy', text: 'Copy JSON' });
  copyJson.addEventListener('click', flashCopy(copyJson, 'Copy JSON', () => exportTrace(trace)));
  const copyText = h('button', { type: 'button', class: 'ghost trace-copy-text', text: 'Copy as text' });
  copyText.addEventListener('click', flashCopy(copyText, 'Copy as text', () => traceText(trace)));
  const save = h('button', { type: 'button', class: 'ghost', text: 'Download', onclick: async () => download(`harness203-trace-${trace.id}.json`, await exportTrace(trace), 'application/json') });
  const close = onClose ? h('button', { type: 'button', class: 'ghost trace-close', 'aria-label': 'Close', title: 'Close', onclick: onClose }, icon('x', 'small')) : null;
  return h(
    'div',
    { class: 'trace-body' },
    h('div', { class: `trace-headline${failedCount(trace) || trace.outcome === 'error' ? ' bad' : ''}`, text: headline(trace) }),
    hasPicture(trace) ? strip : null,
    hasPicture(trace) ? caption : null,
    legendView,
    h('div', { class: 'trace-actions' }, copyJson, copyText, save, close),
    h('div', { class: 'trace-facts' }, h('div', {}, h('b', { text: 'Asked: ' }), h('span', { text: trace.prompt || '(selection only)' })), h('div', {}, h('b', { text: 'Page: ' }), h('span', { text: [trace.page?.title, trace.page?.url].filter(Boolean).join(' · ') || 'No page' })), h('div', {}, h('b', { text: 'Model: ' }), h('span', { text: trace.model?.model ?? 'No model' })), h('div', {}, h('b', { text: 'When: ' }), h('span', { text: when(trace.startedAt) })), h('div', {}, h('b', { text: 'Outcome: ' }), h('span', { text: outcome(trace) }))),
    trace.error ? h('div', { class: 'trace-error', text: `Error: ${trace.error}` }) : null,
    h('div', { class: 'trace-steps' }, ...(stepViews.length ? stepViews : [h('p', { class: 'hint', text: 'No steps were recorded.' })])),
  );
}

// The body is built when the row is first opened, not for every collapsed row.
export function traceView(trace, open = false) {
  // Each fact stays on one line, so a narrow panel breaks between facts and never inside "14 steps".
  const facts = [when(trace.startedAt), trace.model?.model ?? 'no model', seconds(trace.ms), actionsText(trace), outcome(trace)].filter(Boolean);
  const summaryText = facts.flatMap((fact, i) => [i ? ' · ' : '', h('span', { class: fact === trace.model?.model ? '' : 'nowrap', text: fact })]);
  const row = h(
    'details',
    { class: `row trace ${trace.outcome === 'ok' && !trace.failedSteps ? 'ok' : 'bad'}` },
    h('summary', {}, h('div', { class: 'main' }, h('div', { class: 'title', text: trace.prompt || '(selection only)' }), h('div', { class: 'sub trace-row-sub' }, hasPicture(trace) ? runStrip(trace, { compact: true }) : null, h('span', {}, ...summaryText)))),
  );
  row.dataset.id = trace.id;
  const fill = () => row.open && !row.querySelector('.trace-body') && row.append(traceBody(trace));
  row.addEventListener('toggle', fill);
  row.open = open;
  fill();
  return row;
}
