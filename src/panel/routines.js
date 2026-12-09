// Routines: a series of steps the user showed once, saved to be run again.
// routine = { id, name, description, steps: [sentence], recorded: [raw step],
//           site, startUrl, createdAt }.
// "steps" is what the user reads and edits. "recorded" keeps the detail of what
// was done (which element, by selector), as a hint for the model when it runs.

import { uid } from '../lib.js';
import { read, store } from './store.js';

const loadRoutines = () => read('routines', []);

export async function saveRoutine(routine) {
  const routines = await loadRoutines();
  const at = routines.findIndex((s) => s.id === routine.id);
  if (at >= 0) routines[at] = routine;
  else routines.push(routine);
  await store.set({ routines });
}

export async function removeRoutine(id) {
  await store.set({ routines: (await loadRoutines()).filter((s) => s.id !== id) });
}

// One recorded step as a plain sentence.
export function sentence(step) {
  if (step.do === 'click') return `Click ${step.what}.`;
  if (step.do === 'choose') return `Choose “${step.text}” in ${step.what}.`;
  if (step.do === 'type') return step.secret ? `Type a private value into ${step.what}. It was not recorded, so ask the user for it.` : `Type “${step.text}” into ${step.what}.`;
  if (step.do === 'enter') return `Press Enter in ${step.what}.`;
  if (step.do === 'arrive') return `The page changes to “${step.title || step.url}”.`;
  return '';
}

export const sentences = (recorded) => recorded.map(sentence).filter(Boolean);

// The blanks in a routine's steps, such as <search term>. Each is asked for when the routine runs.
export const blanksOf = (routine) => [...new Set(routine.steps.flatMap((s) => [...s.matchAll(/<([^<>\n]{1,40})>/g)].map((m) => m[1].trim())))];

// A step written the way the recorder writes it can be carried out directly, with no model:
//   Click the button “Buy now”.      Type “pears” into the field “Search”.
//   Type <search term> into the field “Search”.      Choose “Large” in the menu “Size”.
//   Press Enter in the field “Search”.
// Returns null for a step in any other wording; the model carries those out.
export function parseStep(line) {
  const s = String(line).trim().replace(/\.$/, '');
  const VALUE = '(?:“([^”]*)”|<([^<>]{1,40})>)';
  let m;
  let step;
  if (/^The page changes to /i.test(s)) return { do: 'arrive' };
  if ((m = s.match(new RegExp(`^Type ${VALUE} into (.+)$`, 'i')))) step = { do: 'type', text: m[1], blank: m[2]?.trim(), what: m[3] };
  else if ((m = s.match(new RegExp(`^Choose ${VALUE} in (.+)$`, 'i')))) step = { do: 'choose', text: m[1], blank: m[2]?.trim(), what: m[3] };
  else if ((m = s.match(/^Press Enter in (.+)$/i))) step = { do: 'enter', what: m[1] };
  else if ((m = s.match(/^Click (?:on )?(.+)$/i))) step = { do: 'click', what: m[1] };
  else return null;
  // What is acted on must read as the recorder wrote it: the button “Buy now”.
  const w = step.what.match(/^(?:the|an?) ([a-z ]+?)(?: “([^”]*)”)?$/i);
  return w ? { ...step, kind: w[1].toLowerCase(), saying: w[2] ?? '' } : null;
}

// What to offer for each blank when a run starts: what was used last time, or what was typed in the recording.
export function blankDefaults(routine) {
  const out = {};
  for (const line of routine.steps) {
    const step = parseStep(line);
    if (!step?.blank || step.blank in out) continue;
    out[step.blank] = routine.last?.[step.blank] ?? (routine.recorded ?? []).find((r) => r.what === step.what && typeof r.text === 'string')?.text ?? '';
  }
  for (const b of blanksOf(routine)) out[b] ??= routine.last?.[b] ?? '';
  return out;
}

// A routine as a file to give to someone else. Values typed on earlier runs stay behind.
export function exportRoutine(routine) {
  const { name, description, steps, recorded, site, startUrl, startTitle } = routine;
  return JSON.stringify({ harness203: 'routine', version: 1, routine: { name, description, steps, recorded: (recorded ?? []).filter((r) => !r.secret), site, startUrl, startTitle } }, null, 2);
}

// Read a routine file. Everything in it is someone else's text, so it is cut to size and checked.
export function importRoutine(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('That file is not a harness203 routine.');
  }
  const s = file?.harness203 === 'routine' ? file.routine : file?.harness203 === 'skill' ? file.skill : null; // 'skill' is what older files say
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  const steps = (Array.isArray(s?.steps) ? s.steps : []).map((x) => str(x, 400)).filter(Boolean).slice(0, 60);
  if (!steps.length) throw new Error('That file is not a harness203 routine.');
  const web = (u) => (/^https?:\/\//.test(String(u ?? '')) ? str(u, 2000) : '');
  const recorded = (Array.isArray(s.recorded) ? s.recorded : [])
    .filter((r) => r && ['click', 'type', 'choose', 'enter', 'arrive'].includes(r.do))
    .slice(0, 100)
    .map((r) => ({ do: r.do, what: str(r.what, 120), selector: str(r.selector, 500), ...(typeof r.text === 'string' ? { text: str(r.text, 500) } : {}), ...(r.do === 'arrive' ? { url: web(r.url), title: str(r.title, 200) } : {}) }));
  let site = '';
  try {
    site = web(s.startUrl) ? new URL(s.startUrl).origin : '';
  } catch {}
  return { id: uid(), name: str(s.name, 60) || 'Imported routine', description: str(s.description, 300), steps, recorded, site, startUrl: web(s.startUrl), startTitle: str(s.startTitle, 200), createdAt: Date.now(), imported: true };
}

// What the model is given when the user runs a routine. `done` steps were already
// carried out directly; `values` are what the user gave for the blanks.
export function routineBlock(routine, { done = 0, values = {} } = {}) {
  const hints = (routine.recorded ?? []).filter((r) => r.selector).map((r) => `- ${sentence(r)} [${r.selector}]`);
  const given = Object.entries(values).filter(([, v]) => v !== '');
  return [
    `[Routine] The user asked you to run their saved routine “${routine.name}”.${routine.description ? ' ' + routine.description : ''}`,
    'Steps:',
    ...routine.steps.map((s, i) => `${i + 1}. ${s}`),
    ...(given.length ? ['Values the user gave for the blanks:', ...given.map(([k, v]) => `- <${k}> is “${v}”`)] : []),
    ...(done ? [`Steps 1 to ${done} have already been carried out on the page. Read the page, then continue from step ${done + 1}. Do not repeat the earlier steps.`] : []),
    ...(hints.length ? ['How it was done when recorded. The page may have changed since, so treat the selectors as hints:', ...hints] : []),
    '[End of routine]',
  ].join('\n');
}

// Read the model's draft of a routine: JSON with name, description and steps.
export function parseDraft(text) {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to <= from) throw new Error('The model did not return a routine.');
  const d = JSON.parse(text.slice(from, to + 1));
  const steps = (Array.isArray(d.steps) ? d.steps : []).map((s) => String(s).trim()).filter(Boolean);
  if (!steps.length) throw new Error('The model returned no steps.');
  return { name: String(d.name ?? '').trim().slice(0, 60), description: String(d.description ?? '').trim().slice(0, 300), steps };
}
