// Agent skills: instructions for one kind of task, which the model loads when a
// request matches. A skill is a SKILL.md file: a front-matter header with name,
// description and our own `servers` list, then Markdown instructions.
//   ---
//   name: tidy-recipe
//   description: One sentence: what it does and when to use it.
//   servers: Recipes, Shops?
//   ---
//   Markdown instructions…
// A server name ending in ? is optional: the skill works without it.
// Kept free of browser APIs so build.mjs can use it to bundle the built-in skills.

const LIMITS = { name: 64, description: 300, body: 20000 };

const unquote = (v) => v.replace(/^(["'])(.*)\1$/, '$2');

// Validate and build a skill directly from fields (without YAML quote-stripping, so
// descriptions or titles that start and end with quotes stay untouched).
export function buildSkill({ name: rawName, description: rawDesc, servers: rawServers = '', body: rawBody }) {
  const name = String(rawName ?? '').trim();
  if (!name) throw new Error('That skill has no name in its header.');
  if (name.length > LIMITS.name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
    throw new Error(`The skill's name “${name.slice(0, 80)}” must be lowercase letters, digits and hyphens, at most ${LIMITS.name} characters.`);
  const description = String(rawDesc ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.description);
  if (!description) throw new Error('That skill has no description in its header, so the model would not know when to use it.');
  const rawList = Array.isArray(rawServers) ? rawServers : String(rawServers ?? '').split(',');
  const listed = [...new Set(rawList.map((s) => String(s).trim().slice(0, 61)).filter((s) => s && s !== '?'))].slice(0, 8);
  const servers = listed.filter((s) => !s.endsWith('?')).map((s) => s.slice(0, 60));
  const optional = listed.filter((s) => s.endsWith('?')).map((s) => s.slice(0, -1).trim().slice(0, 60));
  const body = String(rawBody ?? '').replace(/\r\n?/g, '\n').trim().slice(0, LIMITS.body);
  if (!body) throw new Error('That skill has no instructions after its header.');
  return { name, description, servers, optional, body };
}

// Read a SKILL.md. Only `key: value` lines are read from the header; unknown keys
// are ignored, so skills written for other tools load unchanged. Throws a plain
// message when the file is not a skill.
export function parseSkill(text) {
  const src = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const m = src.match(/^\s*---\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
  if (!m) throw new Error('That file is not a skill: it must start with a header between two lines of ---, naming the skill and saying what it does.');
  const head = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z_-]+)\s*:\s*(.*)$/);
    if (kv) head[kv[1].toLowerCase()] = unquote(kv[2].trim());
  }
  return buildSkill({ name: head.name, description: head.description, servers: head.servers, body: m[2] });
}

// "tidy-recipe" as a person would read it: "Tidy recipe".
export const skillTitle = (name) => {
  const s = String(name).replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const MAX_SKILL_VERSIONS = 10;

const normList = (list) => (list ?? []).map((s) => String(s).trim());

export function sameSkillContent(a, b) {
  if (!a || !b) return false;
  const eqList = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  return (
    String(a.description ?? '') === String(b.description ?? '') &&
    String(a.body ?? '') === String(b.body ?? '') &&
    eqList(normList(a.servers), normList(b.servers)) &&
    eqList(normList(a.optional), normList(b.optional))
  );
}

// True when `next` introduces any required or optional server not present on `existing`.
export function skillServersExpanded(existing, next) {
  const prev = new Set([...normList(existing?.servers), ...normList(existing?.optional)].map((s) => s.toLowerCase()));
  return [...normList(next?.servers), ...normList(next?.optional)].some((s) => !prev.has(s.toLowerCase()));
}

function snapshotOf(skill, now) {
  return {
    version: skill.version ?? 1,
    description: skill.description,
    servers: [...(skill.servers ?? [])],
    optional: [...(skill.optional ?? [])],
    body: skill.body,
    savedAt: skill.updatedAt ?? skill.addedAt ?? now,
    ...(skill.restoredFrom ? { restoredFrom: skill.restoredFrom } : {}),
  };
}

// Update a user-added skill in place while archiving its previous version for easy revert.
export function updateSkillRecord(existing, next, now = Date.now()) {
  const prevVersion = existing.version ?? 1;
  const history = [snapshotOf(existing, now), ...(existing.history ?? [])].slice(0, MAX_SKILL_VERSIONS);
  const { restoredFrom: _ignored, ...rest } = existing;
  return {
    ...rest,
    ...next,
    version: prevVersion + 1,
    updatedAt: now,
    history,
  };
}

// Revert a skill to a saved prior version (defaulting to the most recent prior snapshot).
// The replaced version is also archived into history so reverting is itself reversible.
export function revertSkillRecord(existing, targetVersion, now = Date.now()) {
  const list = existing.history ?? [];
  const snap = targetVersion == null ? list[0] : list.find((h) => h.version === targetVersion);
  if (!snap) throw new Error(`Version v${targetVersion ?? '?'} was not found for “${existing.name}”.`);
  const prevVersion = existing.version ?? 1;
  const history = [snapshotOf(existing, now), ...list].slice(0, MAX_SKILL_VERSIONS);
  return {
    ...existing,
    description: snap.description,
    servers: [...(snap.servers ?? [])],
    optional: [...(snap.optional ?? [])],
    body: snap.body,
    version: prevVersion + 1,
    restoredFrom: snap.version,
    updatedAt: now,
    history,
  };
}

// Compute a short, plain-language summary of what changed between two versions of a skill.
function diffLines(beforeText, afterText) {
  const a = String(beforeText ?? '').split('\n');
  const b = String(afterText ?? '').split('\n');
  // Keep DP bounded on very large skills by falling back to simple removed/added lines.
  if (a.length * b.length > 40_000) {
    return [...a.map((text) => ({ kind: 'removed', text })), ...b.map((text) => ({ kind: 'added', text }))];
  }
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) ops.push({ kind: 'same', text: a[i++] }), j++;
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ kind: 'removed', text: a[i++] });
    else ops.push({ kind: 'added', text: b[j++] });
  }
  while (i < m) ops.push({ kind: 'removed', text: a[i++] });
  while (j < n) ops.push({ kind: 'added', text: b[j++] });
  return ops.filter((op) => op.kind !== 'same');
}

const serverLabelList = (s) => [...normList(s?.servers), ...normList(s?.optional).map((n) => `${n} (optional)`)];

export function summarizeSkillChanges(prev, next) {
  const descriptionChanged = String(prev?.description ?? '') !== String(next?.description ?? '');
  const prevServers = serverLabelList(prev);
  const nextServers = serverLabelList(next);
  const serversChanged = prevServers.map((s) => s.toLowerCase()).join('|') !== nextServers.map((s) => s.toLowerCase()).join('|');
  const bodyChanged = String(prev?.body ?? '') !== String(next?.body ?? '');
  const fields = [];
  if (descriptionChanged) fields.push('description');
  if (serversChanged) fields.push('tool servers');
  if (bodyChanged) fields.push('instructions');
  const bodyDiff = bodyChanged ? diffLines(prev?.body, next?.body) : [];
  return { fields, descriptionChanged, serversChanged, bodyChanged, prevServers, nextServers, bodyDiff };
}
