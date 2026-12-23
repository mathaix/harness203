// Recognises JavaScript libraries and looks up their known flaws. The list is Retire.js data that
// scripts/update-security.mjs writes and a person reviews. It is loaded only when a check runs.
const ORDER = ['critical', 'high', 'medium', 'low'];
const parts = (v) => String(v).split(/[.-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : p));

// 1.10 is newer than 1.9, and 3.0.0 is newer than 3.0.0-beta1.
export function isAtLeast(a, b) {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const l = x[i] ?? 0;
    const r = y[i] ?? 0;
    if (l === r) continue;
    if (typeof l !== typeof r) return typeof l === 'number';
    return l > r;
  }
  return true;
}

const flawsOf = (library, version) => library.flaws.filter((f) => !isAtLeast(version, f.below) && (!f.from || isAtLeast(version, f.from))).sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));

const first = (text, list, wrap = (p) => p) => {
  for (const p of list) {
    const version = new RegExp(wrap(p)).exec(text)?.[1];
    if (version && /^\d/.test(version)) return version.replace(/\.min$/, '').slice(0, 30);
  }
  return '';
};

// scripts: [{ url, where, source }], where a null source is checked by its address alone.
// budget: a page can serve a script made to match slowly, so the check gives up between patterns.
// ponytail: one pattern cannot be stopped partway. Long runs of blanks and stars, which are what slow
// these patterns down, are cut short first. Move this to a worker if a real page still takes seconds.
export function findLibraries(scripts, { updated, libraries }, { budget = 4000, now = Date.now } = {}) {
  const end = now() + budget;
  const found = new Map();
  let skipped = 0;
  for (const { url, where, source } of scripts) {
    let file = '';
    try { file = new URL(url).pathname; } catch { /* a script written into the page has no address */ }
    const text = (source ?? '').replace(/[!*\s/]{200,}/g, (run) => run.slice(0, 200));
    let whole = source != null && text.length <= 5_000_000;
    for (const library of libraries) {
      let version = file && (first(url, library.uri) || first(file.split('/').pop(), library.filename, (p) => `^${p}$`));
      if (!version && whole) {
        if (now() > end) whole = false;
        else version = first(text, library.content);
      }
      if (version) found.set(`${library.name} ${version}`, { name: library.name, version, where, flaws: flawsOf(library, version) });
    }
    if (!whole) skipped++;
  }
  return { updated, skipped, found: [...found.values()].sort((a, b) => b.flaws.length - a.flaws.length).slice(0, 25) };
}
