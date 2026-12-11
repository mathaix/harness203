// History: a plain record of use, for people to read. One entry per question:
// the page it was about, what was asked, and what was reported back.
// entry = { id, traceId, at, url, title, asked, about, reported, did, result, error, model }.
// Traces hold the technical detail of the same runs; history is kept far longer.
import { keptList, store } from './store.js';

// 500 entries, or 2.5 million characters together, to stay inside extension storage.
const kept = keptList('history', 500, 2_500_000);

export const loadHistory = kept.load;
export const addEntry = kept.add;
export const clearHistory = kept.clear;

export async function removeEntry(id) {
  await store.set({ history: (await loadHistory()).filter((e) => e.id !== id) });
}
