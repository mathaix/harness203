// Creates and edits hooks: one When, one Do. A test runs what is written here without saving it.
import { localStyle } from './skill-style.js';
import { matchesStyle } from '../style-hooks.js';
import { skillsOn } from './agentskills-ui.js';
import { skillTitle } from './agentskills.js';
import { clip } from '../lib.js';
import { stepFor } from './chat.js';
import { composing, $, h, icon, markdown } from './dom.js';
import { textOf } from './engine.js';
import { changeSkillHook, validSkillHook, deliveryLabel, hookSites, newCapabilities, readsOnly, destinationPrint, hookDestination, requestsDelivery, hookBinding, hookSkillAvailable, isAttachableUrl, planBinding } from './grants.js';
import { deliver, deliveryText } from './hook-delivery.js';
import { confirmDelivery, forgetDeleted, unconfirmed } from './hook-delivery-journal.js';
import { ago, previousResults, clearRuns, hookRuns, outcomeText, spentText, whyText } from './hook-activity.js';
import { calls, hookName, isOwn, visitSkill, namesOf, needsModel, onPage, ownSkill, pageAddress, sources, suggests, triggers } from './hook-plan.js';
import { hookSkill, repliesFor, runHook } from './hook-run.js';
import { reading, rowsCard, sayHookSaved } from './hook-row.js';
import { isScheduled, nextRun, OFTEN, oftenKey, oftenText, runsPerDay, scheduleText } from './schedule.js';
import { openDestinationForm } from './settings.js';
import { current, state } from './state.js';
import { currentTab, page, navigateTab } from './tab.js';
import { tameTabText } from './tame.js';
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
let tool; // called by itself, in place of a skill or a prompt
let script; // how a prompt is done here, built by a test
let scriptFor; // the words it was built from
// Only reuse a named skill's tested steps within the exact scope and skill revision shown.
const scriptKey = rule => JSON.stringify([rule.instructions?.trim() || '', rule.page, rule.event, ...(rule.skills?.length ?
  [rule.skills, rule.origin, rule.path, prints.get(rule.skills[0])?.run] : [])]);
let went; // where the last test left the tab, and where it had started
let talk = []; // what happened in the tests of this prompt, for the next one to learn from
let talkFor; // the prompt those tests were of
let told = []; // what the person answered and asked for, kept apart from anything a page wrote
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
  source: rule.source ?? '', action: suggests(rule) ? 'suggest' : 'run', skills: [...namesOf(rule)], tool: rule.tool, name: rule.name, instructions: rule.instructions, script: rule.script });

// What takes part must still be what was shown when the editor opened.
const PROMPT = ownSkill({ name: 'Prompt', instructions: 'Prompt' });
const printsNow = async () => new Map(await Promise.all([PROMPT, ...skillsOn()].map(async (skill) => [skill === PROMPT ? '' : skill.name,
  { suggest: await hookBinding(skill, 'suggest'), run: await hookBinding(skill, 'page:load') }])));
// A skill that another hook waits for is only named, never run by this one.
const parts = (rule) => [...rule.skills.map((name) => [name, rule.localStyle ? 'suggest' : rule.action]), ...(rule.source ? [[rule.source, 'suggest']] : []),
  ...(isOwn(rule) && !rule.localStyle ? [['', 'run']] : [])];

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
  tool = start.tool;
  script = rule?.script && await validSkillHook(rule, skillsOn(), state.destinations) ? rule.script : undefined;
  scriptFor = scriptKey(start);
  went = null;
  talk = [];
  told = [];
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
  field('create').textContent = !rule ? 'Create hook' : live && !rule.enabled ? 'Save and resume' : 'Save changes';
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
  const text = button() || tool ? '' : field('do').value.trim();
  const trigger = field('when').value;
  const event = trigger === 'page:load' && field('navigate').checked ? 'both' : trigger;
  const rule = { version: 3, origin: origin(), path: scheduled() ? '/' : base.path, event, source: event === 'skill:complete' ? field('source').value : '',
    action: button() ? 'suggest' : 'run', skills: [...chips] };
  if (!button() && requestsDelivery(skillsOn().find(s => s.name === chips[0]))) rule.destination = destination?.id || '';
  if (tool) rule.tool = tool;
  if (text) rule.instructions = text;
  if (scheduled()) {
    const often = OFTEN.get(field('often').value);
    Object.assign(rule, { page: rule.origin && pageAddress(field('page').value.trim()).href }, often, often.days && { at: field('at').value });
  }
  // A script runs only where it was tested, so another scheduled page, or a schedule in place of visits, leaves it out.
  if (script && (isOwn(rule) || visitSkill(rule)) && scriptKey(rule) === scriptFor) rule.script = script;
  if (text && !chips.length) rule.name = text === base.instructions && base.name ? base.name : hookName(text.split('\n')[0]);
  const css = localStyle(rule, skillsOn().find(s => s.name === chips[0]));
  if (css) rule.localStyle = css;
  return { ...rule, capabilities: newCapabilities(rule) };
}

function problem(rule) {
  if (!button() && !tool && !rule.localStyle && !current()) return 'Connect a model in Settings to run this.';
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
  field('do').hidden = button() || !!tool;
  field('do').rows = timed || chips.length ? 2 : 3;
  field('do').setAttribute('aria-label', chips.length ? 'Additional instructions (optional)' : 'Prompt');
  field('do').placeholder = chips.length ? 'Additional instructions (optional)' : timed ? 'Tell me when there is a new notice.' : 'Summarize the article in three bullet points.';
  const add = field('skill');
  const free = on.filter((s) => button() ? !chips.includes(s.name) : hookSkillAvailable(s) && s.name !== rule.source);
  const selected = !button() && chips[0];
  if (selected && !free.some(s => s.name === selected)) free.unshift({ name: selected });
  add.replaceChildren(h('option', { value: '', text: button() ? '+ Skill' : 'A prompt' }),
    ...(button() ? [] : [h('optgroup', { label: 'Tools' }, ...Object.entries(calls).map(([name, text]) => h('option', { value: ':' + name, text })))]),
    h('optgroup', { label: 'Skills' }, ...free.map((s) => h('option', { value: s.name, text: skillTitle(s.name) }))),
    h('option', { value: IMPORT, text: 'Add a skill from a file…' }));
  add.value = tool ? ':' + tool : selected || '';
  field('skill-text').hidden = !chips.length;
  drawScript(rule);
  field('skill-body').textContent = chips.map((name) => on.find((s) => s.name === name)?.body ?? '').join('\n\n');

  const model = !tool && !rule.localStyle && current();
  const where = rule.path === '/' ? site() : site() + rule.path + ' and its subpages';
  const facts = timed ? [!problem(rule) ? scheduleText(rule) + '. ' + firstTime(rule) : 'On a schedule'] : [rule.source ? 'Each time ' + skillTitle(rule.source) + ' finishes on ' + where : rule.path === '/' ? 'Every page on ' + where : 'Only ' + where];
  if (!live) facts.unshift('This hook is paused. Saving keeps it paused.');
  const more = [];
  if (button()) facts.push('Shows a button in Chat. It runs only when you press it and send.', 'Showing it uses no model.');
  else if (rule.localStyle) facts.push('Runs locally, even with the panel closed.');
  else if (timed) {
    facts.push('Uses your sign-in. Keep Chrome open and the computer awake.');
    if (model && !needsModel(rule)) facts.push('Runs its script without your model. If a step stops working, your model does that check instead.');
    else if (model) facts.push('Uses your model ' + (rule.every ? 'up to ' + runsPerDay(rule).toLocaleString() + ' times a day' : 'once each time') + '. Page text goes to ' + hostOf(model.baseUrl) + '.');
    more.push('Each check opens and closes a background tab. If no regular Chrome window is open, missed checks run once when you open one.', rule.destination ? 'Hooks keeps up to ten results, including the last successful send.' : 'The last ten results stay in Hooks. The toolbar shows a count when there is news.');
  } else {
    facts.push('Runs while Harness203 is open in this tab.');
    if (model && !needsModel(rule)) facts.push('Runs its script without your model. If a step stops working, your model does the job for that run.');
    else if (model) facts.push('Uses your model when it runs. Page text goes to ' + hostOf(model.baseUrl) + ' (' + model.modelId + ').');
    if (!tool) more.push('The answer appears in Chat.');
  }
  const can = [];
  if (tool) can.push('Save a picture of what is showing to Downloads, without asking.' + (timed ? ' The page comes to the front for a moment.' : ''));
  else if (!button() && !rule.localStyle) can.push('Read pages, click, type, open pages and save files' + (rule.origin ? ' on ' + hookSites(rule).join(', ') : '') + ', without asking again.',
    'It cannot go to any other site. To add one, name it in the ' + (chips.length ? 'instructions.' : 'prompt.'));
  // Chrome photographs only the tab in front, so a scheduled page has to come forward for it.
  const pictures = rule.script && JSON.parse(rule.script).steps.some((step) => ['look', 'save_screenshot'].includes(step.tool));
  if (timed && pictures) can.push('Take a picture. The page comes to the front for a moment.');
  else if (timed && model && needsModel(rule)) more.push('If it takes a picture, the page comes to the front for a moment.');
  if (tool) facts.push('Uses no model.');
  if (rule.destination) can.push('Send data to ' + destination.name + '.');
  if (readsOnly(saved) && !rule.localStyle) can.push('Until you save this, it can only read the page and change how it looks.');
  field('can').hidden = !can.length;
  field('can').querySelector('ul').replaceChildren(...can.map((text) => h('li', { text })));
  if (timed && model) more.push('Model · ' + model.modelId);
  const items = lines => lines.map((text) => h('li', { text }));
  field('facts').replaceChildren(...items(facts));
  field('more').hidden = !more.length;
  field('more').querySelector('ul').replaceChildren(...items(more));
  const wrong = problem(rule);
  const empty = button() ? !chips.length : tool ? false : rule.destination === '' || (!chips.length && !rule.instructions);
  field('problem').textContent = wrong;
  field('create').disabled = !!wrong || empty;
  field('test-row').hidden = button();
  drawTest(!!wrong || empty);
}

const firstTime = (rule) => rule.every ? (saved?.enabled ? 'Saving a change starts a check within a minute.' : 'The first check starts within a minute of saving.') :
  'Next on ' + new Date(nextRun(rule, Date.now())).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) + '.';

// Any change makes an earlier test say something about a hook that is no longer there.
function edited() {
  dropTest();
  field('error').textContent = '';
  draw();
}

// ── How it does this ──

const called = ({ tool, args }) => h('li', {}, h('span', { text: stepFor(tool)[1] + ' ' }), Object.keys(args).length > 0 && h('code', { text: JSON.stringify(args) }));
function drawScript(rule = written()) {
  field('script').hidden = !rule.script && !rule.localStyle;
  if (rule.localStyle) {
    field('script-goal').textContent = 'Apply this style on page loads and path changes.';
    field('script-steps').replaceChildren(h('li', {}, h('code', { text: rule.localStyle })));
    return;
  }
  if (!rule.script) return;
  const { goal, steps, show, finish } = JSON.parse(rule.script);
  field('script-goal').textContent = goal;
  field('script-steps').replaceChildren(...steps.map(called),
    ...(show ? [h('li', {}, h('span', { text: 'Giving these rows as the answer ' }), h('code', { text: JSON.stringify(show) }))] : []),
    ...(finish ? [h('li', { text: 'Your model: ' + finish })] : []));
}

// ── Test on this page ──

function drawTest(blocked = field('create').disabled) {
  const running = !!tested?.running;
  const rule = written();
  const builds = !rule.script && (isOwn(rule) || visitSkill(rule));
  field('test').textContent = running ? 'Stop' : 'Test on this page';
  field('test').disabled = !running && (blocked || state.busy);
  field('test-cost').textContent = running ? tested.step :
    state.busy && !tested ? 'Wait for the current task to finish or stop it in Chat.' : rule.localStyle ? 'Preview the style until you save or cancel.' : field('send').hidden ? tool ? 'Saves one picture now.' : builds ? 'Runs for real. Review the steps before saving.' : 'Does it for real on this page.' : 'Does it for real, but sends no data to your destination.';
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
  const sent = JSON.parse(body);
  const data = Array.isArray(sent) ? sent[0] : sent.data;
  field('result').append(h('strong', { text: 'Would send to ' + destination.name + ' · ' + host }),
    h('dl', { class: 'hook-data' }, Object.entries(data).flatMap(([name, value]) =>
      [h('dt', { text: name }), h('dd', { text: typeof value === 'string' ? value : JSON.stringify(value) })])),
    h('details', { class: 'send-preview', ontoggle: (ev) => {
      if (ev.currentTarget.open) button.scrollIntoView({ block: 'nearest' });
    } }, h('summary', { text: 'Everything it would send' }),
      h('pre', { id: 'hook-preview', text: JSON.stringify(sent, null, 2) })), button, answer);
}

// Only while a hook is being built. A saved hook has nobody to ask.
const askHere = (mine, signal) => ({ question, choices }) => new Promise((resolve, reject) => {
  const input = h('input', { type: 'text', maxlength: '500', 'aria-label': 'Your answer', placeholder: 'Or type your answer' });
  const answer = (text) => {
    if (!text.trim()) return input.focus();
    box.replaceWith(h('p', { class: 'hint', text: question + ' ' + text.trim() }));
    told.push('- Asked “' + tameTabText(question).replace(/\s+/g, ' ') + '”, they answered: ' + text.trim());
    resolve(text.trim());
  };
  // Enter answers the question. It must not press Create hook.
  input.onkeydown = (ev) => {
    if (ev.key !== 'Enter' || composing(ev)) return;
    ev.preventDefault();
    answer(input.value);
  };
  question = clip(String(question ?? ''), 200);
  const box = h('div', { class: 'hook-ask', role: 'group', 'aria-label': question }, h('strong', { text: question }),
    h('div', { class: 'hook-choices' }, ...(Array.isArray(choices) ? choices : []).slice(0, 4).map((text) => h('button', { type: 'button', class: 'ghost', text: clip(String(text), 80), onclick: () => answer(String(text)) }))),
    h('div', { class: 'hook-reply' }, input, h('button', { type: 'button', text: 'Answer', onclick: () => answer(input.value) })));
  signal.addEventListener('abort', () => (box.remove(), reject(new Error('Stopped.'))), { once: true });
  if (tested !== mine) return reject(new Error('Stopped.'));
  field('result').append(box);
  box.scrollIntoView({ block: 'nearest' });
  input.focus({ preventScroll: true });
});

// What the person says here goes to the next test, together with how this one went.
function offerChange(worked) {
  const input = h('textarea', { rows: '2', maxlength: '1000', 'aria-label': 'What should change?', placeholder: worked ? 'What should change? For example: leave out ads.' : 'Anything it should know? (optional)' });
  field('result').append(h('div', { class: 'hook-change' }, input, h('button', { type: 'button', class: 'ghost', text: worked ? 'Change it and test again' : 'Fix it and test again', onclick: () => {
    if (state.busy) return;
    const said = input.value.trim();
    if (worked && !said) return input.focus();
    test(false, said || 'Find out why it did not work and fix it.');
  } })));
}

async function test(anyway = false, change = '') {
  if (tested?.running) return tested.stop.abort();
  if (state.busy) return;
  dropTest();
  const rule = written();
  // What was learned was about other words. Putting them back brings the script back, too.
  if (talkFor !== scriptKey(rule)) talk = [], told = [];
  talkFor = scriptKey(rule);
  const checks = h('ul', { class: 'hook-checks' });
  const mine = tested = { running: true, step: 'Testing…', stop: new AbortController(), log: [] };
  setBusy(true);
  // Stop in Chat and Stop here end the same run.
  const { signal } = state.runController;
  const { stop } = mine;
  stop.signal.addEventListener('abort', () => state.runController?.signal === signal && state.runController.abort(), { once: true });
  drawTest();
  field('result').replaceChildren(checks);
  try {
    let tab = await currentTab();
    // The last test may have clicked its way to another page. The next one starts where that one did.
    if (went?.to === tab?.url && went?.tabId === tab?.id) tab = (await navigateTab(tab.id, went.from)).tab;
    went = null;
    if (!isAttachableUrl(tab?.url) || new URL(tab.url).origin !== rule.origin) throw new Error('Open a page on ' + site() + ' to test this.');
    const { expected: { documentId, url } } = await page({ type: 'styles:draft' }, { tabId: tab.id });
    const expected = { documentId, url };
    mine.tabId = tab.id;
    const asked = guard?.tabId === tab.id && guard.expected?.documentId === documentId && guard.expected.url === url && guard;
    checks.append(line(true, rule.source ? skillTitle(rule.source) + ' finished (taken as done)' : 'Page is open'));
    if (rule.path !== '/') {
      const fits = matchesStyle(rule, url);
      checks.append(line(fits, fits ? 'Address matches ' + rule.path : 'Address is not under ' + rule.path));
      if (!fits && !anyway) {
        field('result').append(h('button', { type: 'button', class: 'link', text: 'Run it anyway', onclick: () => test(true, change) }));
        return;
      }
    }
    if (rule.localStyle) {
      signal.throwIfAborted();
      const hook = { id: 'test', run: crypto.randomUUID(), path: rule.path };
      const applied = await page({ type: 'tool', name: 'insert_css', args: { css: rule.localStyle }, hook, expected }, { tabId: tab.id });
      mine.run = hook.run;
      if (tested !== mine || signal.aborted || !applied.result) {
        await undo(mine);
        if (tested === mine) checks.append(line(false, signal.aborted ? 'Stopped' : 'Could not apply this style.'));
        return;
      }
      checks.append(line(true, 'Applied locally. Check the page before saving.'));
      return;
    }
    const skill = hookSkill(rule, skillsOn());
    const timed = isScheduled(rule);
    if (timed && !onPage(rule.page, url)) checks.append(line(false, 'Testing the open tab. The scheduled page has a different address.'));
    rule.binding = await planBinding(rule, skillsOn(), destination ? [destination] : []);
    const earlier = timed ? await previousResults(onPage(rule.page, url) ? saved?.id : null, rule.binding) : undefined;
    signal.throwIfAborted();
    const context = { rule: { ...rule, id: 'test' }, preview: true, skill, expected, tabId: tab.id, title: tab.title, signal, earlier, change, talk: clip(talk.join('\n'), 6000), told: clip(told.join('\n'), 4000), ask: askHere(mine, signal), onEvent: (ev) => {
      if (ev.type === 'tool_execution_start') mine.args = ev.args;
      if (ev.type === 'tool_execution_end' && ev.isError) mine.log.push('Failed: ' + ev.toolName + ' ' + clip(JSON.stringify(mine.args), 200) + ' · ' + clip(tameTabText(textOf(ev.result)), 300));
      if (ev.type === 'message_start' && ev.message.role === 'assistant') mine.requests = (mine.requests ?? 0) + 1;
      else if (ev.type !== 'tool_execution_start') return;
      mine.step = (ev.toolName ? stepFor(ev.toolName)[1] : 'Thinking') + (mine.requests ? ' · Reply ' + mine.requests + ' of up to ' + repliesFor(rule, true) : '');
      if (tested === mine) drawTest();
    } };
    const result = await runHook(context);
    mine.run = result.run;
    // It went elsewhere by itself, so the page this was asked on is gone and saving must not wait for it.
    if (asked && result.moved) asked.expected = null;
    if (result.at && result.at !== url) went = { tabId: tab.id, from: url, to: result.at };
    if (tested !== mine) return undo(mine); // closed or changed while it ran
    if (result.outcome !== 'ok') undo(mine); // half a change shows nothing useful
    const did = tool ? calls[tool] : isOwn(rule) ? 'your prompt' : skillTitle(skill.name);
    checks.append(line(result.outcome === 'ok', { ok: 'Ran ' + did, stopped: 'Stopped' }[result.outcome] ?? whyText(result)));
    if (result.failure && result.reason === 'work') field('result').append(h('p', { class: 'hint', text: result.failure }));
    if (result.report) {
      field('result').append(result.table?.answer ? '' : h('div', { class: 'hook-answer' }, result.report.value && h('b', { class: 'hook-value', text: result.report.value }), result.report.message !== result.report.value && h('div', { text: result.report.message })),
        rowsCard(result.table) ?? '',
        h('p', { class: 'hint', text: result.report.alert ? 'This would show as news.' : 'This would be kept without a number on the toolbar button.' }));
    } else if (result.text) {
      const answer = h('div', { class: 'hook-answer' });
      markdown(result.text, answer);
      field('result').append(result.table?.answer ? '' : answer, rowsCard(result.table) ?? '');
    }
    if (isOwn(rule) || visitSkill(rule)) {
      talk.push(...mine.log.slice(-10), 'The test ' + (result.outcome === 'ok' ? 'gave this answer: ' : 'did not work: ' + (result.failure ?? '') + ' ') + clip(tameTabText(result.report?.message ?? result.text ?? ''), 800));
      if (change) told.push('- ' + change);
      if (result.script && result.outcome === 'ok') {
        script = result.script;
        scriptFor = scriptKey(!timed || onPage(rule.page, url) ? rule : { ...rule, page: pageAddress(url).href });
        draw();
        field('result').append(h('p', { class: 'hint', text: written().script ? 'Built and tested. See “How it does this” above.' : 'The steps were built on another page, so they are not kept. Open the scheduled page and test there.' }));
      } else if (result.outcome === 'ok' && change) field('result').append(h('p', { class: 'hint', text: 'It made no new script, so this change is not kept.' + (rule.script ? ' The hook still does what it did before.' : '') + ' Add the change to the prompt, or test again.' }));
      else if (result.outcome === 'ok' && !script) field('result').append(h('p', { class: 'hint', text: 'It kept no script, so your model works this out on each run.' }));
    }
    if (result.preview) showPreview(mine, context, result.preview);
    if (result.delivery) field('result').append(h('p', { text: deliveryText(result.delivery) }));
    field('result').append(h('p', { class: 'hint', text: spentText(result) }));
    if ((isOwn(rule) || visitSkill(rule)) && !written().localStyle) offerChange(result.outcome === 'ok');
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
  box.hidden = !rule || suggests(rule) || !!rule.localStyle;
  if (box.hidden) return;
  const [runs, waiting] = await Promise.all([hookRuns(rule.id), rule.destination ? unconfirmed(rule.id) : []]);
  if (saved !== rule) return;
  // On the newest entry each one holds back, so clearing the list never hides the way out.
  const asks = new Map(waiting.map((sent) => [runs.find((entry) => entry.run && [sent.run, sent.held].includes(entry.run)) ?? sent, sent]));
  // Only the person can look at the destination. Neither answer sends anything now.
  const answer = (sent, arrived, text) => h('button', { type: 'button', class: 'link', text, onclick: async () => {
    await confirmDelivery(rule.id, sent.id, arrived);
    drawActivity();
  } });
  const ask = (sent) => sent.again ? [h('span', { text: 'The next run may send it again.' })] :
    [answer(sent, false, 'It did not arrive. Send it on the next run'), answer(sent, true, 'It arrived')];
  const source = { url: rule.page, title: '' };
  // The newest rows are open. The others are one press away.
  const older = (table, i) => i === runs.findIndex((entry) => entry.table) ? rowsCard(table, source) :
    h('details', { class: 'hook-values', ontoggle: ({ currentTarget: box }) => { if (box.open && box.childElementCount === 1) box.append(rowsCard(table, source)); } }, h('summary', { text: 'See the rows' }));
  // One whose run is no longer listed stands by itself, so its answer can still be given.
  const alone = waiting.filter((sent) => asks.get(sent)).map((sent) => h('li', {}, h('strong', { text: 'Delivery unconfirmed ' + ago(sent.at) }),
    h('span', { text: deliveryText('unknown') }), ...ask(sent)));
  field('runs').replaceChildren(...alone, ...runs.map((entry, i) => h('li', {},
    h('strong', { text: outcomeText(entry) + ' ' + ago(entry.at) }),
    ...(entry.said ? reading(entry) : []),
    entry.table && older(entry.table, i),
    entry.delivery && h('span', { text: deliveryText(entry.delivery) }),
    ...(asks.has(entry) ? ask(asks.get(entry)) : []),
    whyText(entry) && h('span', { text: whyText(entry) }),
    entry.outcome !== 'skipped' && !entry.sending && h('span', { text: spentText(entry) }))));
  field('kept').textContent = !isScheduled(rule) ? 'The last ten runs, kept on this device. No addresses or page text.' :
    rule.destination ? 'Up to ten checks, including the last successful send, kept on this device.' :
      'The last ten checks and what they found, kept on this device.';
  field('no-runs').hidden = runs.length + alone.length > 0;
  field('clear').hidden = !runs.length;
}

async function save() {
  const rule = written();
  field('create').disabled = true;
  try {
    if (guard) {
      if ((await currentTab()).id !== guard.tabId) throw new Error('Return to the tab where you asked for this hook.');
      if (guard.expected) await page({ type: 'ping', expected: guard.expected }, { tabId: guard.tabId });
    }
    const news = lookAgain(await printsNow());
    if (news) throw new Error(news);
    if (rule.destination && (!destination || await destinationPrint(destination) !== await destinationPrint(hookDestination(rule.destination))))
      throw new Error('The destination changed. Choose it again.');
    rule.binding = await planBinding(rule, skillsOn(), destination ? [destination] : []);
    await changeSkillHook(saved, live ? { ...rule, enabled: true } : rule);
    closeHook();
    sayHookSaved(!live ? 'off' : rule.localStyle ? 'style' : isScheduled(rule) ? 'schedule' : rule.source ? 'after' : rule.action);
  } catch (error) {
    field('error').textContent = error.message;
    field('create').disabled = false;
  }
}

// Its results and delivery records go with it. A run in progress stops.
export async function deleteHook(rule) {
  await changeSkillHook(rule, null);
  await clearRuns(rule.id);
  await forgetDeleted();
}

export function wireHookEditor(busy) {
  setBusy = busy;
  field('often').replaceChildren(...[['Repeat', (o) => o.every], ['At a time', (o) => o.days]].map(([label, fits]) => h('optgroup', { label },
    ...[...OFTEN].filter(([, o]) => fits(o)).map(([value, o]) => h('option', { value, text: oftenText(o) })))));
  field('navigate').onchange = field('when').onchange = field('source').onchange = field('page').oninput = field('often').onchange = field('at').oninput = field('do').oninput = edited;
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
      field('skill').value = tool ? ':' + tool : button() ? '' : chips[0] || '';
      showView('skills');
      return $('agentskill-add').click();
    }
    destination = null;
    tool = value.startsWith(':') ? value.slice(1) : undefined;
    if (button()) chips.push(value);
    else chips = value && !tool ? [value] : [];
    field('skill-text').open = false;
    edited();
    if (!button() && !tool) field('do').focus();
  };
  field('test').onclick = () => test();
  field('cancel').onclick = closeHook;
  field('clear').onclick = () => clearRuns(saved.id).then(drawActivity);
  field('delete').onclick = async () => {
    try {
      await deleteHook(saved);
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
  if (first) script = undefined;
  prints = now;
  edited();
  if (!first || field('problem').textContent) return '';
  return model ? 'The model is now ' + current()?.modelId + '. Check this hook, then save it.' :
    skillTitle(first[0]) + ' has changed. Read what it does, then save.';
}
