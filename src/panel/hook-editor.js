// Creates and edits hooks: one When, one Do. A test runs what is written here without saving it.
import { matchesStyle } from '../style-hooks.js';
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { $, h, icon, markdown } from './dom.js';
import { changeSkillHook, deliveryLabel, destinationPrint, hookDestination, requestsDelivery, hookBinding, hookSkillAvailable, isAttachableUrl, planBinding } from './grants.js';
import { deliver, deliveryText } from './hook-delivery.js';
import { ago, previousResults, clearRuns, hookRuns, outcomeText, resultText, spentText, whyText } from './hook-activity.js';
import { hookName, isOwn, namesOf, ownSkill, pageAddress, sources, suggests, triggers } from './hook-plan.js';
import { hookSkill, runHook } from './hook-run.js';
import { sayHookSaved } from './hook-row.js';
import { isScheduled, nextRun, OFTEN, oftenKey, oftenText, runsPerDay, scheduleText } from './schedule.js';
import { openDestinationForm } from './settings.js';
import { current, state } from './state.js';
import { currentTab, page } from './tab.js';
import { hostOf } from './urls.js';
import { showView } from './views.js';

const field = (name) => $('hook-' + name);
const IMPORT = ':file'; // no skill name has a colon

let base; // the rule being edited, the request being reviewed, or an empty one
let destination; // selected by the person, never by a chat draft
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
  destination = hookDestination(rule?.destination);
  live = !rule || rule.enabled || turnOn;
  guard = expected && !isScheduled(start) && { expected, tabId };
  chips = [...(start.skills ?? [])];
  showView('hooks');
  const title = rule ? 'Edit hook' : 'Create a hook';
  field('edit').dataset.title = title;
  field('edit').setAttribute('aria-label', title);
  // "both" is the stored form of a load with the path checkbox on.
  const either = !rule && !plan;
  field('when').replaceChildren(...Object.entries(sources).filter(([, events]) => either || events.some((event) => isScheduled({ event })) === isScheduled(start)).map(([label, events]) => h('optgroup', { label },
    ...events.filter((value) => value !== 'both').map((value) => h('option', { value, text: triggers[value] })))));
  field('when').value = start.event === 'both' ? 'page:load' : start.event;
  field('navigate').checked = start.event === 'both';
  field('more').open = field('skill-text').open = false;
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
  base = saved = guard = destination = null;
  field('edit').hidden = true;
  field('home').hidden = false;
}

// The rule as it is written now.
function written() {
  const text = button() ? '' : field('do').value.trim();
  const trigger = field('when').value;
  const event = trigger === 'page:load' && field('navigate').checked ? 'both' : trigger;
  const rule = { version: 2, origin: origin(), path: scheduled() ? '/' : base.path, event, source: event === 'skill:complete' ? field('source').value : '',
    action: button() ? 'suggest' : 'run', skills: [...chips] };
  if (!button() && requestsDelivery(skillsOn().find(s => s.name === chips[0]))) rule.destination = destination?.id || '';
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

function drawDestination(rule) {
  field('send').hidden = rule.destination === undefined;
  if (field('send').hidden) return;
  field('send-label').textContent = deliveryLabel;
  const options = state.destinations.filter(d => hookDestination(d.id));
  if (destination && !options.some(d => d.id === destination.id)) options.push(destination);
  field('destination').replaceChildren(h('option', { value: '', text: 'Choose a destination' }),
    ...options.map(d => h('option', { value: d.id, text: d.name })),
    h('option', { value: ':add', text: 'Add a destination…' }));
  field('destination').value = rule.destination;
  field('permission').hidden = !destination;
  if (destination) {
    const data = destination.format === 'rows' ? 'a row' : 'data with the page address and title';
    field('permission').textContent = 'This skill can send ' + data + ' to ' + hostOf(destination.url) + ' without asking again.';
  }
}

function draw() {
  const rule = written();
  const on = skillsOn();
  const timed = isScheduled(rule);
  drawDestination(rule);
  field('site').textContent = site();
  field('site').hidden = timed;
  field('event').textContent = field('when').value;
  field('also').hidden = field('when').value !== 'page:load';
  // Hidden URL/time fields must not prevent an unrelated visit hook from saving.
  field('page').disabled = !timed;
  field('at').disabled = !rule.days;
  field('source-row').hidden = rule.event !== 'skill:complete';
  field('schedule-row').hidden = !timed;
  field('at-row').hidden = !rule.days;
  field('chips').replaceChildren(...(button() ? chips : []).map((name) => h('span', { class: 'chip skill-chip' }, icon('skill', 'small'),
    h('span', { class: 'chip-label', text: skillTitle(name) }),
    h('button', { type: 'button', 'aria-label': 'Remove skill ' + skillTitle(name), onclick: () => {
      chips = chips.filter((c) => c !== name);
      edited();
      field('do').focus();
    } }, icon('x', 'small')))));
  field('do').hidden = button();
  field('do').rows = timed || chips.length ? 2 : 3;
  field('do').setAttribute('aria-label', chips.length ? 'Additional instructions (optional)' : 'Prompt');
  field('do').placeholder = chips.length ? 'Additional instructions (optional)' : timed ? 'Tell me when there is a new notice.' : 'Summarize the article in three bullet points.';
  const add = field('skill');
  const free = on.filter((s) => button() ? !chips.includes(s.name) : hookSkillAvailable(s) && s.name !== rule.source);
  const selected = !button() && chips[0];
  if (selected && !free.some(s => s.name === selected)) free.unshift({ name: selected });
  add.replaceChildren(h('option', { value: '', text: button() ? '+ Skill' : 'A prompt' }),
    h('optgroup', { label: 'Skills' }, ...free.map((s) => h('option', { value: s.name, text: skillTitle(s.name) }))),
    h('option', { value: IMPORT, text: 'Add a skill from a file…' }));
  add.value = selected || '';
  field('skill-text').hidden = !chips.length;
  field('skill-body').textContent = chips.map((name) => on.find((s) => s.name === name)?.body ?? '').join('\n\n');

  const model = current();
  const where = rule.path === '/' ? site() : site() + rule.path + ' and its subpages';
  const facts = timed ? [!problem(rule) ? scheduleText(rule) + '. ' + firstTime(rule) : 'On a schedule'] : [rule.source ? 'Each time ' + skillTitle(rule.source) + ' finishes on ' + where : rule.path === '/' ? 'Every page on ' + where : 'Only ' + where];
  if (!live) facts.unshift('This hook is off. Saving keeps it off.');
  const more = [];
  if (button()) facts.push('Shows a button in Chat. It runs only when you press it and send.', 'Showing it uses no model.');
  else if (timed) {
    facts.push('Uses your sign-in. Keep Chrome open and the computer awake.');
    if (model) facts.push('Uses your model ' + (rule.every ? 'up to ' + runsPerDay(rule) + ' times a day' : 'once each time') + '. Page text goes to ' + hostOf(model.baseUrl) + '.');
    more.push('Each check opens and closes a background tab. If no regular Chrome window is open, missed checks run once when you open one.', rule.destination ? 'Hooks keeps up to ten results, including the last successful send.' : 'The last ten results stay in Hooks. The toolbar shows a count when there is news.');
  } else {
    facts.push('Runs while Harness203 is open in this tab.');
    if (model) facts.push('Uses your model when it runs. Page text goes to ' + hostOf(model.baseUrl) + ' (' + model.modelId + ').');
    more.push('It can read the page and change its look. The answer appears in Chat.');
  }
  if (timed && model) more.push('Model · ' + model.modelId);
  const items = lines => lines.map((text) => h('li', { text }));
  field('facts').replaceChildren(...items(facts));
  field('more').hidden = !more.length;
  field('more').querySelector('ul').replaceChildren(...items(more));
  const wrong = problem(rule);
  const empty = button() ? !chips.length : rule.destination === '' || (!chips.length && !rule.instructions);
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
    state.busy && !tested ? 'Wait for the current task to finish or stop it in Chat.' : field('send').hidden ? 'Preview only.' : 'No data sent to your destination.';
}
export const hookBusy = () => base && drawTest();

function dropTest() {
  const old = tested;
  tested = null;
  old?.stop.abort();
  if (old?.run) undo(old);
  field('result').replaceChildren();
}
const undo = ({ run, tabId }) => page({ type: 'hook:undo', run }, { tabId }).catch(() => {});

const line = (ok, text) => h('li', { class: ok ? 'yes' : 'no' }, icon(ok ? 'check' : 'x', 'small'), h('span', { text }));

function showPreview(mine, context, body) {
  const host = hostOf(destination.url);
  const button = h('button', { type: 'button', class: 'link', text: 'Send this once' });
  const answer = h('span', { role: 'status' });
  button.onclick = async () => {
    if (tested !== mine || button.disabled) return;
    button.disabled = true;
    answer.textContent = 'Sending…';
    const result = await deliver({ ...context, signal: mine.stop.signal }, body);
    if (tested === mine) answer.textContent = deliveryText(result);
  };
  field('result').append(h('strong', { text: 'Would send to ' + destination.name + ' · ' + host }),
    h('details', { class: 'send-preview', ontoggle: (ev) => {
      if (ev.currentTarget.open) button.scrollIntoView({ block: 'nearest' });
    } }, h('summary', { text: 'See the data' }),
      h('pre', { id: 'hook-preview', text: JSON.stringify(JSON.parse(body), null, 2) })), button, answer);
}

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
    if (timed && url.split('#')[0] !== rule.page) checks.append(line(false, 'Testing the open tab. The scheduled page has a different address.'));
    rule.binding = await planBinding(rule, skillsOn(), destination ? [destination] : []);
    const earlier = timed ? await previousResults(url.split('#')[0] === rule.page ? saved?.id : null, rule.binding) : undefined;
    signal.throwIfAborted();
    const context = { rule: { ...rule, id: 'test' }, preview: true, skill, expected, tabId: tab.id, title: tab.title, signal, earlier };
    const result = await runHook(context);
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
    if (result.preview) showPreview(mine, context, result.preview);
    if (result.delivery) field('result').append(h('p', { text: deliveryText(result.delivery) }));
    field('result').append(h('p', { class: 'hint', text: spentText(result) }));
  } catch (error) {
    if (tested === mine) checks.append(line(false, error.message));
  } finally {
    if (tested === mine) {
      const result = field('result');
      const tall = result.offsetHeight > $('hooks-view').clientHeight - 150;
      (tall ? field('test') : field('create')).scrollIntoView({ block: tall ? 'start' : 'nearest' });
    }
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
    entry.delivery && h('span', { text: deliveryText(entry.delivery) }),
    whyText(entry) && h('span', { text: whyText(entry) }),
    entry.outcome !== 'skipped' && h('span', { text: spentText(entry) }))));
  field('kept').textContent = !isScheduled(rule) ? 'The last ten runs, kept on this device. No addresses or page text.' :
    rule.destination ? 'Up to ten checks, including the last successful send, kept on this device.' :
      'The last ten checks and what they found, kept on this device.';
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
    if (rule.destination && (!destination || await destinationPrint(destination) !== await destinationPrint(hookDestination(rule.destination))))
      throw new Error('The destination changed. Choose it again.');
    rule.binding = await planBinding(rule, skillsOn(), destination ? [destination] : []);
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
  field('navigate').onchange = field('when').onchange = field('source').onchange = field('do').oninput = field('page').oninput = field('often').onchange = field('at').oninput = edited;
  field('destination').onchange = () => {
    const input = field('destination');
    if (input.value === ':add') {
      input.value = destination?.id || '';
      const draft = base;
      showView('settings');
      $('destinations-group').open = true;
      openDestinationForm(null, (added) => {
        if (!base || base !== draft) return;
        if (added) destination = added;
        showView('hooks');
        edited();
        input.focus();
      });
      return;
    }
    destination = hookDestination(input.value);
    edited();
  };
  field('skill').onchange = () => {
    const { value } = field('skill');
    if (value === IMPORT) {
      // Reuse the normal review. Importing a skill never turns on a hook.
      field('skill').value = button() ? '' : chips[0] || '';
      showView('skills');
      return $('agentskill-add').click();
    }
    destination = null;
    if (button()) chips.push(value);
    else chips = value ? [value] : [];
    field('skill-text').open = false;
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
  const selected = destination;
  if (selected && await destinationPrint(selected) !== await destinationPrint(hookDestination(selected.id)) && selected === destination) {
    destination = null;
    dropTest();
  }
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
