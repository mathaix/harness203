// What the panel knows while it is open, and the saved settings behind it.
import { CHATGPT, localServerFor, migrateProfiles, readsPictures, resolveActive } from './providers.js';
import { evidenceStore } from './evidence.js';
import { store } from './store.js';
import { CREATORS } from './creator-servers.js';
import { hostOf } from './urls.js';

const DEFAULTS = { autoApprove: false, dev: false, memory: true, traces: true, history: true, realInputSites: [] };

// The worker shares grant checks. Let esbuild drop the unused panel state there.
export const state = /* @__PURE__ */ (() => ({
  providers: [],
  active: null, // { providerId, modelId }
  servers: [],
  destinations: [],
  settings: { ...DEFAULTS },
  trace: null, // the run being recorded
  routines: [],
  agentSkills: [], // agent skills added from a file
  agentSkillsOff: [], // names of agent skills switched off
  builtinSkills: [], // agent skills that ship with the extension
  previewColumns: null, // preferred columns from the active skill
  tablePanel: null, // active skill layout for make_table in this turn
  creatorRun: null, // one turn, discarded even on Stop
  skillServers: new Set(), // ids of tool servers an approved skill may call unasked, for this turn only
  chatSkills: new Set(), // agent skills allowed for this chat, while the tab stays on this website
  fullAccess: false, // the user turned questions off for this chat. Never saved, and New chat ends it
  workSites: new Set(), // the websites Full access covers in this chat
  chatServers: new Set(), // ids of tool servers allowed for this chat, while the tab stays on this website
  lastTrace: '', // id of the latest run's trace, which feedback is tied to
  pageHas: {}, // what the page holds right now (a video, …), for tools offered only then
  securityReview: false, // read-only until this turn ends
  loadedSkills: new Map(), // skills the user allowed and the model loaded in this turn
  pickedSkills: new Map(), // skills the user picked: name -> what was picked. Allowed once, for this turn
  canvas: null, // private channel to the last grid opened in this chat
  evidence: evidenceStore(),
  tables: new Map(), // tables extracted in this chat: id -> { table, redraw, close }
  tableSeq: 0,
  rec: null, // a routine being recorded: { steps, tabId, url, startUrl, startTitle }
  runApproved: false, // true while a routine the user approved is running
  runOrigins: new Set(), // origins the approved routine itself visited when recorded
  memoryOrigin: '', // the site the model was last told it is on, even if the user navigates
  carry: '', // what was done without the model since its last turn, told to it next time
  site: null, // the website the tab is on; null until the tab is first seen
  conn: null,
  agent: null,
  agentConn: null,
  busy: false,
  runController: null, // Stop also covers replay and approvals outside the model loop
  selections: [],
  lookAtSelection: false, // the next look is a picture of what is selected, for this turn only
  attachedTabs: new Map(), // tabId -> { tabId, origin, url, title } (in-memory only, never persisted)
  toolServers: new Map(), // id -> ToolServer
  toolLabels: new Map(), // tool name -> what to call it in the chat
  bubble: null, // assistant bubble being streamed into
  cards: new Map(), // toolCallId -> card
  tab: null,
}))();

export async function loadStore() {
  const s = await store.get(['providers', 'activeModel', 'profiles', 'activeProfileId', 'servers', 'destinations', 'settings', 'routines', 'skills', 'agentSkills', 'agentSkillsOff']);
  if (!s.providers && s.profiles?.length) {
    // Saved by an earlier version, one entry per model. Regroup once.
    const moved = migrateProfiles(s.profiles, s.activeProfileId);
    s.providers = moved.providers;
    s.activeModel = moved.active;
    await store.set({ providers: s.providers, activeModel: s.activeModel });
    await store.remove(['profiles', 'activeProfileId']);
  }
  if (!s.routines && s.skills) {
    // Routines were saved as "skills" before agent skills existed. Move them once.
    s.routines = s.skills;
    await store.set({ routines: s.routines });
    await store.remove('skills');
  }
  state.providers = s.providers ?? [];
  // Update old default labels in memory without rewriting stored credentials.
  for (const p of state.providers) {
    if (p.auth === 'chatgpt') p.name = (p.name || CHATGPT.name).replace(/^ChatGPT plan(?= \d+$|$)/, CHATGPT.name);
  }
  state.active = s.activeModel ?? null;
  state.servers = s.servers ?? [];
  state.destinations = s.destinations ?? [];
  state.routines = s.routines ?? [];
  state.agentSkills = (s.agentSkills ?? []).map((skill) => ({
    ...skill, servers: skill.servers ?? [], optional: skill.optional ?? [],
  }));
  state.agentSkillsOff = [...new Set((s.agentSkillsOff ?? []).map((name) => ['local-creators', 'find-local-creators'].includes(name) ? CREATORS : name))];
  state.settings = { ...DEFAULTS, ...(s.settings ?? {}) };
}

// Change some settings and keep the rest.
export const saveSettings = (patch) => store.set({ settings: { ...state.settings, ...patch } });

// The model in use, in the shape the engine connects with.
export function current() {
  const cur = resolveActive(state.providers, state.active);
  if (!cur) return null;
  return modelProfile(cur.provider, cur.modelId);
}

export function modelProfile(provider, modelId) {
  if (provider.auth === 'chatgpt') {
    return { providerId: provider.id, name: provider.name, api: provider.api, baseUrl: provider.baseUrl, planId: provider.slot, modelId, pictures: false };
  }
  return { providerId: provider.id, name: provider.name, api: provider.api, baseUrl: provider.baseUrl, apiKey: provider.apiKey, modelId, pictures: readsPictures({ ...provider, modelId }) };
}

// Add a plain-language hint to errors whose cause is known.
export function explain(message, profile = current()) {
  if (profile?.planId) {
    // Pi and the OpenAI client both prefix HTTP errors with the status.
    return message.replace(/^OpenAI API error \((\d{3})\): (?:\1 )?(.+)$/, '$2 (HTTP $1)');
  }
  const local = /\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(profile?.baseUrl ?? '');
  if (local && /\b403\b/.test(message) && localServerFor(profile)?.key === 'ollama')
    return `${message}\n\nOllama refused this extension. Open Settings, edit this provider and refresh the model list for the restart command.`;
  if (local && /\b403\b/.test(message))
    return 'The local server refused access. Check its access settings and API key.';
  if (local && /failed to fetch|networkerror|connection error|could not reach/i.test(message))
    return `${message}\n\nNothing answered at ${profile.baseUrl}. Check that the local model server is running.`;
  // A provider's refusal arrives as a number and some code. Say what it means first.
  const who = profile?.name || 'The provider';
  const means = {
    401: `${who} did not accept the key. Check that you copied the entire API key for this provider and try again.`,
    402: `${who} says this account has no credit left. Add credit with ${who}, then try again.`,
    429: `${who} is asking to slow down, or this account has reached its limit. Wait a moment, then try again.`,
  }[message.match(/^\s*(\d{3})\b/)?.[1]];
  if (!means) return message;
  const said = message.match(/"message"\s*:\s*"([^"]+)"/)?.[1];
  return said ? `${means}\n\nIt said: ${said}` : means;
}

// Which model a trace was made with. Never the key.
export function modelInfo() {
  const p = current();
  return p ? { provider: p.name, host: hostOf(p.baseUrl), api: p.api, model: p.modelId } : null;
}
