// Creates and edits hooks: one When, one Do. A test runs what is written here without saving it.
import { matchesStyle } from '../style-hooks.js';
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h, icon, markdown } from './dom.js';
import { changeSkillHook, hookBinding, hookSkillAvailable, isAttachableUrl, planBinding } from './grants.js';
import { ago, clearRuns, hookRuns, outcomeText, resultText, spentText, whyText } from './hook-activity.js';
import { hookName, isOwn, namesOf, ownSkill, pageAddress, sources, suggests, triggers } from './hook-plan.js';
import { hookSkill, runHook } from './hook-run.js';
import { sayHookSaved } from './hook-row.js';
import { isScheduled, nextRun, OFTEN, oftenKey, oftenText, runsPerDay, scheduleText } from './schedule.js';
import { current, state } from './state.js';
import { currentTab, page } from './tab.js';
import { hostOf } from './urls.js';
import { showView } from './views.js';

const field = (name) => $('hook-' + name);
const IMPORT = ':file'; // no skill name has a colon

let base; // the rule being edited, the request being reviewed, or an empty one
let saved; // the stored rule when editing
let live; // whether it can run once saved
let guard; // the page a Chat request was made on
let chips = [];
let prints = new Map();
let tested; // what a test left on the page, to take away again
let setBusy;

const button = () => base.action === 'suggest';
const scheduled = () => isScheduled({ event: field('when').value });
// A new scheduled hook belongs to the site of the page it opens.
const origin = () => {
  if (!scheduled()) return base.origin;
  try {
    return pageAddress(field('page').value.trim()).origin;
  } catch {
    return '';
  }
};
const site = () => origin().startsWith('https:') ? hostOf(origin()) : origin();

const upgraded = (rule) => ({ origin: rule.origin, path: rule.path, page: rule.page, every: rule.every, at: rule.at, days: rule.days, event: rule.event === 'suggest' ? 'both' : rule.event,
  source: rule.source ?? '', action: suggests(rule) ? 'suggest' : 'run', skills: [...namesOf(rule)], name: rule.name, instructions: rule.instructions });

// What takes part must still be what was shown when the editor opened.
const PROMPT = ownSkill({ name: 'Prompt', instructions: 'Prompt' });
const printsNow = async () => new Map(await Promise.all([PROMPT, ...skillsOn()].map(async (skill) => [skill === PROMPT ? '' : skill.name,
  { suggest: await hookBinding(skill, 'suggest'), run: await hookBinding(skill, 'page:load') }])));
// A skill that another hook waits for is only named, never run by this one.
const parts = (rule) => [...rule.skills.map((name) => [name, rule.action]), ...(rule.source ? [[rule.source, 'suggest']] : []),
  ...(isOwn(rule) ? [['', 'run']] : [])];

export async function openHook({ rule, plan, expected, tabId, turnOn = false } = {}) {
  dropTest();
  let start = rule ? upgraded(rule) : plan;
  if (!start) {
    const tab = await currentTab();
    if (!isAttachableUrl(tab?.url)) throw new Error('Open a web page to make a hook for it.');
    start = { origin: new URL(tab.url).origin, path: '/', event: 'both', source: '', action: 'run', skills: [], page: pageAddress(tab.url).href };
  }
  prints = await printsNow();
  base = start;
  saved = rule;
  live = !rule || rule.enabled || turnOn;
  guard = expected && !isScheduled(start) && { expected, tabId };
  chips = [...(start.skills ?? [])];
  showView('hooks');
  const title = rule ? 'Edit hook' : 'Create a hook';
  field('edit').dataset.title = title;
  field('edit').setAttribute('aria-label', title);
  // Only a saved or requested hook can already be limited to loads. Only a new one can still move to or from a schedule.
  const either = !rule && !plan;
  field('when').replaceChildren(...Object.entries(sources).filter(([, events]) => either || events.some((event) => isScheduled({ event })) === isScheduled(start)).map(([label, events]) => h('optgroup', { label },
    ...events.filter((value) => value !== 'page:load' || start.event === value).map((value) => h('option', { value, text: triggers[value] })))));
  field('when').value = start.event;
  field('page').value = start.page ?? '';
  field('often').value = isScheduled(start) ? oftenKey(start) : '60';
  field('at').value = start.at ?? '09:00';
  drawSources();
  if (start.source) field('source').value = start.source;
  field('do').value = start.instructions ?? '';
  field('create').textContent = !rule ? 'Create hook' : live && !rule.enabled ? 'Save and turn on' : 'Save changes';
  field('delete').hidden = !rule;
  field('error').textContent = '';
  draw();
  drawActivity();
  field('home').hidden = true;
  field('edit').hidden = false;
  $('hooks-view').scrollTop = 0;
  (rule || plan ? field('when') : field('do')).focus({ preventScroll: true });
}

const drawSources = () => field('source').replaceChildren(...skillsOn().map((s) => h('option', { value: s.name, text: skillTitle(s.name) })));

export function closeHook() {
  dropTest();
  base = saved = guard = null;
  field('edit').hidden = true;
  field('home').hidden = false;
}

// The rule as it is written now.
function written() {
  const text = button() ? '' : field('do').value.trim();
  const event = field('when').value;
  const rule = { version: 2, origin: origin(), path: scheduled() ? '/' : base.path, event, source: event === 'skill:complete' ? field('source').value : '',
    action: button() ? 'suggest' : 'run', skills: [...chips] };
  if (text) rule.instructions = text;
  if (scheduled()) {
    const often = OFTEN.get(field('often').value);
    Object.assign(rule, { page: rule.origin && pageAddress(field('page').value.trim()).href }, often, often.days && { at: field('at').value });
  }
  if (text && !chips.length) rule.name = text === base.instructions && base.name ? base.name : hookName(text.split('\n')[0]);
  return rule;
}

function problem(rule) {
  if (!button() && !current()) return 'Connect a model in Settings to run this.';
  const on = skillsOn();
  const gone = rule.skills.find((name) => !on.some((s) => s.name === name && (button() || hookSkillAvailable(s))));
  if (gone) return skillTitle(gone) + ' is not available. Turn it on in Skills, or remove it here.';
  if (rule.source && rule.skills.includes(rule.source)) return 'Choose a different skill to run after ' + skillTitle(rule.source) + '.';
  if (rule.event === 'skill:complete' && !rule.source) return 'Choose the skill to wait for.';
  if (isScheduled(rule) && !rule.origin) return 'Enter the address of a web page, starting with https://.';
  if (isScheduled(rule) && saved && rule.origin !== saved.origin) return 'To check another site, make a new hook.';
  if (isScheduled(rule) && rule.days && !rule.at) return 'Choose a time.';
  return '';
}

function draw() {
  const rule = written();
  const on = skillsOn();
  const timed = isScheduled(rule);
  field('site').textContent = site();
  field('source-row').hidden = rule.event !== 'skill:complete';
  field('schedule-row').hidden = !timed;
  field('at-row').hidden = !rule.days;
  field('chips').replaceChildren(...chips.map((name) => h('span', { class: 'chip skill-chip' }, icon('skill', 'small'),
    h('span', { class: 'chip-label', text: skillTitle(name) }),
    h('button', { type: 'button', 'aria-label': 'Remove skill ' + skillTitle(name), onclick: () => {
      chips = chips.filter((c) => c !== name);
      edited();
      field('do').focus();
    } }, icon('x', 'small')))));
  field('do').hidden = button();
  field('do').placeholder = chips.length ? 'Additional instructions (optional)' : timed ? 'Tell me when there is a new notice.' : 'Summarize the article in three bullet points.';
  const add = field('skill');
  const free = on.filter((s) => !chips.includes(s.name) && s.name !== rule.source && (button() || hookSkillAvailable(s)));
  add.hidden = !button() && chips.length > 0; // one skill runs by itself
  add.replaceChildren(h('option', { value: '', text: '+ Skill' }), ...free.map((s) => h('option', { value: s.name, text: skillTitle(s.name) })),
    h('option', { value: IMPORT, text: 'Add a skill from a file…' }));
  add.value = '';
  field('skill-text').hidden = !chips.length;
  field('skill-body').textContent = chips.map((name) => on.find((s) => s.name === name)?.body ?? '').join('\n\n');

  const model = current();
  const where = rule.path === '/' ? site() : site() + rule.path + ' and its subpages';
  const facts = timed ? [!problem(rule) ? scheduleText(rule) + '. ' + firstTime(rule) : 'On a schedule'] : [rule.source ? 'Each time ' + skillTitle(rule.source) + ' finishes on ' + where : rule.path === '/' ? 'Every page on ' + where : 'Only ' + where];
  if (!live) facts.unshift('This hook is off. Saving keeps it off.');
  if (button()) facts.push('Shows a button in Chat. It runs only when you press it and send.', 'Showing it uses no model.');
  else if (timed) {
    facts.push('Opens the page in a background tab, reads it and closes the tab. The panel can be closed. Chrome must be open and the computer awake.',
      'The page opens with your own sign-in to that site.');
    if (model) facts.push('Uses your model ' + (rule.every ? 'up to ' + runsPerDay(rule) + ' times a day' : 'once each time') + '. Page text goes to ' + hostOf(model.baseUrl) + ' (' + model.modelId + ').');
    facts.push('It can only read the page. The last ten results stay in Hooks, and the toolbar button shows a number when there is news.');
  } else {
    facts.push('Runs while Harness203 is open in this tab.');
    if (model) facts.push('Uses your model when it runs. Page text goes to ' + hostOf(model.baseUrl) + ' (' + model.modelId + ').');
    facts.push('It can read the page and change its look, nothing else. The answer appears in Chat.');
  }
  field('facts').replaceChildren(...facts.map((text) => h('li', { text })));
  const wrong = problem(rule);
  const empty = button() ? !chips.length : !chips.length && !rule.instructions;
  field('problem').textContent = wrong;
  field('create').disabled = !!wrong || empty;
  field('test-row').hidden = button();
  drawTest(!!wrong || empty);
}

const firstTime = (rule) => rule.every ? 'The first check starts within a minute of saving.' :
  'Next on ' + new Date(nextRun(rule, Date.now())).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) + '.';

// Any change makes an earlier test say something about a hook that is no longer there.
function edited() {
  dropTest();
  field('error').textContent = '';
  draw();
}

// ── Test on this page ──

function drawTest(blocked = field('create').disabled) {
  const running = !!tested?.running;
  field('test').textContent = running ? 'Stop' : 'Test on this page';
  field('test').disabled = !running && (blocked || state.busy);
  field('test-cost').textContent = running ? 'Testing…' :
    state.busy && !tested ? 'Wait for the current task to finish or stop it in Chat.' : 'Uses your model. Saves nothing.';
}
export const hookBusy = () => base && drawTest();

function dropTest() {
  const old = tested;
  tested = null;
  if (old?.running) old.stop.abort();
  if (old?.run) undo(old);
  field('result').replaceChildren();
}
const undo = ({ run, tabId }) => page({ type: 'hook:undo', run }, { tabId }).catch(() => {});

const line = (ok, text) => h('li', { class: ok ? 'yes' : 'no' }, icon(ok ? 'check' : 'x', 'small'), h('span', { text }));

async function test(anyway = false) {
  if (tested?.running) return tested.stop.abort();
  if (state.busy) return;
  dropTest();
  const rule = written();
  const checks = h('ul', { class: 'hook-checks' });
  const mine = tested = { running: true, stop: new AbortController() };
  setBusy(true);
  // Stop in Chat and Stop here end the same run.
  const { signal } = state.runController;
  const { stop } = mine;
  stop.signal.addEventListener('abort', () => state.runController?.signal === signal && state.runController.abort(), { once: true });
  drawTest();
  field('result').replaceChildren(checks);
  try {
    const tab = await currentTab();
    if (!isAttachableUrl(tab?.url) || new URL(tab.url).origin !== rule.origin) throw new Error('Open a page on ' + site() + ' to test this.');
    const { expected: { documentId, url } } = await page({ type: 'styles:draft' }, { tabId: tab.id });
    const expected = { documentId, url };
    mine.tabId = tab.id;
    checks.append(line(true, rule.source ? skillTitle(rule.source) + ' finished (taken as done)' : 'Page is open'));
    if (rule.path !== '/') {
      const fits = matchesStyle(rule, url);
      checks.append(line(fits, fits ? 'Address matches ' + rule.path : 'Address is not under ' + rule.path));
      if (!fits && !anyway) {
        field('result').append(h('button', { type: 'button', class: 'link', text: 'Run it anyway', onclick: () => test(true) }));
        return;
      }
    }
    const skill = hookSkill(rule, skillsOn());
    const timed = isScheduled(rule);
    if (timed && url !== rule.page) checks.append(line(true, 'Used the page you have open, not the address above'));
    const result = await runHook({ rule: { ...rule, id: 'test' }, skill, expected, tabId: tab.id, signal, ...(timed && { earlier: [] }) });
    mine.run = result.run;
    if (tested !== mine) return undo(mine); // closed or changed while it ran
    if (result.outcome !== 'ok') undo(mine); // half a change shows nothing useful
    const did = isOwn(rule) ? 'your prompt' : skillTitle(skill.name);
    checks.append(line(result.outcome === 'ok', { ok: 'Ran ' + did, stopped: 'Stopped' }[result.outcome] ?? whyText(result)));
    if (result.failure && result.reason === 'work') field('result').append(h('p', { class: 'hint', text: result.failure }));
    if (result.report) {
      field('result').append(h('div', { class: 'hook-answer', text: resultText({ value: result.report.value, said: result.report.message }) }),
        h('p', { class: 'hint', text: result.report.alert ? 'This would show as news.' : 'This would be kept without a number on the toolbar button.' }));
    } else if (result.text) {
      const answer = h('div', { class: 'hook-answer' });
      markdown(result.text, answer);
      field('result').append(answer);
    }
    field('result').append(h('p', { class: 'hint', text: spentText(result) }));
  } catch (error) {
    if (tested === mine) checks.append(line(false, error.message));
  } finally {
    mine.running = false;
    setBusy(false);
  }
}

// ── Activity ──

export async function drawActivity() {
  const box = field('activity');
  const rule = saved;
  box.hidden = !rule || suggests(rule);
  if (box.hidden) return;
  const runs = await hookRuns(rule.id);
  if (saved !== rule) return;
  field('runs').replaceChildren(...runs.map((entry) => h('li', {},
    h('strong', { text: outcomeText(entry) + ' ' + ago(entry.at) }),
    entry.said && h('span', { class: 'hook-news', text: resultText(entry) }),
    whyText(entry) && h('span', { text: whyText(entry) }),
    entry.outcome !== 'skipped' && h('span', { text: spentText(entry) }))));
  field('kept').textContent = isScheduled(rule) ? 'The last ten checks and what they found, kept on this device.' : 'The last ten runs, kept on this device. No addresses or page text.';
  field('no-runs').hidden = runs.length > 0;
  field('clear').hidden = !runs.length;
}

async function save() {
  const rule = written();
  field('create').disabled = true;
  try {
    if (guard) {
      if ((await currentTab()).id !== guard.tabId) throw new Error('Return to the tab where you asked for this hook.');
      await page({ type: 'ping', expected: guard.expected }, { tabId: guard.tabId });
    }
    const news = lookAgain(await printsNow());
    if (news) throw new Error(news);
    rule.binding = await planBinding(rule, skillsOn());
    await changeSkillHook(saved, live ? { ...rule, enabled: true } : rule);
    closeHook();
    sayHookSaved(!live ? 'off' : isScheduled(rule) ? 'schedule' : rule.source ? 'after' : rule.action);
  } catch (error) {
    field('error').textContent = error.message;
    field('create').disabled = false;
  }
}

export function wireHookEditor(busy) {
  setBusy = busy;
  field('often').replaceChildren(...[['Repeat', (o) => o.every], ['At a time', (o) => o.days]].map(([label, fits]) => h('optgroup', { label },
    ...[...OFTEN].filter(([, o]) => fits(o)).map(([value, o]) => h('option', { value, text: oftenText(o) })))));
  field('when').onchange = field('source').onchange = field('do').oninput = field('page').oninput = field('often').onchange = field('at').oninput = edited;
  field('skill').onchange = () => {
    const { value } = field('skill');
    if (value === IMPORT) {
      // Reuse the normal review. Importing a skill never turns on a hook.
      field('skill').value = '';
      showView('skills');
      return $('agentskill-add').click();
    }
    chips.push(value);
    edited();
    if (!button()) field('do').focus();
  };
  field('test').onclick = () => test();
  field('cancel').onclick = closeHook;
  field('clear').onclick = () => clearRuns(saved.id).then(drawActivity);
  field('delete').onclick = async () => {
    try {
      const { id } = saved;
      await changeSkillHook(saved, null);
      await clearRuns(id);
      closeHook();
    } catch (error) {
      field('error').textContent = error.message;
    }
  };
  field('edit').onsubmit = (event) => {
    event.preventDefault();
    if (!field('create').disabled) save();
  };
  // A draft waits while the person looks elsewhere. A test and what it did to the page do not.
  $('hooks-view').addEventListener('viewleave', dropTest);
  window.addEventListener('pagehide', dropTest);
}

// Skills or the model changed while the editor is open.
export async function hookPartsChanged() {
  if (!base) return;
  const now = await printsNow();
  if (!base) return;
  // Keep the skill waited for. If it is gone, ask again and never fall back to another.
  const { value } = field('source');
  drawSources();
  field('source').value = value;
  const news = lookAgain(now);
  if (news) field('error').textContent = news;
}

// Show the hook as it would run now, and say what is new in it. The next save is for what is on screen.
function lookAgain(now) {
  const differs = ([name, as]) => prints.get(name)?.[as] !== now.get(name)?.[as];
  const [first] = parts(written()).filter(differs);
  const model = differs(['', 'run']);
  prints = now;
  edited();
  if (!first || field('problem').textContent) return '';
  return model ? 'The model is now ' + current()?.modelId + '. Check this hook, then save it.' :
    skillTitle(first[0]) + ' has changed. Read what it does, then save.';
}
