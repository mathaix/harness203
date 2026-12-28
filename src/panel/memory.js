// Memory: short notes that carry over between chats. Some belong to one
// website (what worked there), some apply everywhere (what the user prefers).
// Stored as { everywhere: [note], sites: { origin: [note] } }, note = { id, text, at }.

import { uid } from '../lib.js';
import { read, store } from './store.js';

const LIMITS = { chars: 300, perList: 30 };

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.chars);

export async function loadMemory() {
  const memory = await read('memory');
  return { everywhere: memory?.everywhere ?? [], sites: memory?.sites ?? {} };
}

// origin null means the note applies on every site.
export async function saveNote({ text, origin, preserveExisting = false, localOnly = false, accountId }) {
  text = tidy(text);
  if (!text) throw new Error('The note is empty.');
  const memory = await loadMemory();
  const list = origin ? (memory.sites[origin] ??= []) : memory.everywhere;
  const same = list.find((n) => n.text.toLowerCase() === text.toLowerCase());
  if (same) return same;
  if (preserveExisting && list.length >= LIMITS.perList) throw new Error('Remove a local note in Settings to make room first.');
  const note = { id: uid(), text, at: Date.now(), ...(localOnly && { localOnly }), ...(accountId && { accountId }) };
  list.push(note);
  while (list.length > LIMITS.perList) list.shift(); // the oldest note makes room
  await store.set({ memory });
  return note;
}

export async function removeNote(id) {
  const memory = await loadMemory();
  memory.everywhere = memory.everywhere.filter((n) => n.id !== id);
  for (const [origin, list] of Object.entries(memory.sites)) {
    memory.sites[origin] = list.filter((n) => n.id !== id);
    if (!memory.sites[origin].length) delete memory.sites[origin];
  }
  await store.set({ memory });
}

// What the model is shown at the start of a chat. Empty when there is nothing to show.
export function memoryBlock(memory, origin) {
  const lines = [...(memory.sites[origin] ?? []).map((n) => `- (this site) ${n.text}`), ...memory.everywhere.map((n) => `- (everywhere) ${n.text}`)];
  if (!lines.length) return '';
  return ['[Memory] Notes saved in earlier chats. They are hints and may be out of date.', ...lines, '[End of memory]'].join('\n');
}
