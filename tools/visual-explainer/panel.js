// Resolve against the chat before approval. Only a short quoted passage
// or the specific cited row goes to the player, never the full dataset.
function reference({ id, quote, row }, { passage, table }) {
  if (!quote && !row) {
    if (id === 'example') return 'Illustrative example';
    if (id === 'user') return 'User-provided information';
  }
  if (/^E\d+$/.test(id) && quote && !row) {
    const label = passage(id, quote);
    if (label) return label.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').slice(0, 240) + ' · “' + quote + '”';
    throw new Error('Check the exact quote against ' + id + ' with read_evidence.');
  }
  if (/^t\d+$/.test(id) && row && !quote) {
    const data = table(id);
    const cells = data?.rows[row - 1];
    if (!cells) throw new Error('Check the table ID and row with read_table.');
    const text = data.columns.map((key, i) => key + ' = ' + (cells[i] ?? '')).join(' · ');
    if (text.length > 600) throw new Error('Use a narrower table or cite an evidence passage.');
    return id + ' row ' + row + ' · ' + text.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ');
  }
  throw new Error('Cite an E result with quote, a t table with row, user or example.');
}

export default async function explain(args, { timeline, describeAct, sources, approve, open }) {
  const input = structuredClone(args);
  const story = timeline(input);
  const notes = story.acts.map(act => act.sources.map(source => reference(source, sources)));
  const preview = [story.title, ...story.acts.map((act, i) => describeAct(act, notes[i]))];
  await approve('Open a ' + story.duration + '-second visual explainer in a new tab?', { preview });
  await open({ layout: 'explainer', input, notes });
  return { summary: 'Opened visual explainer', result: 'Opened a paused ' + story.duration + '-second presentation. The user can play or record it. No recording has started.' };
}
