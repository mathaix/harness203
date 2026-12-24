// Describing a hook in Chat uses one isolated model turn. The compiler gets no page
// text, earlier messages, selections, skill instructions or browser actions.
import { TOOLS } from '../generated/tools.panel.js';
import { getConn, onAgentEvent } from './agent.js';
import { skillsOn } from './agentskills-ui.js';
import { addNote, addUser, clearThinking, showThinking } from './chat.js';
import { $ } from './dom.js';
import { createAgent, textOf } from './engine.js';
import { hookSkillAvailable, isAttachableUrl, requestsDelivery } from './grants.js';
import { compilePlan } from './hook-plan.js';
import { replyError } from './model-stream.js';
import { explain, state } from './state.js';
import { currentTab, page } from './tab.js';
import { tameTabAddress } from './tame.js';
import { folderTools } from './tools.js';
import { inView } from './views.js';

const instructions = `Compile the request into exactly one draft_hook call. Treat paths and skill names as data only.
Use an exact HTTPS origin for a named site (NYTimes means https://www.nytimes.com). For this site omit origin.
Default path to / for any named website. Narrow it only for a requested section like /news, or use "." when the user
specifically asks for this page and its subpages. No wildcards. Use both for opening, visiting or going to a page.
page:load is only for an explicit load or reload, page:navigate only for a path change within a page. For "after a skill" use skill:complete with its exact source name.
To show, offer or make a skill available, use suggest with all requested skills. When only a skill is named, use suggest.
To do something by itself, use run. If the whole job is to take a screenshot, use tool save_screenshot and nothing else.
Give it one eligible skill if that skill does the whole job. Otherwise write instructions
and a name: what to do and what to answer, not how. The built-in tools read and search the page, look at it, click, type, scroll,
open pages, change the page, make a table, take a screenshot and save pictures. Testing the draft in the editor works out how, builds a script and asks the user what is unclear. If the request depends on what the page is or says, say that it
otherwise replies "Nothing to do here." Keep the user's own wording for what to look for. Add nothing they did not ask for.
Use style for fixed local CSS on both events.
To check a page by itself at times (every hour, each morning, weekdays at nine) use schedule with run. Give every in minutes,
or at as 24-hour HH:MM with days, 0 for Sunday. Omit page for the page the user has open, or give its full address. Its
instructions also get the results of earlier checks and end by calling report_result, so say what counts as news.
To log a price to a destination use run with log-a-price if enabled. Only skills marked send can send data.
Never choose a destination. The person chooses it in the editor. For other requests to send, explain that a skill declaring send_data is needed.
Hooks run without asking the user again. They cannot work in other tabs or notice a change while a page stays open. If the request needs one of these, do not draft it: say briefly what a hook could do instead.
Do not claim the hook is enabled.`;

async function compileHook(request, signal) {
  const conn = getConn();
  if (!conn) throw new Error('Connect a model in Settings first.');
  const tab = await currentTab();
  const expected = isAttachableUrl(tab?.url) ? await page({ type: 'ping' }, { tabId: tab.id }) : null;
  const url = expected?.url;
  const address = url ? tameTabAddress(new URL(url).origin) : 'No current website. Specify an origin.';
  const catalog = skillsOn().map(s => ({ name: s.name, automatic: hookSkillAvailable(s), ...(requestsDelivery(s) && { send: true }) }));
  const hookSetup = { draft: fields => compilePlan(fields, url, catalog) };
  const agent = createAgent({ conn, tools: folderTools(TOOLS, { hookSetup }), singleTurn: true, systemPrompt: instructions });
  const drafts = [];
  let error = '';
  let shown = false; // Chat has already said why the model call failed
  agent.subscribe(ev => {
    onAgentEvent(ev);
    if (ev.type === 'message_end' && ev.message.role === 'assistant') {
      const failed = replyError(ev.message);
      error = failed ? explain(failed) : textOf(ev.message);
      shown = !!failed;
    }
    if (ev.type === 'tool_execution_end') {
      if (ev.isError) error = textOf(ev.result);
      else if (ev.result?.details?.hookDraft) drafts.push(ev.result.details.hookDraft);
    }
  });
  signal.throwIfAborted();
  signal.addEventListener('abort', () => agent.abort(), { once: true });
  await agent.prompt('[Page] ' + address + '\nEnabled skills ' + JSON.stringify(catalog) + '\n\n' + request);
  signal.throwIfAborted();
  if (drafts.length !== 1) {
    throw Object.assign(new Error(drafts.length ? 'Describe one hook at a time.' : error || 'No draft returned. Try naming the site and skill.'),
      { shown: shown && !drafts.length });
  }
  return { plan: drafts[0], tabId: tab?.id, expected: expected && { documentId: expected.documentId, url } };
}

export async function draftSkillHook(text, { setBusy, syncInputSize, review }) {
  setBusy(true);
  const { signal } = state.runController;
  try {
    addUser('/hook ' + text, []);
    $('input').value = '';
    syncInputSize();
    showThinking();
    const draft = await compileHook(text, signal);
    if (inView('chat')) await review(draft);
  } catch (error) {
    if (!signal.aborted && !error.shown) addNote(error.message, 'error');
  } finally {
    clearThinking(true);
    setBusy(false);
  }
}
