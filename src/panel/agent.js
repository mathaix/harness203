// The model, the agent loop and its tools, put together for the panel.
import { TOOLS as FOLDER_TOOLS } from '../generated/tools.panel.js';
import { saveSkill, skillLines, skillsOn, useSkill } from './agentskills-ui.js';
import { approve } from './approve.js';
import { showHtml } from './cards.js';
import { isSiteRealInputEnabled, isWatchingTab, readConsole, readNetwork } from './cdp.js';
import { addNote, addToolCard, finishToolCard, renderAssistant, stepFor } from './chat.js';
import { clip } from './dom.js';
import { connect, createAgent, systemPrompt, textOf } from './engine.js';
import { replyError } from './model-stream.js';
import { saveNote } from './memory.js';
import { current, explain, state } from './state.js';
import { assertTarget, bindTarget, callPageTool, clickAtVerified, clickLocatedElement, goBack, lookAtPage, navigateTab, page } from './tab.js';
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
  return {
    console: async (opts) => { await assertTarget(target, signal); return readConsole(tab.id, opts, tab.url); },
    network: async (opts) => { await assertTarget(target, signal); return readNetwork(tab.id, opts, tab.url); },
    clickAt: (x, y, opts) => clickAtVerified(x, y, opts, target, signal),
    pointInfo: (x, y) => page({ type: 'pointInfo', x, y, expected: target.expected }, { tabId: tab.id }),
    clickLocated: (opts) => clickLocatedElement(opts, target, signal),
  };
}

// Offer only local reads as new data arrives. Do not refresh live page
// capabilities, permissions or connected servers in the middle of a turn.
function researchTools() {
  const records = state.tables.size + state.evidence.catalog().filter(e => e.columns).length;
  const evidence = records > 0 || state.evidence.size > 0 || [...state.toolServers.values()].some(s => s.status === 'ready');
  const has = { evidence, records: records > 0, comparison: records > 1 };
  return folderTools(FOLDER_TOOLS.filter(t => Object.hasOwn(has, t.manifest.applies)), { has });
}

function buildTools() {
  const tools = pageTools({ bindTarget, callPage: callPageTool, approve, keepTable, tableFor, appendRows, multiTab: state.attachedTabs.size > 0 });
  // A picture of the page is offered only while the user has looking switched on. A model that
  // cannot read pictures is told so when it asks for one (tab.js).
  const canLook = state.settings.look !== false;
  tools.push(...browserTools({ openPage, goBack, look: lookAtPage, multiTab: state.attachedTabs.size > 0 }).filter((t) => t.name !== 'look' || canLook));
  const realInput = isSiteRealInputEnabled(state.tab?.url);
  const watching = isWatchingTab(state.tab?.id);
  tools.push(
    ...folderTools(FOLDER_TOOLS, {
      bindTarget,
      callPage: callPageTool,
      approve,
      has: { ...state.pageHas, realInput, watching },
      live: (target, signal) => {
        const url = target.tab.url;
        const on = isSiteRealInputEnabled(url) || isWatchingTab(target.tab.id);
        return { cdp: on ? cdpSdk(target, signal) : null, site: hostOf(url), topOrigin: siteOf(url) };
      },
    }),
  );
  tools.push(...researchTools());
  tools.push(...panelTools({ readTable, addColumns, makeTable: presentTable, showHtml }));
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
  return tools;
}

export function ensureAgent() {
  const conn = getConn();
  if (!conn) return null;
  if (!state.agent || state.agentConn !== conn) {
    const messages = state.agent?.state.messages;
    state.agent = createAgent({ conn, tools: buildTools(), additionalTools: researchTools, messages: messages?.length ? messages : undefined, systemPrompt: systemPrompt(skillLines()) });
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
  const prompt = systemPrompt(skillLines());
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
      const step = traceStep(state.trace, { id: ev.toolCallId, tool: ev.toolName, args: ev.args ?? {} });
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
    if (run.tableId) state.tables.delete(run.tableId);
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
async function openPage({ url, tab: tabRef }, signal) {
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
  await approve({ kind: 'open', url: to.href, ...(target.attached ? { tab: tabRef, tabTitle: target.entry.title, tabSite: target.entry.origin } : {}) }, { target, signal });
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

// The model's remember tool. A note for one site is saved straight away: it can
// only affect later chats on that same site. A note for every site crosses from
// one site to all the others, so the user is asked first.
async function rememberNote({ note, scope }) {
  const text = String(note ?? '').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('The note is empty.');
  if (scope === 'everywhere') {
    await approve({ kind: 'note', note: clip(text, 300) });
    const saved = await saveNote({ text, origin: null });
    return { summary: `Remembered everywhere: “${saved.text}”` };
  }
  const origin = siteOf(state.tab?.url);
  if (!origin) throw new Error('This page is not a website, so there is nothing to attach the note to.');
  const saved = await saveNote({ text, origin });
  return { summary: `Remembered for ${hostOf(origin)}: “${saved.text}”`, siteNoteId: saved.created ? saved.id : undefined };
}
