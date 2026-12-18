// Sparse, chat-local vectors. The second pass looks for words used together
// with the query in this corpus. A related passage is only a lead.
const words = text => text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
const noise = new Set('the and with from that this for are was you have your can will http https com www title content url'.split(' '));

export function vector(text) {
  const counts = new Map();
  for (const word of words(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

export function rank(chunks, query, seed) {
  const terms = seed?.counts ?? vector(query.slice(0, 300));
  if (!terms.size) return [];
  const frequency = new Map();
  for (const { counts } of chunks) {
    for (const term of counts.keys()) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }
  const weight = term => 1 + Math.log((chunks.length + 1) / (frequency.get(term) + 1));
  const neighbors = new Map();
  const hits = [], candidates = [];
  for (const chunk of chunks) {
    if (seed && chunk.text === seed.text) continue;
    if (seed?.entry && chunk.entry === seed.entry && chunk.start === seed.start &&
        chunk.offset < seed.offset + seed.text.length && seed.offset < chunk.offset + chunk.text.length) continue;
    let dot = 0, norm = 0;
    for (const [term, count] of chunk.counts) {
      const value = (1 + Math.log(count)) * weight(term);
      norm += value * value;
      if (terms.has(term) && (!seed || !noise.has(term))) dot += value * weight(term) * (1 + Math.log(terms.get(term)));
    }
    if (!dot) {
      if (!seed && norm) candidates.push({ chunk, norm });
      continue;
    }
    const score = dot / Math.sqrt(norm);
    hits.push({ ...chunk, score });
    if (!seed) for (const term of chunk.counts.keys()) {
      if (term.length > 2 && !noise.has(term) && frequency.get(term) > 1 && !terms.has(term))
        neighbors.set(term, (neighbors.get(term) ?? 0) + score);
    }
  }
  // Limit expansion to the strongest shared context. Literal matches always
  // come first, even if many loosely related results exist.
  const context = new Map([...neighbors].sort((a, b) => b[1] - a[1]).slice(0, 32));
  let length = 0;
  for (const [term, score] of context) length += (score * weight(term)) ** 2;
  if (length) for (const { chunk, norm } of candidates) {
    let dot = 0, shared = 0;
    for (const [term, count] of chunk.counts) if (context.has(term)) {
      dot += (1 + Math.log(count)) * context.get(term) * weight(term) ** 2;
      shared++;
    }
    const score = dot / Math.sqrt(norm * length);
    if (shared >= 2 && score >= 0.18) hits.push({ ...chunk, related: true, score });
  }
  const seen = new Set();
  return hits.sort((a, b) => Number(!!a.related) - Number(!!b.related) || b.score - a.score)
    .filter(hit => !seen.has(hit.text) && seen.add(hit.text));
}
