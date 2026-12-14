import { publicLink } from './profiles.js';

const short = (value, size) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, size);

// Firecrawl can return JSON text, structured MCP data, or the page's Markdown.
// Ignore service metadata and suggested tools. Only public web results supply evidence.
export function firecrawlRows(structured, text, pageUrl) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { /* Plain Markdown is valid for scrape. */ }
  for (const payload of [structured, parsed]) {
    const data = payload?.data ?? payload;
    if (!data) continue;
    if (pageUrl) {
      if (typeof data.markdown === 'string') {
        return [{ url: publicLink(data.metadata?.sourceURL) || pageUrl, title: data.metadata?.title, content: data.markdown }];
      }
      continue;
    }
    const rows = data.web ?? (Array.isArray(data) ? data : null);
    if (Array.isArray(rows)) return rows.slice(0, 20).map(row => ({
      url: publicLink(row?.url), title: row?.title, content: row?.markdown || row?.description || row?.content || '',
    })).filter(row => row.url);
  }
  return pageUrl && !parsed && text ? [{ url: pageUrl, content: text }] : [];
}

// Keep the direct URLs and attribution visible even when a long caption
// would crowd the other authors out of the model's context. The panel keeps longer passages locally.
export function searchDigest(run, results) {
  if (!results?.length) return '';
  const sources = run.sources ??= new Map();
  const urls = run.sourceUrls ??= new Map();
  const lines = [];
  const seen = new Set();
  for (const row of results) {
    const url = publicLink(row?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    if (!sources.has(url)) {
      const ref = 'S' + (sources.size + 1);
      sources.set(url, ref);
      urls.set(ref, url);
    }
    run.links.add(url);
    const text = String(row.content || row.raw_content || '');
    const facts = text.match(/^- (?:Author|Account|Posted|Published|Followers|View count|Location|Channel):[^\n]+|^## Channel:[^\n]+/gim) ?? [];
    const title = short(row.title, 95);
    let excerpt = short(text.replace(/^# /, ''), 400);
    if (title && excerpt.startsWith(title)) excerpt = excerpt.slice(title.length).trim();
    const handles = [...new Set(text.match(/(?:^|\s)@[\w.-]{1,30}\b/g)?.map(s => s.trim()) ?? [])].slice(0, 6);
    const summary = [sources.get(url), url, short(facts.join(' '), 160), title, short(excerpt, 215)].filter(Boolean).join(' ');
    lines.push([summary, ...handles.filter(h => !summary.includes(h))].join(' '));
    if (lines.length === 20) break;
  }
  const width = Math.floor(5600 / Math.max(1, lines.length));
  return lines.map(line => line.length > width ? line.slice(0, width - 1) + '…' : line).join('\n');
}

// Source numbers refer only to returned URLs in this turn. They never
// authorize a constructed profile or add a URL to the extract allowlist.
export function resolveSources(value, urls) {
  if (!urls || !/\bS\d+\b/.test(value)) return value;
  return value.split(/\s+/).map(word => urls.get(word) ?? word).join(' ');
}

// Point the model back to distinct authors it missed, including posts by
// the same author from separate queries. Only send locally assigned IDs.
export function discoveryHints({ sources, authors, postAuthors, partners }, cards) {
  if (!sources || !authors) return '';
  const listed = new Set(cards.flatMap(c => [c.url, ...c.posts]));
  const groups = [];
  for (const [profile, posts] of authors) {
    if (listed.has(profile) || partners?.has(profile)) continue;
    const urls = [...posts].filter(url => postAuthors?.get(url) === profile && sources.has(url));
    if (!urls.length || urls.some(url => listed.has(url))) continue;
    groups.push(urls.slice(0, 3).map(url => sources.get(url)));
  }
  if (!groups.length) return '';
  const refs = groups.sort((a, b) => b.length - a.length).slice(0, 20).map(ids => ids.join(' '));
  return ' Check these other authors for fit, one group per account: ' + refs.join(', ') + '.';
}


// One long transcript must not crowd the next seven sources out. Author
// and publication details often follow a long YouTube description.
export function readDigest(rows) {
  const width = Math.floor(4800 / Math.min(8, rows.length));
  return rows.slice(0, 8).map(row => {
    const body = String(row?.raw_content || row?.content || '');
    const meta = body.match(/^- (?:\*\*)?(?:Author|Account|Channel|Published|View count|Followers|Location):[^\n]*/gim) ?? [];
    const content = [publicLink(row?.url), row?.title, short(meta.join(' '), 250), body].filter(Boolean).join('\n');
    return content.length > width ? content.slice(0, width - 1) + '…' : content;
  }).join('\n\n');
}
