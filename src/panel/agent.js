// The model, the agent loop and its tools, put together for the panel.
import { TOOLS as FOLDER_TOOLS } from '../generated/tools.panel.js';
import { saveSkill, skillLines, skillsOn, useSkill } from './agentskills-ui.js';
import { approve } from './approve.js';
import { showHtml } from './cards.js';
import { connectCanvas } from './canvas.js';
import { isSiteRealInputEnabled, isWatchingTab, readConsole, readNetwork, bindSecurityRead } from './cdp.js';
import { addNote, addToolCard, finishToolCard, renderAssistant, stepFor } from './chat.js';
import { connect, createAgent, systemPrompt, textOf, tiesReasoning } from './engine.js';
import { activeBuiltin, securityToolAllowed } from './grants.js';
import { fileKeeper } from './saved-file.js';
import { replyError } from './model-stream.js';
import { hasSiteNote, noteText, saveNote } from './memory.js';
import { current, explain, state } from './state.js';
import { assertTarget, bindTarget, callPageTool, captureTarget, clickAtVerified, clickLocatedElement, goBack, lookAtPage, navigateTab, page } from './tab.js';
import { tameTabAddress, tameTabTitle } from './tame.js';
import { addColumns, appendRows, keepTable, makeTable, readTable, tableFor } from './tables.js';
import { browserTools, folderTools, memoryTools, pageTools, panelTools, serverTools, skillTools } from './tools.js';
import { tracePhase, traceResult, traceStep } from './traces.js';
import { hostOf, shortAddress, siteOf } from './urls.js';

export function getConn() {
  const profile = current();
  if (!profile) return null;
  if (!state.conn || JSON.stringify(state.conn.profile) !== JSON.stringify(profile)) state.conn = connect(profile);
  return state.conn;
}

function cdpSdk(target, signal) {
  const tab = target.tab;
  const security = bindSecurityRead(tab.id, tab.url, signal);
  return {
    console: async (opts) => { await assertTarget(target, signal); return readConsole(tab.id, opts, tab.url); },
    network: async (opts) => { await assertTarget(target, signal); return readNetwork(tab.id, opts, tab.url); },
    security: async (seen) => {
      await assertTarget(target, signal);
      const report = await security(seen);
      await assertTarget(target, signal);
      return report;
    },
    clickAt: (x, y, opts) => clickAtVerified(x, y, opts, target, signal),
    pointInfo: (x, y) => page({ type: 'pointInfo', x, y, expected: target.expected }, { tabId: tab.id }),
    clickLocated: (opts) => clickLocatedElement(opts, target, signal),
  };
}

const onCanvas = key => connectCanvas(key, refreshAgent);

// The tools that come with Harness203. Chat adds skills, memory and tool servers to them. A hook
// gets the same ones, with its own yes, and without what belongs to the chat: its attached tabs and saved reads.
export function builtinTools({ ask = approve, callPage = callPageTool, isolated = false } = {}) {
  const multiTab = !isolated && state.attachedTabs.size > 0;
  const tools = pageTools({ bindTarget, callPage, approve: ask, keepTable, tableFor, appendRows, multiTab, isolated });
  // A picture of the page is offered only while the user has looking switched on. A model that
  // cannot read pictures is told so when it asks for one (tab.js).
  const canLook = state.settings.look !== false;
  tools.push(...browserTools({ openPage: (args, signal) => openPage(args, signal, ask), goBack, look: () => lookAtPage(isolated ? undefined : fileKeeper()), multiTab }).filter((t) => t.name !== 'look' || canLook));
  const realInput = isSiteRealInputEnabled(state.tab?.url);
  const watching = isWatchingTab(state.tab?.id);
  tools.push(
    ...folderTools(FOLDER_TOOLS, {
      bindTarget,
      onCanvas,
      callPage,
      approve: ask,
      // Local research is offered before there is data to read. Adding it once data arrives
      // changes the tools partway through an answer, and newer Claude models refuse that.
      has: { ...state.pageHas, realInput, watching, videoScene: false, visualExplainer: false, browserLayout: !isolated && !!chrome.windows?.create, browserSearch: !isolated && !!chrome.tabs?.create, evidence: !isolated, records: !isolated, comparison: !isolated },
      live: (target, signal) => {
        const url = target.tab.url;
        const on = isSiteRealInputEnabled(url) || isWatchingTab(target.tab.id);
        // A hook's files stay in this browser, as its runs do: no account agreed to them, and they are not the open chat's.
        const keep = isolated ? () => {} : fileKeeper();
        const saved = ({ name, blob }) => keep({ kind: 'download', name, blob, url, title: target.tab.title });
        return { cdp: on ? cdpSdk(target, signal) : null, site: hostOf(url), topOrigin: siteOf(url), capture: () => captureTarget(target, signal), saved };
      },
    }),
  );
  tools.push(...panelTools({ readTable, addColumns, makeTable: isolated ? makeTable : presentTable, showHtml }));
  // Nothing looks for embedded frames before a hook runs, so it is not told it can use one.
  if (isolated) for (const tool of tools) {
    const { frame: _frame, ...properties } = tool.parameters.properties;
    tool.parameters = { ...tool.parameters, properties };
  }
  return tools;
}

// Bind these schemas to packaged skills, never to page-reported features.
export const workspaceTools = new Map([
  ['video-workspace', 'videoScene'],
  ['visual-explainer', 'visualExplainer'],
]);

function workspaceEntries(applies) {
  return folderTools(FOLDER_TOOLS.filter(({ manifest }) => manifest.applies === applies),
    { bindTarget, approve, onCanvas, has: { [applies]: true } });
}

// Match the user's request only. Page text and saved notes cannot reserve tools.
export function prepareVideoScene(request) {
  const named = /\bvideo[ -](workspace|grid)\b/i.test(request);
  const video = /\b(videos?|youtube|youtu\.be|clips?|players?)\b/i.test(request);
  const mix = /\b(mix(?:ing|er)?|(?:cross[ -]?)?fad(?:e[sd]?|ing)|volumes?|faders?)\b/i.test(request);
  if (!named && !(video && mix)) return '';
  if (!skillsOn().some(s => s.builtin && s.name === 'video-workspace')) return '';
  const { tools } = state.agent.state;
  if (!tools.some(t => t.name === 'browser_layout')) return '';
  // Signed replies can freeze the tool list before use_skill returns. Declaring
  // the tool early still requires the same skill check and grid approval.
  if (tiesReasoning(state.agentConn.model) && !tools.some(t => t.name === 'video_scene')) {
    const scene = workspaceEntries('videoScene').find(t => t.name === 'video_scene');
    state.agent.state.tools = [...tools, guarded(scene)];
  }
  if (!mix) return '';
  return '\n[Video Grid] YouTube volume controls and timed fades are built in. For a video mix, call use_skill with name video-workspace first, even if video_scene is not listed yet. Use video_scene for a new timed mix. No page scripts or tool server are needed.';
}

// Pi declares additions on the following request. The next user turn
// starts from the ordinary set again.
async function afterTools({ context, toolResults }) {
  if (!toolResults.some(result => result.toolName === 'use_skill' && !result.isError) ||
      !context.tools.some(t => t.name === 'browser_layout')) return;
  const tools = [...context.tools];
  for (const [skill, applies] of workspaceTools) {
    if (!await activeBuiltin(skill)) continue;
    for (const tool of workspaceEntries(applies)) {
      if (!tools.some(t => t.name === tool.name)) tools.push(guarded(tool));
    }
  }
  if (tools.length !== context.tools.length) return { context: { ...context, tools } };
}

function buildTools() {
  const tools = builtinTools();
  if (tools.some(t => t.name === 'browser_layout')) {
    for (const [skill, applies] of workspaceTools) {
      if (state.pickedSkills.has(skill)) tools.push(...workspaceEntries(applies));
      else if (skill === 'video-workspace' && state.canvas && !state.agentSkillsOff.includes(skill)) {
        // Signed reasoning can freeze the schema before use_skill returns.
        // Declare the edits now. Execution still requires this turn's fingerprint.
        tools.push(...workspaceEntries(applies).filter(t => t.name.startsWith('canvas_')));
      }
    }
  }
  if (skillsOn().length) tools.push(...skillTools({ useSkill, saveSkill }));
  state.toolLabels.clear();
  if (state.settings.memory) tools.push(...memoryTools({ remember: rememberNote }));
  for (const server of state.toolServers.values()) {
    if (server.status !== 'ready') continue;
    for (const t of serverTools(server, { approve })) {
      tools.push(t);
      state.toolLabels.set(t.name, t.label);
    }
  }
  return tools.map(guarded);
}

// Wrap only execute so a server's live executionMode getter stays live.
function guarded(tool) {
  const execute = tool.execute.bind(tool);
  tool.execute = async (id, params, ...rest) => {
    if (tool.name === 'read_security') state.securityReview = true;
    if (!securityToolAllowed(tool.name, params)) throw new Error('Security check is read-only. It cannot perform that action.');
    return execute(id, params, ...rest);
  };
  return tool;
}

export function ensureAgent() {
  const conn = getConn();
  if (!conn) return null;
  if (!state.agent || state.agentConn !== conn) {
    const messages = state.agent?.state.messages;
    const tools = buildTools();
    state.agent = createAgent({ conn, tools, chat: true, afterTools, messages: messages?.length ? messages : undefined, systemPrompt: systemPrompt(skillLines(), tools) });
    state.agentConn = conn;
    state.agent.subscribe(onAgentEvent);
  } else {
    state.agent.state.tools = buildTools();
  }
  syncPrompt();
  return state.agent;
}

// Pi keeps the system prompt as the conversation's first message. When the skills on
// offer change (switched on or off, a server connects), that message is rewritten so
// the model's index of skills is current.
function syncPrompt() {
  const msgs = state.agent?.state.messages;
  const prompt = systemPrompt(skillLines(), state.agent.state.tools);
  if (msgs?.[0]?.role === 'system' && msgs[0].content !== prompt) state.agent.state.messages = [{ ...msgs[0], content: prompt }, ...msgs.slice(1)];
}

// Tools and the system prompt again, between turns. `beforePrompt` is for submit(), which
// marks the panel busy before it sends: nothing is running yet, so the tools may change.
export function refreshAgent(beforePrompt = false) {
  if (!state.agent || (state.busy && !beforePrompt)) return;
  state.agent.state.tools = buildTools();
  syncPrompt();
}

export function onAgentEvent(ev) {
  if (ev.type === 'message_start' && ev.message.role === 'assistant') {
    state.bubble = null;
    if (state.trace) tracePhase(state.trace, { kind: 'model', label: 'Model is thinking' });
  }
  else if (ev.type === 'message_update' && ev.message.role === 'assistant') renderAssistant(ev.message);
  else if (ev.type === 'message_end' && ev.message.role === 'assistant') {
    state.creatorRun?.queue.nextReply();
    renderAssistant(ev.message, true);
    state.bubble = null;
    const error = replyError(ev.message);
    if (error) {
      const reason = explain(error);
      // A rejected automatic run can return a raw HTTP response. Keep
      // diagnostics in the trace and give the user a next step in Chat.
      const raw = state.trace?.kind === 'hook' && /^[45]\d{2}[: ]\s*(?:\{|\[)/.test(reason);
      addNote(raw ? 'The model couldn’t process this hook. Check the skill and model in Hooks.' : reason, 'error');
    }
    if (state.trace) traceStep(state.trace, { say: textOf(ev.message), stop: ev.message.stopReason, usage: ev.message.usage, error: error || undefined });
  } else if (ev.type === 'tool_execution_start') {
    addToolCard(ev);
    if (state.trace) {
      // Keep memory proposals and prepared webhook payloads out of traces.
      const args = ev.toolName === 'send_data' ? {} : ev.toolName === 'remember' ? { scope: ev.args?.scope === 'everywhere' ? 'everywhere' : 'site' } : ev.args;
      const step = traceStep(state.trace, { id: ev.toolCallId, tool: ev.toolName, args: args ?? {} });
      tracePhase(state.trace, { kind: 'tool', label: stepFor(ev.toolName)[1], step: state.trace.steps.length - 1, at: step.at });
    }
  } else if (ev.type === 'tool_execution_end') {
    finishToolCard(ev);
    if (state.trace) {
      traceResult(state.trace, ev.toolCallId, { ok: !ev.isError, output: textOf(ev.result), summary: ev.result?.details?.summary || (ev.isError ? stepFor(ev.toolName)[3] : undefined) });
      const pending = state.trace.steps.findLastIndex((s) => s.tool && s.ms == null);
      tracePhase(state.trace, pending < 0 ? { kind: 'model', label: 'Model is thinking' }
        : { kind: 'tool', label: stepFor(state.trace.steps[pending].tool)[1], step: pending });
    }
  }
}

// The skill shares one shortlist and one export across its batches.
async function presentTable(args) {
  const run = state.creatorRun;
  if (!run) return makeTable(args);
  await run.check();
  const { CREATOR_LIMIT, creatorResults } = run.scripts;
  const firstBatch = !run.records.size;
  const { columns, rows, cards } = creatorResults(args, run.links, run.records, run);
  const count = cards.filter((card) => card.type === 'creator').length;
  const summary = count === 1 ? '1 creator' : `${count} creators`;
  let more = ' ' + run.queue.remaining();
  if (firstBatch && state.evidence.size) {
    more += ' Before another paid lookup, check missing facts with search_evidence. Use read_evidence at the returned offset to verify them.';
  }
  if (count < CREATOR_LIMIT) {
    more += ` Aim for ${CREATOR_LIMIT} unless the user requested fewer. Add missing people from the results. Never pad or resend unchanged rows.`;
    more += run.scripts.discoveryHints(run, cards);
  }
  if (!rows.length) {
    if (run.tableId) {
      state.tables.get(run.tableId)?.close?.();
      state.tables.delete(run.tableId);
    }
    run.tableId = null;
    return { summary, creatorCards: cards,
      result: `${summary} shown. No creator qualifies for export yet. Keep unverified leads separate. Continue checking the strongest matches within budget.${more}` };
  }
  const table = makeTable({ columns, rows }, run.tableId);
  run.tableId = table.tableId;
  return { ...table, result: table.result + more, creatorCards: cards, summary };
}

// Resolve the exact destination before asking. The same site can have
// ordinary links and links that take an action.
async function openPage({ url, tab: tabRef }, signal, ask = approve) {
  const target = await bindTarget('open_page', { tab: tabRef }, signal);
  const tab = target.tab;
  if (!tab?.id) throw new Error('There is no tab to work on.');
  let to;
  try {
    to = new URL(String(url ?? '').trim(), /^https?:/.test(tab.url ?? '') ? tab.url : undefined);
  } catch {
    throw new Error(`"${url}" is not a web address. Give a full address such as https://example.com/page.`);
  }
  if (!/^https?:$/.test(to.protocol)) throw new Error('Only web pages can be opened: an address that starts with https:// or http://.');
  const changesSite = siteOf(to.href) !== siteOf(tab.url);
  await ask({ kind: 'open', url: to.href, ...(target.attached ? { tab: tabRef, tabTitle: target.entry.title, tabSite: target.entry.origin } : {}) }, { target, signal });
  await assertTarget(target, signal);
  const moved = await navigateTab(tab.id, to.href, target.attached ? { attachment: target.entry, repin: changesSite } : undefined);
  if (moved.detached) throw new Error(moved.detached);
  const now = moved.tab;
  const rawAddress = now?.url || to.href;
  const address = target.attached ? tameTabAddress(rawAddress) : rawAddress;
  const label = target.attached ? ` in your ${tameTabAddress(hostOf(rawAddress || target.entry.origin))} tab` : '';
  const title = target.attached ? tameTabTitle(now?.title || 'untitled') || 'untitled' : now?.title || 'untitled';
  const short = target.attached ? tameTabAddress(shortAddress(rawAddress)) : shortAddress(rawAddress);
  return { result: `Opened “${title}” — ${address}. Read the page before doing anything on it.`, summary: `Opened ${short}${label}` };
}

// A site suggestion lets the task continue. Only the user's Save button
// writes it. A preference for every site still waits for approval.
async function rememberNote({ note, scope }) {
  const accountId = import.meta.cloudEnabled && state.cloudMemoryOwner?.(true);
  if (!state.settings.memory) throw new Error('Memory is off.');
  const text = noteText(note);
  if (!text) throw new Error('The note is empty.');
  if (scope === 'everywhere') {
    await approve({ kind: 'note', note: text });
    if (!state.settings.memory) throw new Error('Memory is off.');
    const saved = await saveNote({ text, accountId, origin: null });
    return { result: 'Saved.', summary: `Remembered everywhere: “${saved.text}”` };
  }
  const origin = state.memoryOrigin;
  if (!origin) throw new Error('This page is not a website, so there is nothing to attach the note to.');
  if (await hasSiteNote(origin, text)) return { result: 'Already saved.', summary: `Already saved for ${hostOf(origin)}.` };
  return {
    result: 'Suggested in chat. Only the user can save it. Continue the task without waiting.',
    summary: 'Suggested a site note',
    // The chat may belong to another account by the time the user presses Save, so its owner is fixed here.
    siteNote: { origin, text, ...(accountId && { accountId }) },
  };
}
