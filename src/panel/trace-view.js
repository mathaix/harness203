// The readable view of one trace, including its non-overlapping timing picture.
import { download, h, plural } from './dom.js';
import { exportTrace } from './traces.js';

const number = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
const reply = (step) => 'say' in step || 'stop' in step || 'usage' in step;
const words = (value, fallback, n = 72) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim() || fallback;
  return text.length > n ? text.slice(0, n - 1) + '…' : text;
};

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
      const interval = { kind: 'tool', from, to, step: index, label: words(step.summary, step.tool), failed: step.ok === false };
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
    if (answered > from) intervals.push({ kind: 'wait', from, to: answered, step: index, label: words(step.approval, 'Approval') + (step.allowed ? ' — Allowed' : ' — Declined'), failed: false });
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
const count = (n) => number(n).toLocaleString();
const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function detail(label, text) {
  if (text == null || text === '') return null;
  return h('div', { class: 'trace-detail' }, h('div', { class: 'label', text: label }), h('pre', { text: String(text) }));
}

function stepView(step, index, segments, id) {
  const own = segments.filter((segment) => segment.step === index);
  const from = step.tool || !own.length ? number(step.at) : Math.min(...own.map((segment) => segment.from));
  const elapsed = step.tool ? number(step.ms) : own.reduce((sum, segment) => sum + segment.to - segment.from, 0);
  const isReply = reply(step);
  const failed = step.ok === false || !!step.error || step.stop === 'error';
  const label = step.tool ? words(step.summary, step.tool, 110) : isReply ? words(step.say, 'Model reply', 110) : `${words(step.approval, 'Approval', 90)} — ${step.allowed ? 'Allowed' : 'Declined'}`;
  const usage = isReply && step.usage ? ` · ${count(step.usage.input)} in · ${count(step.usage.output)} out` : '';
  return h(
    'details',
    { class: `trace-step${failed ? ' failed' : ''}`, id: `${id}-step-${index}` },
    h('summary', {}, h('span', { class: 'step-time', text: `${duration(from)} · ${duration(elapsed)}` }), h('span', { class: 'step-label', text: `${failed ? 'Failed — ' : ''}${label}${usage}` })),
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

export function traceView(trace) {
  const picture = timeline(trace);
  const id = `trace-${String(trace.id).replace(/[^a-z0-9_-]/gi, '-')}`;
  const stepViews = (trace.steps ?? []).map((step, index) => stepView(step, index, picture.segments, id));
  // Input tokens are reported apart from the ones read from or written to the cache; together they are what the model was sent.
  const sent = picture.totals.input + picture.totals.cacheRead + picture.totals.cacheWrite;
  const reuse = reusePercent(picture.totals);
  const timed = `Model ${seconds(picture.totals.model)} · Tools ${seconds(picture.totals.tool)} · Waiting for you ${seconds(picture.totals.wait)}${picture.totals.other >= 50 ? ` · Other ${seconds(picture.totals.other)}` : ''} · ${plural(picture.totals.modelCalls, 'model call')} · ${count(sent)} tokens in (${reuse}% reused), ${count(picture.totals.output)} out`;
  // A run with nothing recorded has no split to show.
  const legend = picture.totals.modelCalls || (trace.steps ?? []).length ? timed : `${seconds(trace.ms)} · no steps were recorded`;
  const empty = !picture.totals.modelCalls && !(trace.steps ?? []).length;
  const key = (kind, text) => h('span', { class: 'swatch' }, h('i', { class: `trace-segment ${kind}`, 'aria-hidden': 'true' }), text);
  const legendView = h(
    'div',
    { class: 'trace-legend' },
    empty
      ? h('div', { text: legend })
      : h(
          'div',
          { class: 'swatches' },
          key('model', `Model ${seconds(picture.totals.model)}`),
          key('tool', `Tools ${seconds(picture.totals.tool)}`),
          key('wait', `Waiting for you ${seconds(picture.totals.wait)}`),
          picture.totals.other >= 50 ? key('other', `Other ${seconds(picture.totals.other)}`) : null,
          picture.segments.some((segment) => segment.failed) ? key('tool failed', 'Failed') : null,
        ),
    empty ? null : h('div', { text: `${plural(picture.totals.modelCalls, 'model call')} · ${count(sent)} tokens in (${reuse}% reused), ${count(picture.totals.output)} out` }),
  );
  const bars = picture.segments.map((segment) => {
    const length = segment.to - segment.from;
    const description = `${segment.label} · ${duration(length)}${segment.failed ? ' · Failed' : ''}`;
    return h(segment.step == null ? 'span' : 'button', {
      ...(segment.step == null ? { tabindex: '0' } : { type: 'button' }),
      class: `trace-segment ${segment.kind}${segment.failed ? ' failed' : ''}`,
      style: `flex-basis:${trace.ms ? (length / trace.ms) * 100 : 100}%`,
      title: description,
      'aria-label': description,
      onclick: () => {
        const target = stepViews[segment.step];
        if (!target) return;
        target.open = true;
        target.scrollIntoView({ block: 'nearest' });
      },
    });
  });
  const copy = h('button', {
    type: 'button',
    class: 'ghost trace-copy',
    text: 'Copy',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(await exportTrace(trace));
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Copy failed';
      } finally {
        setTimeout(() => (copy.textContent = 'Copy'), 1500);
      }
    },
  });
  const save = h('button', { type: 'button', class: 'ghost', text: 'Download', onclick: async () => download(`harness203-trace-${trace.id}.json`, await exportTrace(trace), 'application/json') });
  const steps = (trace.steps ?? []).filter((step) => step?.tool).length; // the row counts tool steps, as it always has
  const result = trace.outcome === 'ok' ? (trace.failedSteps ? `finished, ${plural(trace.failedSteps, 'step')} failed` : 'finished') : trace.outcome === 'stopped' ? 'stopped' : 'failed';
  return h(
    'details',
    { class: `row trace ${trace.outcome === 'ok' && !trace.failedSteps ? 'ok' : 'bad'}` },
    h('summary', {}, h('div', { class: 'main' }, h('div', { class: 'title', text: trace.prompt || '(selection only)' }), h('div', { class: 'sub', text: `${when(trace.startedAt)} · ${trace.model?.model ?? 'no model'} · ${plural(steps, 'step')} · ${seconds(trace.ms)} · ${result}` }))),
    h(
      'div',
      { class: 'trace-body' },
      h('div', { class: 'trace-timeline', role: 'group', 'aria-label': `Run timeline. ${legend}` }, ...bars),
      legendView,
      h('div', { class: 'trace-actions' }, copy, save),
      h('div', { class: 'trace-facts' }, h('div', {}, h('b', { text: 'Asked: ' }), h('span', { text: trace.prompt || '(selection only)' })), h('div', {}, h('b', { text: 'Page: ' }), h('span', { text: [trace.page?.title, trace.page?.url].filter(Boolean).join(' — ') || 'No page' })), h('div', {}, h('b', { text: 'Model: ' }), h('span', { text: trace.model?.model ?? 'No model' })), h('div', {}, h('b', { text: 'When: ' }), h('span', { text: when(trace.startedAt) })), h('div', {}, h('b', { text: 'Outcome: ' }), h('span', { text: result }))),
      trace.error ? h('div', { class: 'trace-error', text: `Error: ${trace.error}` }) : null,
      h('div', { class: 'trace-steps' }, ...(stepViews.length ? stepViews : [h('p', { class: 'hint', text: 'No steps were recorded.' })])),
    ),
  );
}
