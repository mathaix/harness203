// Traces: a record of each run, kept on this device so that failures can be
// studied and the harness improved. A trace holds what was asked, each step
// and what came back, errors and timing. It never holds a key or a token.

import { uid } from '../lib.js';
import { keptList } from './store.js';

// 50 traces, or 3 million characters together, to stay well inside extension storage.
const kept = keptList('traces', 50, 3_000_000);
const listeners = new Set();
const phases = new WeakMap();
const cut = (s, n) => {
  s = typeof s === 'string' ? s : JSON.stringify(s ?? null);
  return s.length > n ? s.slice(0, n) + `… (${s.length - n} more characters)` : s;
};

// Trace observers are display-only. A broken view must never interrupt the run it watches.
const tell = (trace, event) => {
  for (const listener of listeners) {
    try {
      listener(trace, event);
    } catch {}
  }
};
const keptListeners = new Set();
export const subscribeKept = (listener) => (keptListeners.add(listener), () => keptListeners.delete(listener));
// One read per change, however many replies are listening. They get the ids that are kept.
const keptChanged = async () => {
  if (!keptListeners.size) return;
  const ids = (await loadTraces().catch(() => [])).map((kept) => kept.id);
  for (const listener of keptListeners) {
    try {
      listener(ids);
    } catch {}
  }
};
export const subscribeTraces = (listener) => (listeners.add(listener), () => listeners.delete(listener));
export const tracePhase = (trace, phase) => {
  if (!trace) return;
  phases.set(trace, { at: since(trace), ...phase });
  tell(trace, 'phase');
};
export const currentTracePhase = (trace) => phases.get(trace);

export function beginTrace(fields) {
  const trace = {
    id: uid(),
    harness: chrome.runtime.getManifest().version,
    startedAt: new Date().toISOString(),
    ...fields,
    prompt: cut(fields.prompt ?? '', 4000),
    steps: [],
  };
  phases.set(trace, { kind: 'model', label: 'Model is thinking', at: 0 });
  tell(trace, 'begin');
  return trace;
}

const since = (trace) => Date.now() - Date.parse(trace.startedAt);

// A step is one of: { tool, args }, { say, stop, usage, error }, { approval, allowed, choice }.
// choice says how far an allowed approval reaches: once, chat, always, or site.
export function traceStep(trace, step) {
  const s = { at: since(trace), ...step };
  if ('args' in s) s.args = cut(s.args, 2000);
  if ('say' in s) s.say = cut(s.say, 4000);
  if (s.error) s.error = cut(s.error, 2000);
  trace.steps.push(s);
  tell(trace, 'step');
  return s;
}

export function traceResult(trace, id, { ok, output, summary }) {
  const s = trace.steps.find((x) => x.id === id);
  if (!s) return;
  s.ms = since(trace) - s.at;
  s.ok = ok;
  s.output = cut(output, 4000);
  if (summary) s.summary = summary;
  tell(trace, 'result');
}

// Close a trace and, when recording is on, store it.
export function endTrace(trace, error, save = true) {
  trace.ms = since(trace);
  if (error) trace.error = cut(String(error), 2000);
  const stops = trace.steps.map((s) => s.stop);
  trace.outcome = trace.error || stops.includes('error') || trace.steps.some(s => s.error) ? 'error' : stops.includes('aborted') ? 'stopped' : 'ok';
  trace.failedSteps = trace.steps.filter((s) => (s.ok === false && !/declined this action/i.test(String(s.output))) || !!s.error || s.stop === 'error').length;
  phases.delete(trace);
  tell(trace, 'end');
  return (save ? kept.add(trace) : Promise.resolve()).then((result) => (keptChanged(), result));
}

export const loadTraces = kept.load;

// Feedback: what the user says about a chat, kept beside the traces and downloaded with
// them. `about` ties it to the run it is about: { traceId, page }.
const feedback = keptList('feedback', 200, 300_000);
export const addFeedback = (text, about) => feedback.add({ id: uid(), at: new Date().toISOString(), harness: chrome.runtime.getManifest().version, text: cut(String(text), 4000), ...about });
const loadFeedback = feedback.load;

export const clearTraces = () => Promise.all([kept.clear(), feedback.clear()]).then((result) => (keptChanged(), result));

export async function exportTraces() {
  const traces = await loadTraces();
  return JSON.stringify({ app: 'harness203', version: chrome.runtime.getManifest().version, exportedAt: new Date().toISOString(), count: traces.length, traces, feedback: await loadFeedback() }, null, 2);
}

export async function exportTrace(trace) {
  const notes = (await loadFeedback()).filter((note) => note.traceId === trace.id);
  return JSON.stringify({ ...trace, feedback: notes }, null, 2);
}
