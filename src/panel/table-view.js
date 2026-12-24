// All preview choices are column indexes. Neither a hint nor a sort changes
// the source table or its row numbers (used by read_table and add_columns).
export function previewColumns({ columns, rows }, pins, skill, model) {
  const chosen = [];
  for (const names of [pins, skill, model]) {
    if (!Array.isArray(names)) continue;
    for (const name of names.slice(0, 3)) {
      if (typeof name !== 'string') continue;
      const index = columns.includes(name) ? columns.indexOf(name) : columns.indexOf(name.trim());
      if (index >= 0 && !chosen.includes(index)) chosen.push(index);
    }
  }
  const score = (name, i) => {
    const sample = rows.slice(0, 10).map(row => String(row[i] ?? '').trim()).filter(Boolean);
    if (!sample.length) return -5;
    if (/^(url|link|id|description|notes?|profile|image)$/i.test(name) || sample.every(v => /^https?:\/\//i.test(v))) return -3;
    if (/^(name|title|product|item|creator|stay|property|company|opportunity|issue)$/i.test(name)) return 4;
    if (sample.some(v => v.length > 44)) return -1;
    return /price|cost|date|rating|deadline|total|amount|followers|score/i.test(name) || sample.every(v => /\d/.test(v)) ? 2 : 1;
  };
  const rest = columns.map((name, i) => ({ i, score: score(name, i) })).filter(({ i }) => !chosen.includes(i));
  if (columns.length > 3) rest.sort((a, b) => b.score - a.score);
  return [...chosen, ...rest.map(({ i }) => i)].slice(0, 3);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const numeric = /^[$€£]?[-+]?\d+(?:,\d{3})*(?:\.\d+)?%?$/;
const number = value => Number(value.replace(/[$€£,%]/g, ''));

export function tableMatches(rows, search, column, direction) {
  const query = search.trim().toLowerCase();
  const matches = query ? rows.filter(row => row.some(value => String(value).toLowerCase().includes(query))) : rows.slice();
  if (column == null) return matches;
  const value = row => String(row[column] ?? '').trim();
  // Choose one comparison for the entire column so mixed values sort consistently.
  const numbers = matches.every(row => !value(row) || numeric.test(value(row)));
  return matches.sort((a, b) => {
    const x = value(a), y = value(b);
    if (!x || !y) return Number(!x) - Number(!y);
    return direction * (numbers ? number(x) - number(y) : collator.compare(x, y));
  });
}
