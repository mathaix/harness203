// Loaded only by the build and the file picker. Treat YAML scalars as text
// (including versions and numeric names), and never expand aliases.
import { parsePanel } from './panel-spec.js';
import { parseDocument, stringify } from 'yaml';
import { buildSkill } from './agentskills.js';

// Older single-file imports read these keys case-insensitively and
// treated a one-line description as plain text. Still use the YAML
// parser so duplicate keys, aliases and malformed layouts stay errors.
function readHeader(source, legacy) {
  const read = (yaml) => parseDocument(yaml, { schema: 'failsafe', stringKeys: true, prettyErrors: false });
  if (legacy) source = source.replace(/^(name|description|servers|allowed-tools)(?=[ \t]*:)/gim, (key) => key.toLowerCase());
  let doc = read(source);
  if (legacy && doc.errors.some((e) => e.code === 'BLOCK_AS_IMPLICIT_KEY')) {
    const quoted = source.replace(/^description[ \t]*:[ \t]*([^\s"'[{&*!|>].*:[ \t]+.*)$/m,
      (_, value) => 'description: ' + JSON.stringify(value.trim()));
    doc = read(quoted);
  }
  if (doc.errors.length || doc.warnings.length) throw new Error('Invalid YAML in the skill header. Check the field names, indentation and quotes.');
  const head = doc.toJS({ maxAliasCount: 0 });
  if (legacy && Array.isArray(head?.['allowed-tools']) && head['allowed-tools'].every((tool) => typeof tool === 'string')) {
    head['allowed-tools'] = head['allowed-tools'].join(' ');
  }
  return head;
}

export function parseSkill(text, { legacy = false } = {}) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > 200_000) throw new Error('That file is too big to be a skill.');
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = src.match(/^\s*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
  if (!m) throw new Error('That file is not a skill: it must start with a header between two lines of ---, naming the skill and saying what it does.');
  const head = readHeader(m[1], legacy);
  if (!head || typeof head !== 'object' || Array.isArray(head)) throw new Error('The skill header must be a YAML mapping.');
  for (const field of ['name', 'description', 'servers', 'license', 'compatibility', 'allowed-tools']) {
    if (Object.hasOwn(head, field) && typeof head[field] !== 'string') throw new Error(`The skill field “${field}” must be text.`);
  }
  if (Object.hasOwn(head, 'metadata') && (!head.metadata || typeof head.metadata !== 'object' ||
      Array.isArray(head.metadata) || Object.values(head.metadata).some((value) => typeof value !== 'string')))
    throw new Error('Skill metadata must map keys to text values.');
  if (head.compatibility?.length > 500) throw new Error('Keep compatibility to 500 characters or fewer.');

  if (head.metadata?.['harness203-panel'] !== undefined) parsePanel(head.metadata['harness203-panel']);

  // Only copy known header fields. Neither a filename nor YAML can declare
  // a built-in skill, supply executable files or pre-approve tools.
  const header = {};
  for (const key of ['license', 'compatibility', 'allowed-tools', 'metadata']) {
    if (Object.hasOwn(head, key)) header[key] = head[key];
  }
  return buildSkill({ name: head.name, description: head.description, body: m[2], header,
    servers: head.metadata?.['harness203-servers'] ?? head.servers });
}

// Export only the portable skill fields. History, trust and storage IDs stay local.
export function skillMarkdown(skill) {
  const { name, description, body, header = {} } = skill;
  const metadata = { ...header.metadata };
  const servers = [...(skill.servers ?? []), ...(skill.optional ?? []).map((s) => s + '?')];
  if (servers.length) metadata['harness203-servers'] = servers.join(', ');
  const fields = { name, description, ...header };
  if (Object.keys(metadata).length) fields.metadata = metadata;
  return '---\n' + stringify(fields, { lineWidth: 0 }) + '---\n' + body + '\n';
}
