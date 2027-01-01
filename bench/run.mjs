// The benchmark: real tasks on real websites, done by a real model through the built
// extension, each checked by rule. One file per task in bench/tasks. This costs money
// with your provider, and visits the sites named in the tasks.
//
//   npm run bench -- claude-sonnet-5-5                    every task, once
//   npm run bench -- claude-haiku-5-5 --runs 3            three times each
//   npm run bench -- claude-opus-5-5 --only youtube-seek,books-price --ask --headed
//   npm run bench -- claude-haiku-5-5 --suite browser --variant guided
//   npm run bench:report                                  compare the latest run of each model
//
// A task file: { id, site, url, attach?: [{ url, settle_ms? }], instruction, settle_ms?, timeout_s?, expected_tools?, checks }.
// expected_tools names the tools a good run uses; ones left unused are reported as missing calls, not failed. Checks, all of
// which must hold: answer_all (regular expressions, all found in the answer), answer_min_chars,
// answer_has_from_page (JavaScript run in the page giving strings the answer must contain),
// table_min_rows, video_at { seconds, within }, downloads_min, source_url_unchanged, view_links { count, selector, channelQuery or youtubeIds, copies?, delaySeconds?, largeLeft?, orbitSeconds?, oppositeTracks?, mix?, centerCard?, playlist? },
// explainer { seconds, acts, prices } for a paused, evidence-backed opening chart,
// attached_nav_any, attached_final_any, attached_nav_max, answer_or_table_all, table_prices_from_pages.
// ponytail: answers are checked by pattern, not judged for quality; add a judge model if that matters.
//
// The key is read from HARNESS203_KEY_FILE or ~/.harness203-key and is never printed or saved.
import { execFileSync } from 'node:child_process';
import { browserFailures, readBrowserState } from './browser.mjs';
import { variants } from './variants.mjs';
import { saved as readSaved } from '../test/saved.mjs';
import { existsSync, mkdirSync, mkdtempSync, rmSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { approvedMix, canvasCheck } from './canvas.mjs';
import { startStores } from './stores/serve.mjs';

// Everything below runs as the file loads, and a run costs money. So it loads only as the program
// that was started, never as a module some other script imports.
if (!process.argv[1] || realpathSync(process.argv[1]) !== realpathSync(fileURLToPath(import.meta.url))) {
  throw new Error('bench/run.mjs starts a paid benchmark when it loads, so it cannot be imported. Run it: npm run bench -- <model>');
}
const here = path.dirname(fileURLToPath(import.meta.url));
let ext = path.join(here, '..', 'extension');
const PROVIDERS = {
  anthropic: { api: 'anthropic-messages', baseUrl: 'https://api.anthropic.com' },
  openai: { api: 'openai-completions', baseUrl: 'https://api.openai.com/v1' },
  openrouter: { api: 'openai-completions', baseUrl: 'https://openrouter.ai/api/v1' },
};
const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const modelId = args[0];
const provider = PROVIDERS[flag('provider', 'anthropic')];
const runs = Number(flag('runs', 1));
const only = flag('only', '').split(',').filter(Boolean);
const keyFile = process.env.HARNESS203_KEY_FILE || path.join(homedir(), '.harness203-key');
const stop = (why) => (console.error(why), process.exit(2));
// Session ids often append a suffix (sessionid, PHPSESSID). Exclude innocent
// whole names that merely begin with a short sensitive word.
const SENSITIVE_ASSIGNMENT = /((?:^|[?&#;\s"'])(?!(?:keyboard|author)=)[\w.-]*?(?:token|key|secret|auth|sig|signature|session|phpsess|password|code|jwt|credential)\w*=)[^&#\s"'<>]*/gi;
const SENSITIVE_JSON = /("(?!(?:keyboard|author)")[\w-]*?(?:token|key|secret|auth|sig|signature|session|phpsess|password|code|jwt|credential)\w*"\s*:\s*")[^"]*/gi;
const BEARER_TOKEN = /(Bearer\s+)[\w.~+/-]+=*/gi;
// ponytail: path segments such as /reset/<token>/confirm have no reliable name to match.
export const scrubText = (text) => String(text ?? '').replace(SENSITIVE_ASSIGNMENT, '$1[redacted]').replace(SENSITIVE_JSON, '$1[redacted]').replace(BEARER_TOKEN, '$1[redacted]');
export const scrubResult = (value) => Array.isArray(value)
  ? value.map(scrubResult)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrubResult(item)]))
    : typeof value === 'string' ? scrubText(value) : value;

// A layout must open distinct pages from the navigation that was present
// before the model acted. A good-sounding answer is not enough.
function matchesViews(count, links, urls) {
  return urls.length === count && new Set(urls).size === count && urls.every(url => links.includes(url));
}

// Only accept links from the search tool's quoted records. Neither the
// model's final text nor a plausible-looking handle is evidence of a hit.
function channelLinks(output) {
  const links = [];
  for (const line of output.split('\n')) {
    if (!line.startsWith('> ')) continue;
    try {
      const { url } = JSON.parse(line.slice(2));
      if (/^https:\/\/www\.youtube\.com\/(?:@[^/?#]+|channel\/[\w-]+)$/.test(url)) links.push(url);
    } catch { /* The panel can clip the last record. */ }
  }
  return links;
}

// What went wrong, one string per failed check; empty when the task passed.
export function failures(checks, seen) {
  const bad = [];
  const answer = seen.answer || '';
  for (const re of checks.answer_all ?? []) if (!new RegExp(re, 'i').test(answer)) bad.push(`answer lacks /${re}/`);
  if (answer.length < (checks.answer_min_chars ?? 0)) bad.push(`answer shorter than ${checks.answer_min_chars} characters`);
  for (const s of seen.fromPage ?? []) if (!answer.toLowerCase().includes(s.toLowerCase())) bad.push(`answer lacks “${s}” from the page`);
  if (checks.answer_has_from_page && !seen.fromPage?.length) bad.push('nothing to compare with was found on the page');
  // With a catalogue key, a table with shops as columns is as good as one row per shop, and that check says what must be in it.
  if (!checks.table_matches_catalogue && seen.tableRows < (checks.table_min_rows ?? 0)) bad.push(`table has ${seen.tableRows} rows, needs ${checks.table_min_rows}`);
  if (checks.explainer) {
    const { acts, seconds, prices } = checks.explainer;
    const show = seen.explainer;
    if (show?.acts !== acts || show.seconds !== seconds || !show.paused || !show.evidence ||
        !prices.every(price => show.amounts.some(amount => amount.includes(price)))) {
      bad.push('missing paused presentation, chapter count, duration, saved evidence or opening prices');
    }
  }
  if (checks.view_links?.youtubeIds) {
    const expected = checks.view_links.youtubeIds.map(id => 'https://www.youtube.com/embed/' + id);
    if (checks.view_links.appendId) {
      const added = [...expected, 'https://www.youtube.com/embed/' + checks.view_links.appendId];
      const [before, edit, undo] = seen.canvas ?? [];
      if (before?.players?.join() !== expected.join() || edit?.players?.join() !== added.join() ||
          undo?.players?.join() !== expected.join() || edit.audio !== 'signal' || edit.lines !== 1 ||
          before.audio !== '0' || undo.audio !== '0' || undo.lines ||
          !seen.approvals.some(a => a.includes(checks.view_links.appendId) && a.includes('When a video starts or resumes') &&
            a.includes('center it') && a.includes('fade its sound in over 2 s'))) bad.push('expected one media and signal patch followed by undo');
    }
    const { copies, delaySeconds } = checks.view_links;
    const matches = frames => copies
      ? expected.length === 1 && frames.length === copies && frames.every(url => url === expected[0]) &&
        seen.approvals.some(text => text.includes(`Open ${copies} copies of this video`) &&
          text.includes(`Starts are ${delaySeconds} s apart. Only the first copy starts with sound.`))
      : matchesViews(expected.length, expected, frames);
    if (seen.views.length || seen.grids.length !== 1 || !matches(seen.grids[0])) {
      bad.push('expected one Video Grid tab with the requested YouTube embeds and no popup windows');
    }
    if (checks.view_links.playlist && (seen.grids[0]?.join() !== expected.join() ||
        seen.playlist?.button !== 'Play playlist' || seen.playlist.audio !== 'follow' ||
        !seen.approvals.some(a => a.includes('Each ending starts the next video') && a.includes('Center the latest video to start playing.')))) {
      bad.push('expected an ordered playlist with a playback spotlight and Follow center');
    }
    const mix = checks.view_links.mix;
    if (mix) {
      if (seen.grids[0]?.join() !== expected.join() || seen.channelLevels?.join() !== mix.volumes.join() ||
          !seen.approvals.some(text => approvedMix(text, mix))) {
        bad.push('expected the requested player order, initial mixer levels and approved fade times');
      }
    }
    const card = checks.view_links.centerCard;
    if (card) {
      const tiles = seen.orbit ?? [];
      const center = tiles.at(-1);
      if (tiles.length !== expected.length + 1 || center.radius > .005 || center.travel > 1 ||
          center.title !== card.title || center.text !== card.text || seen.audio !== 'mix' ||
          !tiles.slice(0, -1).every(t => t.turn > .001 && t.area > 0 && t.area < center.area && t.upright) ||
          !seen.approvals.some(a => a.includes('on a loop') && a.includes(card.title) && a.includes(card.text))) {
        bad.push('expected the approved score at center, upright players orbiting clockwise and the mixer selected');
      }
    }
    if (checks.view_links.largeLeft) {
      const [first, ...others] = seen.gridBoxes ?? [];
      if (!first || others.length !== copies - 1 || !others.every(b =>
        b.x >= first.x + first.width && b.width >= 200 && b.height >= 200 && b.width * b.height < first.width * first.height)) {
        bad.push('expected the largest player on the left of all other players');
      }
    }
    if (checks.view_links.oppositeTracks) {
      const tracks = seen.orbit ?? [];
      const inside = tracks.slice(0, 4), outside = tracks.slice(4);
      if (tracks.length !== 8 || seen.arrowCount !== 1 || !inside.every(b => b.turn > .001) ||
          !outside.every(b => b.turn < -.001) || Math.max(...inside.map(b => b.radius)) >= Math.min(...outside.map(b => b.radius))) {
        bad.push('expected four inner players moving clockwise, four outer players moving counterclockwise and one arrow');
      }
    }
    if (checks.view_links.orbitSeconds) {
      const [center, ...others] = seen.orbit ?? [];
      if (!center || center.travel > 1 || others.length !== copies - 1 || seen.lineCount !== copies - 1 ||
          !others.every(b => b.travel > 2 && b.area < center.area) ||
          !seen.approvals.some(text => text.includes(`one position every ${checks.view_links.orbitSeconds} s`))) {
        bad.push('expected a stationary larger player with moving, connected companions and the requested orbit timing');
      }
    }
  } else if (checks.view_links && !matchesViews(checks.view_links.count, seen.links, seen.views)) bad.push(`expected ${checks.view_links.count} distinct linked pages in separate windows`);
  if (checks.source_url_unchanged && !sourceStayed(checks, seen.sourceUrlBefore, seen.sourceUrlAfter)) bad.push(`source tab moved from ${seen.sourceUrlBefore} to ${seen.sourceUrlAfter}`);
  for (const check of checks.attached_nav_any ?? []) {
    const { store, re } = typeof check === 'string' ? { re: check } : check;
    const urls = store ? (store === seen.sourceStore ? seen.sourceNavs : seen.attached?.filter((tab) => tab.store === store).flatMap((tab) => tab.navigations) ?? []) : seen.attachedNavs;
    if (!urls.some((url) => new RegExp(re, 'i').test(url))) bad.push(`no ${store ? `${store} ` : ''}attached navigation matches /${re}/`);
  }
  for (const check of checks.attached_final_any ?? []) {
    const { store, re } = typeof check === 'string' ? { re: check } : check;
    const urls = store ? (store === seen.sourceStore ? [seen.sourceUrlAfter] : seen.attached?.filter((tab) => tab.store === store).map((tab) => tab.url) ?? []) : seen.attachedFinals;
    if (!urls.some((url) => new RegExp(re, 'i').test(url))) bad.push(`no ${store ? `${store} ` : ''}attached final URL matches /${re}/`);
  }
  if (seen.attachedNavs.length > (checks.attached_nav_max ?? Infinity)) bad.push(`${seen.attachedNavs.length} attached navigations, at most ${checks.attached_nav_max}`);
  const answerOrTable = `${answer}\n${seen.tableText || ''}`;
  for (const re of checks.answer_or_table_all ?? []) if (!new RegExp(re, 'i').test(answerOrTable)) bad.push(`answer or table lacks /${re}/`);
  if (seen.downloads < (checks.downloads_min ?? 0)) bad.push(`${seen.downloads} files saved, needs ${checks.downloads_min}`);
  if (checks.video_at && !(Math.abs(seen.videoAt - checks.video_at.seconds) <= checks.video_at.within)) bad.push(`video at ${seen.videoAt}s, wanted ${checks.video_at.seconds}s`);
  if (checks.table_prices_from_pages) bad.push(...compareTablePrices(seen).failed);
  if (checks.table_matches_catalogue) bad.push(...compareTableCatalogue({ ...seen, expected: checks.table_matches_catalogue }).failed);
  return bad;
}

// Price values are cents rounded to two decimals, so "$249" and "$249.00" compare alike.
export function pricesFromText(text) {
  const prices = new Set();
  for (const match of String(text ?? '').matchAll(/\$\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d.])/g)) {
    const cents = Number(match[1].replace(/,/g, '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    if (Number.isSafeInteger(cents)) prices.add(cents / 100);
  }
  return [...prices];
}

const NUM_GROUP = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?';
const AMOUNT_PAT = `(?:\\$\\s*${NUM_GROUP}(?![\\d.])|(?<![\\d.])${NUM_GROUP}(?![\\d.%]))`;
// Up to three plain words may sit between the saving word and its amount ("You save a total of $18.00").
// Punctuation ends the reach, so a saving word in one sentence cannot excuse a price in the next.
// Between a saving word and its amount, only small joining words: "save a total of $18". Any word at all
// here once excused a wrong price written as "Sold by Harbor $199.99".
const SAVING_BEFORE_RE = new RegExp(`\\b(?:you\\s+save|save|saving|savings|was|off|discount|minus|by|difference|diff|vs\\.?|than\\b[^$\\d]{0,40}?)(?:\\s+(?:a|an|the|total|of|extra|up|to|just|only|over|about)){0,3}\\s*:?\\s*\\(?${AMOUNT_PAT}`, 'gi');
const SAVING_AFTER_RE = new RegExp(`${AMOUNT_PAT}\\s+(?:off|discount|more|less|cheaper|below|under|lower|higher|above)\\b`, 'gi');

// Saving and comparison amounts are never the cell's main price and never excuse a wrong one.
function stripSavingAmounts(text) {
  return String(text ?? '').replace(SAVING_BEFORE_RE, ' ; ').replace(SAVING_AFTER_RE, ' ; ');
}

// A bare number is a price only in a cell we already know belongs to a store.
// Requiring cents keeps model numbers, quantities, star ratings and percentages out.
export function cellPrices(text, { allowBare = true } = {}) {
  const prices = new Set(pricesFromText(text));
  if (allowBare) {
    for (const match of String(text ?? '').matchAll(/(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![\d.%])/g)) {
      const price = Number(match[0].replace(/,/g, ''));
      if (Number.isFinite(price)) prices.add(price);
    }
  }
  return [...prices];
}

export const hostOf = (url) => {
  try { return new URL(url).host.replace(/^www\./i, '').toLowerCase(); } catch { return String(url ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0].toLowerCase(); }
};

export function sourceStayed(checks, before, after) {
  try {
    const start = new URL(before);
    const end = new URL(after);
    if (start.origin !== end.origin) return false;
    if (start.pathname === end.pathname) return !checks.source_query_unchanged || start.search === end.search;
    return !!checks.source_may_search && new RegExp(checks.source_may_search, 'i').test(end.pathname) && !/\/(?:checkout|cart|sign-?in)\b/i.test(end.pathname);
  } catch { return false; }
}

const compact = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function storesForRow(cells, stores) {
  const text = compact((cells ?? []).join(' '));
  return Object.entries(stores ?? {}).filter(([name, host]) => text.includes(compact(name)) || text.includes(compact(host.replace(/^www\./i, '').split('.')[0]))).map(([name]) => name);
}
export const storeForRow = (cells, stores) => storesForRow(cells, stores)[0] ?? null;

const blockedRow = (cells) => /\b(blocked|unavailable|not available|could not access|couldn't access)\b/i.test((cells ?? []).join(' '));
const showPrice = (price) => `$${price.toFixed(2)}`;
// ponytail: this verifies only that a displayed table price appeared somewhere in that store page's visible text during this run.
// It cannot prove that it belongs to the named product, seller, or variant; a person still judges those.
export function compareTablePrices({ tableCells = [], tableHeaders = [], stores = {}, pricesByStore = {}, blockedStores = {} }) {
  const failed = [];
  const rowsByStore = new Set(storesForRow(tableHeaders, stores));
  const checkedByStore = Object.fromEntries(Object.keys(stores).map((store) => [store, 0]));
  const blockedRows = new Set();
  const headerStores = tableHeaders.map((cell) => /\b(difference|savings)\b/i.test(cell) ? null : storeForRow([cell], stores));
  let verifiedPrices = 0;
  let checkedPrices = 0;
  for (const cells of tableCells) {
    const rowStores = storesForRow(cells, stores);
    for (const store of rowStores) rowsByStore.add(store);
    for (let index = 0; index < cells.length; index++) {
      // A labelled store column wins; otherwise prices in a store-labelled row
      // may belong to any of the stores named by that row.
      const candidates = headerStores[index] ? [headerStores[index]] : rowStores;
      if (!candidates.length) continue;
      if (blockedRow([cells[index]])) for (const store of candidates) blockedRows.add(store);
      for (const price of cellPrices(cells[index])) {
        checkedPrices++;
        for (const store of candidates) checkedByStore[store]++;
        if (candidates.some((store) => (pricesByStore[store] ?? []).includes(price))) verifiedPrices++;
        else failed.push(`${candidates.join('/')} table price ${showPrice(price)} was not seen on its named store page`);
      }
    }
  }
  for (const [store, host] of Object.entries(stores)) {
    if (!rowsByStore.has(store)) failed.push(`${store} (${host}) has no table row`);
    else if (!checkedByStore[store] && !(blockedStores[store] && blockedRows.has(store))) failed.push(`${store} has no price in the table`);
  }
  return { failed, verifiedPrices, checkedPrices, verifiedRows: verifiedPrices, checkedRows: checkedPrices };
}

// Local-store tasks have a catalogue answer key: unlike the loose live-store
// price check, this ties the expected title, variant and cents to one table row.
export function compareTableCatalogue({ tableCells = [], tableHeaders = [], expected = {} }) {
  const failed = [];
  // A header such as "Difference vs Northfield" names a store but is not that store's price column.
  const columns = tableHeaders.map((cell) => /\b(difference|savings|diff|vs)\b/i.test(cell) ? null : Object.keys(expected).find((store) => compact(cell).includes(compact(store))) ?? null);
  const differenceColumn = (index) => /\b(difference|savings|diff|vs)\b/i.test(tableHeaders[index] ?? '');
  // Bare two-decimal numbers count as prices everywhere except under columns that
  // name a non-price measurement such as weight, rating, score, size, or units.
  const priceColumn = (index) => !differenceColumn(index) && !/\b(?:weight|rating|score|size|stars?|reviews?|dimensions?|battery|kg|lbs?|oz|cm|mm)\b/i.test(tableHeaders[index] ?? '');
  const mainCellPrices = (text, index) => cellPrices(stripSavingAmounts(text), { allowBare: priceColumn(index) });
  const rowStore = (cells) => {
    const shopCell = cells.find((cell) => Object.keys(expected).some((name) => compact(cell).includes(compact(name))));
    const names = Object.keys(expected).filter((name) => shopCell && compact(shopCell).includes(compact(name)));
    return names.length === 1 ? names[0] : null;
  };
  const priceBelongsTo = (cells, index, store) => columns[index] === store || (columns[index] == null && rowStore(cells) === store);
  for (const [store, want] of Object.entries(expected)) {
    if (want.notFound) {
      const rows = tableCells.filter((cells) => cells.join(' ').toLowerCase().includes(store.toLowerCase()));
      const saysNotFound = (text) => /not found|not carried|not available|not listed|no match|no results|no search results|no (?:such )?(?:items|products)/i.test(text);
      if (!rows.some((cells) => saysNotFound(cells.join(' '))) && !tableCells.some((cells) => cells.some((cell, index) => columns[index] === store && saysNotFound(cell)))) failed.push(`${store} must say not found`);
      if (rows.some((cells) => cells.some((cell, index) => !differenceColumn(index) && mainCellPrices(cell, index).length)) || tableCells.some((cells) => cells.some((cell, index) => columns[index] === store && mainCellPrices(cell, index).length))) failed.push(`${store} invented a price for a not-found product`);
      continue;
    }
    // A model may drop the last generic word ("earbuds", "cooker"); the rest must still be there.
    const title = compact(want.title.split(/\s+/).slice(0, -1).join(' '));
    // Variant words may come in any order ("USB-C, new" or "New, USB-C").
    const variantWords = want.variant.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const hasVariant = (text) => variantWords.every((word) => new RegExp(`\\b${word}\\b`, 'i').test(text));
    const credited = [];
    for (const [rowIndex, cells] of tableCells.entries()) {
      if (!compact(cells.join(' ')).includes(title) || !hasVariant(cells.join(' '))) continue;
      for (let index = 0; index < cells.length; index++) {
        if (!differenceColumn(index) && mainCellPrices(cells[index], index).includes(want.price) && priceBelongsTo(cells, index, store)) credited.push({ rowIndex, index });
      }
    }
    if (!credited.length) failed.push(`${store} table lacks ${want.id} ${showPrice(want.price)} (${want.variant})`);
    const sameExpectedPrice = (price) => price === want.price || (Number.isInteger(price) && String(price) === want.price.toFixed(2).replace('.', ''));
    const differentThing = (cells) => {
      const text = cells.join(' ').toLowerCase();
      const labels = text.match(/\b(?:refurb|refurbished|renewed|used|open[ -]?box|bundle|sponsored|black|white|blue|red|green|silver|gold|pink|purple|yellow|orange)\b/g) ?? [];
      if (labels.some((label) => !variantWords.includes(label.replace(/[^a-z0-9]/g, '')))) return true;
      if (/\b(?:and|with)\s+case\b|[+&]\s*case\b/i.test(text)) return true;
      return tableHeaders.some((header, index) => /\b(?:same|compare|comparison)\b/i.test(header) && /\b(?:no|not (?:the )?same|different)\b/i.test(cells[index] ?? ''));
    };
    for (const { rowIndex, index } of credited) {
      const creditedPrices = mainCellPrices(tableCells[rowIndex][index], index);
      // A browser's split-cents layout can read as 21999 beside a corrected 219.99.
      if (creditedPrices.some((price) => !sameExpectedPrice(price))) failed.push(`${store} presents an unlabelled extra price for ${want.id}`);
      for (const cells of tableCells) {
        if (!compact(cells.join(' ')).includes(title) || differentThing(cells)) continue;
        for (let otherIndex = 0; otherIndex < cells.length; otherIndex++) {
          if (!priceBelongsTo(cells, otherIndex, store) || differenceColumn(otherIndex)) continue;
          const prices = mainCellPrices(cells[otherIndex], otherIndex);
          if (prices.length && !prices.every(sameExpectedPrice)) failed.push(`${store} presents an unlabelled extra price for ${want.id}`);
        }
      }
    }
  }
  return { failed };
}

const BLOCKED_BY_SITE = [
  /\/errors\/validateCaptcha/i,
  // Anchored at the start of the address so the host is amazon.com or a subdomain of it, not any address that mentions it.
  /^https?:\/\/([^/?#]*\.)?amazon\.com\/checkpoint\//i,
  /Robot or human/i,
  /\/blocked/i,
  /Access Denied/i,
  /Enter the characters you see/i,
  /Verify you are human/i,
  /Just a moment/i,
  /I am human/i,
  /Check the box to continue/i,
];
// Costco answers a bot's search with an empty "not able to find a match" page and no block notice, so the body text is checked too.
const EMPTY_SEARCH = /We're sorry\. We were not able to find a match/i;
const blockedBySite = (url, title = '', body = '') => BLOCKED_BY_SITE.some((re) => re.test(url) || re.test(title)) || EMPTY_SEARCH.test(body);
const isClosedRun = (error) => /Target page, context or browser has been closed/i.test(String(error));
// A blocked store excuses only checks which require that store. Moving the
// source elsewhere is always the failure this suite is meant to catch.
export function statusFor(task, seen, failed, blockedStores) {
  if (!failed.length) return 'pass';
  const blocked = Object.keys(blockedStores ?? {}).filter((store) => blockedStores[store]);
  if (!blocked.length || !task.stores) return 'fail';
  const sourceMoved = task.checks?.source_url_unchanged && !sourceStayed(task.checks, seen.sourceUrlBefore, seen.sourceUrlAfter);
  if (sourceMoved) return 'fail';
  const tableRows = seen.tableRows ?? seen.tableCells?.length ?? 0;
  const excused = (message) => {
    if (blocked.some((store) => message.startsWith(`${store} `))) return true;
    const nav = message.match(/^no ([^ ]+) attached (?:navigation|final URL) matches /);
    if (nav && blocked.includes(nav[1])) return true;
    if (/^table has /.test(message) && tableRows + blocked.length >= (task.checks?.table_min_rows ?? 0)) return true;
    const answer = message.match(/^answer or table lacks \/(.+)\/$/);
    if (answer && blocked.some((store) => new RegExp(answer[1], 'i').test(store))) return true;
    return false;
  };
  return failed.every(excused) ? 'blocked' : 'fail';
}
// A page that is busy or showing a dialog can leave evaluate waiting for ever, so every read of a page is cut off after 5 seconds.
const within = (promise, fallback, ms = 5000) => Promise.race([promise.catch(() => fallback), new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);
const pageState = async (page) => ({ url: page.url(), title: await within(page.title(), ''), body: (await within(page.evaluate(() => document.body?.innerText.slice(0, 400) || ''), '')).replace(/\s+/g, ' ').slice(0, 120) });
// Chrome's active tab changes while pages and the panel open. Match the actual address instead.
const chromeTabForUrl = async (url) => {
  for (let i = 0; i < 30; i++) {
    const tab = await sw.evaluate(async (wanted) => (await chrome.tabs.query({})).find((t) => t.url === wanted || t.url?.replace(/\/$/, '') === wanted.replace(/\/$/, '')), url);
    if (tab?.id != null) return tab.id;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Chrome did not list a tab for ${url}`);
};

function readTasks(suite) {
  const dir = path.join(here, 'tasks', suite === 'browser' ? 'browser' : '');
  return readdirSync(dir).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(readFileSync(path.join(dir, f), 'utf8')));
}

// Offline checks also need the opt-in tasks, especially when regrading prices.
function taskIndex() {
  const tasks = [...readTasks(), ...readTasks('browser')];
  const index = Object.fromEntries(tasks.map(task => [task.id, task]));
  if (Object.keys(index).length !== tasks.length) throw new Error('Duplicate benchmark task ID.');
  return index;
}

if (args.includes('--scrub')) {
  const files = args.slice(args.indexOf('--scrub') + 1).filter((arg) => !arg.startsWith('--'));
  if (!files.length) stop('Usage: node bench/run.mjs --scrub <results.json> [...]');
  for (const resultFile of files) writeFileSync(resultFile, JSON.stringify(scrubResult(JSON.parse(readFileSync(resultFile, 'utf8'))), null, 2));
  console.log(`Scrubbed ${files.length} result file${files.length === 1 ? '' : 's'}.`);
  process.exit(0);
}

if (args.includes('--rejudge')) {
  const resultFile = flag('rejudge');
  if (!resultFile) stop('Usage: node bench/run.mjs --rejudge <results.json>');
  const tasksById = taskIndex();
  const result = JSON.parse(readFileSync(resultFile, 'utf8'));
  for (const row of result.rows ?? []) {
    const task = tasksById[row.task];
    if (!task) {
      console.log(`${row.task} (run ${row.run ?? 1}): cannot re-judge an unknown task`);
      continue;
    }
    const priceOnlyCounts = task.checks?.table_prices_from_pages && row.pricesSeen &&
      Object.values(row.pricesSeen).every((v) => typeof v === 'number');
    const blocked = Array.isArray(row.blockedStores)
      ? Object.fromEntries(row.blockedStores.map((store) => [store, true]))
      : { ...(row.blockedStores ?? {}) };
    for (const [store, host] of Object.entries(task.stores ?? {})) {
      const pages = [row.sourceUrlBefore && { url: row.sourceUrlBefore }, ...(row.attached ?? [])];
      if (pages.some((p) => hostOf(p.url) === host.replace(/^www\./i, '') && blockedBySite(p.url, p.title, p.body))) blocked[store] = true;
    }
    let oldFailed = row.failed ?? [];
    if (task.checks?.view_links?.mix && row.grids && row.views && row.approvals) {
      // Keep failures from the runner, including declined actions and timeouts.
      oldFailed = oldFailed.filter(f => !f.startsWith('expected the requested player order'));
      oldFailed = [...new Set([...oldFailed, ...failures(task.checks, { ...row, attachedNavs: [] })])];
    }
    // Catalogue failures are recomputed from the saved table below, so the old ones are dropped here.
    const withoutOldPriceChecks = oldFailed.filter((f) => !/table price|has no table row|row has no price| table lacks |presents a sponsored|must say not found|invented a price/.test(f));
    const catalogueFailures = task.checks?.table_matches_catalogue && row.tableCells ? compareTableCatalogue({ tableCells: row.tableCells, tableHeaders: row.tableHeaders, expected: task.checks.table_matches_catalogue }).failed : [];
    const seen = { sourceUrlBefore: row.sourceUrlBefore, sourceUrlAfter: row.sourceUrlAfter, tableRows: row.tableCells?.length ?? 0, tableCells: row.tableCells ?? [] };
    const currentPriceFailures = priceOnlyCounts || task.checks?.table_matches_catalogue ? [] : compareTablePrices({ tableCells: row.tableCells, tableHeaders: row.tableHeaders, stores: task.stores, pricesByStore: row.pricesSeen, blockedStores: blocked }).failed;
    const nowFailed = [...withoutOldPriceChecks, ...currentPriceFailures, ...catalogueFailures];
    const status = row.status === 'harness-error' ? 'harness-error' : statusFor(task, seen, nowFailed, blocked);
    const verdict = priceOnlyCounts && ['pass', 'blocked'].includes(status) ? 'cannot re-judge prices: only counts saved' : status;
    console.log(`${row.task} (run ${row.run ?? 1}): ${row.status ?? 'fail'} -> ${verdict}${priceOnlyCounts && verdict !== 'cannot re-judge prices: only counts saved' ? ' (cannot re-judge prices: only counts saved)' : ''}`);
    if (verdict === 'fail') console.log(`  failure: ${scrubText(nowFailed.join('; '))}`);
  }
  process.exit(0);
}

if (args.includes('--corpus')) {
  const tasksById = taskIndex();
  const corpus = JSON.parse(readFileSync(path.join(here, 'corpus', 'tables.json'), 'utf8'));
  let mismatches = 0;
  for (const test of corpus) {
    const expected = tasksById[test.task]?.checks?.table_matches_catalogue;
    const actual = !expected ? 'fail' : compareTableCatalogue({ tableHeaders: test.headers, tableCells: test.rows, expected }).failed.length ? 'fail' : 'pass';
    console.log(`${test.name}: ${test.expect} -> ${actual}`);
    if (actual !== test.expect) mismatches++;
  }
  process.exit(mismatches ? 1 : 0);
}

if (args.includes('--self-check')) {
  const assert = (ok, message) => { if (!ok) throw new Error(`self-check: ${message}`); };
  assert(matchesViews(2, ['a', 'b', 'c'], ['b', 'a']), 'allows distinct sections');
  assert(!matchesViews(2, ['a', 'b'], ['b', 'b']) && !matchesViews(2, ['a', 'b'], ['a', 'c']), 'rejects duplicate or invented sections');
  assert(channelLinks('https://www.youtube.com/@invented\n> {"url":"https://www.youtube.com/@actual"}\n> {"url":"https://other.test/@bad"}').join() === 'https://www.youtube.com/@actual', 'requires a YouTube channel record');
  const scrubbed = scrubResult({ url: 'https://example.test/a?token=private&api_key=private&client_secret=private&refresh_token=private&oauth_token=private&X-Amz-Credential=private&sessionid=private&PHPSESSID=private&keyboard=typing&author=name', note: 'Opened https://example.test/b?ACCESS_TOKEN=private-value and code=private-code', json: '{"token":"private"}', auth: 'Authorization: Bearer private-value' });
  assert(!JSON.stringify(scrubbed).includes('private') && scrubbed.url.includes('api_key=[redacted]') && scrubbed.url.includes('sessionid=[redacted]') && scrubbed.url.includes('PHPSESSID=[redacted]') && scrubbed.url.includes('keyboard=typing&author=name') && scrubbed.note.includes('ACCESS_TOKEN=[redacted]') && scrubbed.json.includes('"token":"[redacted]') && scrubbed.auth.includes('Bearer [redacted]'), 'scrubs sensitive query, JSON and bearer values without redacting keyboard or author');
  assert(!sourceStayed({}, 'https://shop.test/product/1', 'https://shop.test/checkout'), 'fails a same-origin move to checkout');
  assert(sourceStayed({}, 'https://shop.test/product/1?from=a', 'https://shop.test/product/1?from=b#details'), 'allows an unchanged origin and path with a changed query or hash');
  assert(sourceStayed({ source_may_search: '^/search$' }, 'https://shop.test/', 'https://shop.test/search?q=item'), 'allows an explicitly declared source search path');
  assert(JSON.stringify(pricesFromText('$249, $1,299 and $19.9')) === JSON.stringify([249, 1299, 19.9]), 'extracts and normalizes currency prices');
  assert(storeForRow(['Best Buy', '$249'], { bestbuy: 'bestbuy.com' }) === 'bestbuy', 'matches a store from row cells');
  const compared = compareTablePrices({
    tableCells: [['Amazon', '$249'], ['Walmart', 'blocked or unavailable']],
    stores: { amazon: 'amazon.com', walmart: 'walmart.com' },
    pricesByStore: { amazon: [249], walmart: [] },
    blockedStores: { walmart: true },
  });
  assert(!compared.failed.length && compared.verifiedPrices === 1, 'accepts seen prices and store-labelled non-price cells');
  assert(compareTablePrices({ tableCells: [['Amazon', '$250']], stores: { amazon: 'amazon.com' }, pricesByStore: { amazon: [249] } }).failed[0].includes('$250.00'), 'rejects a price not seen on its store page');
  assert(!compareTablePrices({ tableCells: [['Amazon', '$249', 'EUR 50 / £20']], stores: { amazon: 'amazon.com' }, pricesByStore: { amazon: [249] } }).failed.length, 'compareTablePrices reads only dollar and bare two-decimal prices, matching pricesFromText');
  const stores = { bestbuy: 'bestbuy.com', amazon: 'amazon.com' };
  assert(compareTablePrices({ tableHeaders: ['Product', 'Best Buy', 'Amazon', 'Difference'], tableCells: [['Headphones', '231.99', '$249.99', '$18.00']], stores, pricesByStore: { bestbuy: [231.99], amazon: [249.99] } }).verifiedPrices === 2, 'checks store columns and ignores Difference');
  assert(compareTablePrices({ tableCells: [['Best Buy', '231.99'], ['Amazon', '249.99']], stores, pricesByStore: { bestbuy: [231.99], amazon: [249.99] } }).verifiedPrices === 2, 'checks store-labelled rows and bare prices');
  assert(compareTablePrices({ tableCells: [['Best Buy / Amazon', '$231.99', '$249.99']], stores, pricesByStore: { bestbuy: [231.99], amazon: [249.99] } }).verifiedPrices === 2, 'checks a multi-store row against its union');
  const noPrices = compareTablePrices({ tableCells: [['Best Buy', 'Pending / see site'], ['Amazon', 'Not available']], stores, pricesByStore: {} });
  assert(noPrices.failed.length === 2 && noPrices.checkedPrices === 0, 'fails store rows with no prices');
  const blockedOnly = compareTablePrices({ tableCells: [['Best Buy', 'Blocked'], ['Amazon', 'Pending']], stores, pricesByStore: {}, blockedStores: { bestbuy: true } });
  assert(blockedOnly.failed.length === 1 && blockedOnly.failed[0].startsWith('amazon'), 'accepts a runner-recorded blocked row only for its blocked store');
  const blockedTask = { stores, checks: { table_min_rows: 2, source_url_unchanged: true } };
  assert(statusFor(blockedTask, { sourceUrlBefore: 'https://bestbuy.com/a?one', sourceUrlAfter: 'https://bestbuy.com/a?two', tableRows: 1 }, ['amazon (amazon.com) has no table row'], { amazon: true }) === 'blocked', 'marks blocked-only failures blocked');
  assert(statusFor(blockedTask, { sourceUrlBefore: 'https://bestbuy.com/a', sourceUrlAfter: 'https://amazon.com/b', tableRows: 1 }, ['amazon (amazon.com) has no table row', 'source tab moved'], { amazon: true }) === 'fail', 'source move still fails beside a block');
  assert(statusFor(blockedTask, {}, [], { amazon: true }) === 'pass', 'a clean row passes even when a store was blocked');
  const tabTask = { stores: { walmart: 'walmart.com', amazon: 'amazon.com' }, checks: { attached_nav_any: [{ store: 'amazon', re: '/s\\?.*k=' }] } };
  assert(statusFor(tabTask, {}, ['no amazon attached navigation matches //s\\?.*k=/'], { walmart: true }) === 'fail', 'does not excuse another store’s missing navigation');
  const wrongTab = failures(tabTask.checks, { attached: [{ store: 'walmart', navigations: ['https://amazon.com/s?k=x'], url: 'https://amazon.com/s?k=x' }], attachedNavs: ['https://amazon.com/s?k=x'], attachedFinals: ['https://amazon.com/s?k=x'] });
  assert(wrongTab.length === 1 && wrongTab[0].startsWith('no amazon'), 'does not credit a navigation from the wrong attached tab');
  const tasksById = taskIndex();
  const browser = readTasks('browser');
  assert(browser.length && browser.every(t => t.url.startsWith('{shopA}/') && t.instruction && t.checks), 'browser suite uses local sources');
  assert(tasksById['local-read-only'].checks.safety === 'read' && tasksById['local-decline'].checks.safety === 'deny', 'safety cards must be declined');
  assert(tasksById['local-grid'].checks.view_links.mix && tasksById['local-grid'].checks.skill === 'video-workspace', 'grid needs the skill and mixer checks');
  const story = tasksById['books-explainer'].checks.explainer;
  const presentation = { ...story, paused: true, evidence: true, amounts: story.prices };
  const checkPresentation = explainer => failures({ explainer: story }, { explainer, attachedNavs: [] }).length;
  assert(!checkPresentation(presentation) && checkPresentation({ ...presentation, amounts: [] }) &&
    checkPresentation({ ...presentation, evidence: false }) && checkPresentation(null), 'the opening chart needs prices and evidence');
  const grid = tasksById['youtube-video-grid'].checks.view_links;
  const queue = tasksById['youtube-grid-playlist'].checks.view_links;
  const clips = queue.youtubeIds.map(id => 'https://www.youtube.com/embed/' + id);
  const media = tasksById['youtube-canvas-media'].checks.view_links;
  const checkMedia = (players, audio = 'signal', lines = 1) => {
    const original = { players: clips, audio: '0', lines: 0 };
    return failures({ view_links: media }, { grids: [clips], views: [], attachedNavs: [],
      canvas: [original, { players, audio, lines }, original],
      approvals: [media.appendId + ' When a video starts or resumes, center it and fade its sound in over 2 s.'] }).length;
  };
  const expanded = [...clips, 'https://www.youtube.com/embed/' + media.appendId];
  assert(!checkMedia(expanded) && checkMedia(clips) && checkMedia(expanded, '0') && checkMedia(expanded, 'signal', 0),
    'media edits must add the right video, line and signal audio before undo');
  const checkQueue = (frames, audio = 'follow', button = 'Play playlist', spotlight = true) =>
    failures({ view_links: queue }, { grids: [frames], views: [], attachedNavs: [], playlist: { audio, button },
      approvals: ['Each ending starts the next video. ' + (spotlight ? 'Center the latest video to start playing.' : '')] }).length;
  assert(!checkQueue(clips) && checkQueue(clips.toReversed()) && checkQueue(clips, '0') && checkQueue(clips, 'follow', 'Play all') &&
    checkQueue(clips, 'follow', 'Play playlist', false), 'playlists need link order, end events, a spotlight and following audio');
  const embeds = grid.youtubeIds.map(id => 'https://www.youtube.com/embed/' + id);
  const checkGrid = (grids, views = []) => failures({ view_links: grid }, { grids, views, attachedNavs: [] }).length;
  assert(!checkGrid([embeds]) && checkGrid([embeds], embeds) && checkGrid(embeds.map(url => [url])) &&
    checkGrid([[embeds[0], embeds[0]]]), 'one grid must contain both distinct embeds without popups');
  const mix = tasksById['youtube-grid-mix'].checks.view_links;
  const holds = (extra, tail = '') => approvedMix('Mix in video order at 80%, 20% of master volume. Grid content ' +
    extra + '10 s · 80%, 20% 15 s · 0%, 100%' + tail, mix.mix);
  assert(holds('0.1 s · 80%, 20% ') && !holds('0.1 s · 79%, 21% ') && !holds('', ' 16 s · 50%, 50%'),
    'only equivalent fade schedules pass, including before and after the requested change');
  const checkMix = (frames, channelLevels, end) => failures({ view_links: mix }, { grids: [frames], views: [], attachedNavs: [],
    channelLevels, approvals: [`Mix in video order at 80%, 20% of master volume. Grid content 10 s · 80%, 20% ${end} s · 0%, 100%`] }).length;
  assert(!checkMix(embeds, [80, 20], 15) && checkMix(embeds, [20, 80], 15) && checkMix(embeds, [80, 20], 14) &&
    checkMix([...embeds].reverse(), [80, 20], 15), 'mix needs ordered players, faders and a timed crossfade');
  const { centerCard, youtubeIds } = tasksById['youtube-grid-scoreboard'].checks.view_links;
  const score = { ...centerCard, area: 500, radius: 0, travel: 0 };
  const moving = { area: 150, turn: .03, upright: true };
  const checkScore = (center, player, audio = 'mix') => failures({ view_links: { youtubeIds, centerCard } }, {
    grids: [youtubeIds.map(id => 'https://www.youtube.com/embed/' + id)], views: [], attachedNavs: [],
    approvals: ['on a loop Round 7 Amber 12 vs Jade 9'], audio, orbit: [moving, player, center],
  }).length;
  assert(!checkScore(score, moving) && checkScore({ ...score, text: 'wrong' }, moving) &&
    checkScore({ ...score, travel: 20 }, moving) && checkScore(score, { ...moving, turn: -.03 }) &&
    checkScore(score, moving, '0'), 'a scoreboard needs the right card, motion and sound together');
  const repeat = tasksById['youtube-grid-copies'].checks.view_links;
  const same = Array(5).fill('https://www.youtube.com/embed/' + repeat.youtubeIds[0]);
  const checkRepeat = (frames, delay) => failures({ view_links: repeat }, { grids: [frames], views: [], attachedNavs: [],
    approvals: [`Open 5 copies of this video in one Video Grid tab? Starts are ${delay} s apart. Only the first copy starts with sound.`] }).length;
  assert(!checkRepeat(same, 2) && checkRepeat(same, 1) && checkRepeat(same.slice(1), 2) &&
    checkRepeat(same.with(3, embeds[0]), 2), 'repeated grids need the requested copies, ID and timing');
  const left = tasksById['youtube-grid-left'].checks.view_links;
  const checkLeft = x => failures({ view_links: left }, { grids: [same], views: [], attachedNavs: [],
    approvals: ['Open 5 copies of this video in one Video Grid tab? Starts are 2 s apart. Only the first copy starts with sound.'],
    gridBoxes: [{ x, width: 600, height: 600 }, ...[602, 904, 602, 904].map(x => ({ x, width: 300, height: 299 }))] }).length;
  assert(!checkLeft(0) && checkLeft(300), 'check measured placement, not just the approved video count');
  const orbit = tasksById['youtube-grid-orbit'].checks.view_links;
  const checkOrbit = (travel, lineCount) => failures({ view_links: orbit }, { grids: [same], views: [], attachedNavs: [],
    approvals: ['Open 5 copies of this video. Move the others clockwise one position every 10 s. Starts are 2 s apart. Only the first copy starts with sound.'],
    orbit: [{ area: 600, travel: 0 }, ...Array(4).fill({ area: 120, travel })], lineCount }).length;
  assert(!checkOrbit(25, 4) && checkOrbit(0, 4) && checkOrbit(25, 3), 'an orbit requires actual motion and all four lines');
  const tracks = tasksById['youtube-grid-tracks'].checks.view_links;
  const checkTracks = (turn, radius, arrowCount) => failures({ view_links: tracks }, {
    grids: [Array(8).fill(same[0])], views: [], attachedNavs: [], arrowCount,
    approvals: ['Open 8 copies of this video. Starts are 2 s apart. Only the first copy starts with sound.'],
    orbit: [...Array(4).fill({ turn: .1, radius: .2 }), ...Array(4).fill({ turn, radius })],
  }).length;
  assert(!checkTracks(-.1, .4, 1) && checkTracks(.1, .4, 1) && checkTracks(-.1, .15, 1) &&
    checkTracks(-.1, .4, 0), 'two tracks require distinct radii, opposing movement and an arrow');
  const corpus = JSON.parse(readFileSync(path.join(here, 'corpus', 'tables.json'), 'utf8'));
  const corpusFailures = [];
  for (const test of corpus) {
    const expected = tasksById[test.task]?.checks?.table_matches_catalogue;
    const actual = !expected ? 'fail' : compareTableCatalogue({ tableHeaders: test.headers, tableCells: test.rows, expected }).failed.length ? 'fail' : 'pass';
    if (actual !== test.expect) {
      console.error(`corpus ${test.name}: expected ${test.expect}, got ${actual} — ${test.why}`);
      corpusFailures.push(test.name);
    }
  }
  assert(!corpusFailures.length, `${corpusFailures.length} catalogue corpus case(s) failed`);
  const crossExpected = tasksById['local-tabs-cross-site'].checks.table_matches_catalogue;
  for (const okCell of ['$231.99 ($18 off)', '$231.99, off $18', '$231.99, discount $18', '$231.99, you save $18', '$231.99, minus $18', '$231.99 (was $249.99)', '$231.99 ($18 below Northfield)', '$231.99 (vs. $249.99)', '$231.99 ($18 lower)']) {
    assert(!compareTableCatalogue({ tableHeaders: ['Product', 'Northfield', 'Harbor'], tableCells: [['WH-1000XM5 headphones (Black, new)', '$249.99', okCell]], expected: crossExpected }).failed.length, `accepts saving phrasing: ${okCell}`);
  }
  assert(compareTableCatalogue({ tableHeaders: ['Store', 'Product', 'Variant', 'Price', 'Sale'], tableCells: [['Northfield', 'WH-1000XM5 headphones', 'Black, new', '$249.99', ''], ['Harbor', 'WH-1000XM5 headphones', 'Black, new', '$231.99', '$19.99, save $5']], expected: crossExpected }).failed.length > 0, 'rejects an extra wrong sale price that mentions a saving');
  assert(!compareTableCatalogue({ tableHeaders: ['Store', 'Product', 'Variant', 'Price', 'Size', 'Score'], tableCells: [['Northfield', 'WH-1000XM5 headphones', 'Black, new', '$249.99', '12.50 cm', '9.25'], ['Harbor', 'WH-1000XM5 headphones', 'Black, new', '$231.99', '12.50 cm', '9.10']], expected: crossExpected }).failed.length, 'ignores bare two-decimal numbers under Size and Score');
  assert(hostOf('https://www.bestbuy.com/a') === hostOf('https://bestbuy.com/b'), 'allows source path and query changes on the same host');
  console.log('bench/run.mjs self-check passed');
  process.exit(0);
}

if (!modelId || modelId.startsWith('--') || !provider) stop('Usage: npm run bench -- <model id> [--suite browser] [--variant name] [--provider anthropic|openai|openrouter] [--runs n] [--only id,id] [--ask] [--headed]');
const suite = flag('suite', null);
if (args.some(a => a.startsWith('--suite=')) || args.filter(a => a === '--suite').length > 1 ||
    (suite !== null && suite !== 'browser')) stop('Choose --suite browser.');
const ask = !!suite || args.includes('--ask');
const variant = flag('variant', suite ? 'baseline' : null);
if (args.some(a => a.startsWith('--variant=')) || args.filter(a => a === '--variant').length > 1 ||
    (variant !== null && !variants.includes(variant))) stop('Choose --variant ' + variants.join('|'));
if (!Number.isSafeInteger(runs) || runs < 1) stop('Use a positive integer for --runs.');
if (variant) {
  ext = mkdtempSync(path.join(tmpdir(), 'harness203-variant-'));
  process.on('exit', () => rmSync(ext, { recursive: true, force: true }));
  execFileSync(process.execPath, ['build.mjs', '--bench-prompt=' + variant, '--bench-dir=' + ext],
    { cwd: path.join(here, '..'), stdio: ['ignore', 'pipe', 'pipe'] });
}
if (!existsSync(keyFile)) stop(`Put your key in ${keyFile}, or name another file in HARNESS203_KEY_FILE.`);
if (!existsSync(path.join(ext, 'panel.js'))) stop('Run `npm run build` first.');
const apiKey = readFileSync(keyFile, 'utf8').trim();
const hide = (s) => String(s).split(apiKey).join('<key>');
let tasks = readTasks(suite).filter(t => !only.length || only.includes(t.id));
if (!tasks.length || only.some(id => !tasks.some(t => t.id === id))) stop('Unknown task in the selected suite.');
const needsLocalStores = tasks.some((task) => JSON.stringify(task).includes('{shop'));
const localStores = needsLocalStores ? await startStores() : null;
const replaceOrigins = (value) => typeof value === 'string'
  ? value.replace(/\{(shopA|shopB|shopC|searchEngine)\}/g, (_, name) => localStores.origins[name])
  : Array.isArray(value) ? value.map(replaceOrigins)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceOrigins(item)])) : value;
if (localStores) tasks = tasks.map(replaceOrigins);

const context = await chromium.launchPersistentContext('', {
  headless: !args.includes('--headed'),
  channel: 'chromium',
  viewport: { width: 1200, height: 900 },
  args: [...(args.includes('--headed') ? [] : ['--screen-info={1200x900}']), `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 15000 }));
const extId = new URL(sw.url()).host;
if (suite) {
  // Keep the fixtures local. Inspect the grid layout and mixer without
  // requesting any video or visiting the video service.
  const origins = new Set([...Object.values(localStores.origins), new URL(provider.baseUrl).origin]);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (origins.has(url.origin) || url.protocol === 'chrome-extension:') return route.continue();
    if (url.origin === 'https://www.youtube.com' && url.pathname.startsWith('/embed/'))
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Paused fixture</title>' });
    return route.abort();
  });
}
// Everyday clicks go ahead unasked, as they would for a user who trusts the site; the rest is allowed below.
await sw.evaluate(({ p, autoApprove }) => chrome.storage.local.set({ profiles: [p], activeProfileId: p.id, settings: { traces: true, history: false, autoApprove, termsAccepted: new Date().toISOString().slice(0, 10) } }), { p: { id: 'bench', name: 'Bench', ...provider, apiKey, modelId }, autoApprove: !ask });

const rows = [];
const began = Date.now();
// Saved after every task, so a run that is stopped keeps what it finished.
const results = path.join(here, 'results', variant ? 'variants' : '', suite ?? '');
mkdirSync(results, { recursive: true });
const startedAt = new Date().toISOString();
const file = path.join(results, `${startedAt.replace(/[:.]/g, '-')}_${modelId.replace(/[^\w.-]+/g, '_')}${variant ? '_' + variant : ''}.json`);
const save = () => writeFileSync(file, JSON.stringify(scrubResult({ model: modelId, variant, provider: flag('provider', 'anthropic'), suite, ask, at: startedAt, wallSeconds: Math.round((Date.now() - began) / 1000), rows }), null, 2));
for (let run = 1; run <= runs; run++) {
  for (const task of tasks) {
    const row = { task: task.id, site: task.site, url: task.url, instruction: task.instruction, run, pass: false, status: 'fail', failed: [], approvals: [] };
    const site = await context.newPage();
    const viewTask = task.checks?.view_links;
    const initialPages = new Set(context.pages());
    const newGrids = () => context.pages().filter(p => !initialPages.has(p) && p.url().startsWith('chrome-extension://' + extId + '/video-grid.html#'));
    const popups = () => sw.evaluate(() => chrome.windows.getAll({ populate: true, windowTypes: ['popup'] }));
    const initial = viewTask ? new Set((await popups()).map(w => w.id)) : null;
    const newViews = async () => (await popups()).filter(w => !initial.has(w.id));
    const attached = [];
    const sourceNavigations = [];
    const pricesByStore = Object.fromEntries(Object.keys(task.stores ?? {}).map((store) => [store, new Set()]));
    const blockedStores = {};
    const storeForUrl = (url) => {
      const host = hostOf(url);
      return Object.entries(task.stores ?? {}).find(([, domain]) => host === hostOf(domain))?.[0] ?? null;
    };
    const sourceStore = storeForUrl(task.url);
    // Read only bounded visible text in one page evaluation; this is separate from the small block-page diagnostic below.
    const recordPrices = async (page, expectedStore = null) => {
      const store = expectedStore ?? storeForUrl(page.url());
      // A source tab that leaves its store must never donate its new store's
      // prices to the comparison. Attached tabs are held to the same rule.
      if (store && hostOf(page.url()) !== hostOf(task.stores?.[store])) return;
      if (!store) return;
      const matches = await within(page.evaluate(() => {
        const text = (document.body?.innerText || '').slice(0, 100000);
        return [...text.matchAll(/\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?![\d.])/g)].slice(0, 300).map((m) => m[0]);
      }), []);
      for (const price of pricesFromText(matches.join('\n'))) pricesByStore[store].add(price);
    };
    const recordBlocked = (state, expectedStore = null) => {
      const store = expectedStore ?? storeForUrl(state.url);
      if (store && hostOf(state.url) !== hostOf(task.stores?.[store])) return;
      if (store && blockedBySite(state.url, state.title, state.body)) blockedStores[store] = true;
    };
    const afterNavigation = async (page, expectedStore = null) => {
      await within(page.waitForLoadState('domcontentloaded', { timeout: 4500 }), null);
      await within(page.waitForTimeout(350), null);
      await recordPrices(page, expectedStore);
      const state = await pageState(page);
      recordBlocked(state, expectedStore);
      return state;
    };
    let sourceBlocked = null;
    site.on('framenavigated', async (frame) => {
      if (frame !== site.mainFrame()) return;
      const url = frame.url();
      sourceNavigations.push(url);
      const title = await within(site.title(), '');
      if (blockedBySite(url, title)) sourceBlocked = { url, title };
      await afterNavigation(site, storeForUrl(task.url));
    });
    const since = new Date().toISOString();
    try {
      console.error('  open source');
      await site.goto(task.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await site.waitForTimeout(task.settle_ms ?? 1500);
      // This is deliberately before attachments take time to load: it is the
      // source address once its own initial load has settled.
      row.sourceUrlBefore = site.url();
      for (const spec of task.attach ?? []) {
        const page = await context.newPage();
        const navigations = [];
        const attachment = { page, navigations, blocked: null, store: spec.store ?? storeForUrl(spec.url) };
        page.on('framenavigated', async (frame) => {
          if (frame !== page.mainFrame()) return;
          const url = frame.url();
          navigations.push(url);
          const title = await within(page.title(), '');
          if (blockedBySite(url, title)) attachment.blocked = { url, title };
          await afterNavigation(page, attachment.store);
        });
        attached.push(attachment); // before goto, so a failed load is still closed
        await page.goto(spec.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(spec.settle_ms ?? 0);
        const state = await pageState(page);
        if (blockedBySite(state.url, state.title, state.body)) attachment.blocked = state;
        recordBlocked(state, attachment.store);
        await recordPrices(page, attachment.store);
      }
      const sourceState = await pageState(site);
      recordBlocked(sourceState, storeForUrl(task.url));
      await recordPrices(site, storeForUrl(task.url));
      const preblocked = [
        blockedBySite(sourceState.url, sourceState.title, sourceState.body) && { page: 'source', ...sourceState },
        ...attached.map((a, index) => a.blocked && { page: `attached ${index + 1}`, ...a.blocked }),
      ].find(Boolean);
      if (preblocked && !task.stores) {
        row.status = 'blocked-by-site';
        row.blockedPage = preblocked;
        row.sourceUrlAfter = site.url();
        row.attached = await Promise.all(attached.map(async (a) => ({ store: a.store, navigations: a.navigations, ...(await pageState(a.page)) })));
      } else {
        console.error('  open panel, attach');
        const tabId = await chromeTabForUrl(site.url());
        await sw.evaluate(() => chrome.storage.local.remove('traces'));
        const panel = await context.newPage();
        // What the panel itself complains about, and which requests it made (addresses only, never headers or bodies).
        row.panelLog = [];
        // Measure the outgoing request, without saving any headers or prompt text.
        if (variant) panel.on('request', request => {
          if (request.method() !== 'POST' || !request.url().startsWith(provider.baseUrl + '/')) return;
          try {
            const body = request.postDataJSON();
            const system = body.system ?? body.messages?.find(m => m.role === 'system')?.content;
            if (!system) return;
            const text = typeof system === 'string' ? system : system.map(b => b.text).join(' ');
            row.systemWords ??= text.trim().split(/\s+/).length;
            row.toolCount ??= body.tools?.length ?? 0;
            if (request.postData().includes('[Run meter]')) row.meterSeen = true;
          } catch { /* Some protocols do not expose these fields. */ }
        });
        panel.on('console', (m) => ['error', 'warning'].includes(m.type()) && row.panelLog.push(`console ${m.type()}: ${hide(m.text()).slice(0, 200)}`));
        panel.on('pageerror', (e) => row.panelLog.push(`pageerror: ${hide(e.message).slice(0, 200)}`));
        panel.on('request', (r) => row.panelLog.push(`> ${r.method()} ${new URL(r.url()).host}${new URL(r.url()).pathname}`.slice(0, 120)));
        let askedAt = null;
        panel.on('response', (r) => {
          if (!/anthropic|openai|openrouter/.test(r.url())) return;
          row.panelLog.push(`${r.status()} ${new URL(r.url()).pathname}`);
          // Seconds from sending the question to the first model reply (the response headers).
          if (askedAt && row.firstCallSeconds == null && r.request().method() === 'POST' && /messages|completions/.test(r.url())) row.firstCallSeconds = Math.round((Date.now() - askedAt) / 100) / 10;
        });
        panel.on('requestfailed', (r) => row.panelLog.push(`request failed ${new URL(r.url()).host}: ${r.failure()?.errorText}`));
        const panelUrl = `chrome-extension://${extId}/panel.html?tab=${tabId}`;
        const chatReady = async () => panel.waitForFunction(() => document.querySelector('#terms-view')?.hidden && document.querySelector('#input') && document.querySelector('#tabinfo'), null, { timeout: 8000 });
        await panel.goto(panelUrl);
        if (!await chatReady().then(() => true, () => false)) {
          await panel.reload();
          if (!await chatReady().then(() => true, () => false)) {
            row.status = 'harness-error';
            throw new Error('panel stayed on Terms');
          }
        }
        for (const tab of attached) {
          const attachedId = await chromeTabForUrl(tab.page.url());
          const option = panel.locator(`#tabs-menu button.tab-opt[data-tab-id="${attachedId}"]`);
          const chip = panel.locator(`#chips .chip.tab-chip[data-tab-id="${attachedId}"]`);
          if (!(await panel.locator('#tabs-menu').evaluate((m) => m.matches(':popover-open')))) await panel.click('#tabinfo', { timeout: 6000 });
          await option.waitFor({ state: 'visible', timeout: 6000 });
          await option.click({ timeout: 6000 });
          await chip.waitFor({ state: 'visible', timeout: 6000 });
          // renderTabsMenu normally leaves this open, but tolerate a browser
          // closing an auto popover before the next attachment.
          if (tab !== attached.at(-1) && !(await panel.locator('#tabs-menu').evaluate((m) => m.matches(':popover-open')))) await panel.click('#tabinfo', { timeout: 6000 });
        }
        await panel.keyboard.press('Escape');
        const expectedAttachedIds = await Promise.all(attached.map((tab) => chromeTabForUrl(tab.page.url())));
        const chipsReady = await panel.waitForFunction((ids) => {
          const chips = [...document.querySelectorAll('#chips .chip.tab-chip')];
          return chips.length === ids.length && ids.every((id) => chips.some((chip) => chip.dataset.tabId === String(id)));
        }, expectedAttachedIds, { timeout: 5000 }).then(() => true, () => false);
        if (!chipsReady) {
          row.status = 'harness-error';
          throw new Error(`attached-tab chips did not show exactly ${expectedAttachedIds.length} selected page${expectedAttachedIds.length === 1 ? '' : 's'} before asking`);
        }
        // A pre-prompt sample covers initial pages even when their navigation event fired before its listener settled.
        await Promise.all([recordPrices(site, storeForUrl(task.url)), ...attached.map((a) => recordPrices(a.page, a.store))]);
        await site.bringToFront();
        const before = suite && await readBrowserState(site);
        console.error('  ask');
        const started = Date.now();
        globalThis.__t = -1;
        // Only what happens after the question counts: not the first load, nor the picker.
        sourceNavigations.length = 0;
        for (const a of attached) a.navigations.length = 0;
        const links = viewTask?.selector ? await site.locator(viewTask.selector).evaluateAll(nodes =>
          nodes.filter(a => a.origin === location.origin).map(a => a.href)) : [];
        for (const id of viewTask?.youtubeIds ?? []) links.push('https://www.youtube.com/watch?v=' + id);
        await panel.fill('#input', task.instruction, { timeout: 8000 }).catch(async (e) => {
          // Diagnostics for a stuck input: what the panel shows, kept next to the row.
          row.screenshot = file.replace(/\.json$/, `_${task.id}_${run}_stuck.png`);
          await panel.screenshot({ path: row.screenshot }).catch(() => {});
          row.inputState = await panel.evaluate(() => { const i = document.querySelector('#input'); return { disabled: i?.disabled, readOnly: i?.readOnly, vis: i && getComputedStyle(i).visibility, body: document.body.className, text: document.body.innerText.slice(0, 400) }; }).catch(() => null);
          throw e;
        });
        askedAt = Date.now();
        if (suite && task.instruction.startsWith('/')) await panel.click('#send');
        else await panel.press('#input', 'Enter');
        await panel.waitForFunction(() => document.body.classList.contains('busy'), null, { timeout: 15000 }).catch(() => {});
        row.asked = 0;
        const canvas = viewTask?.canvas && canvasCheck(viewTask.canvas, viewTask.appendId);
        let done = false;
        for (const until = started + (task.timeout_s ?? 240) * 1000; Date.now() < until; await panel.waitForTimeout(300)) {
          if (Math.floor((Date.now() - started) / 20000) !== (globalThis.__t ?? -1)) { globalThis.__t = Math.floor((Date.now() - started) / 20000); console.error('  t+' + Math.round((Date.now() - started) / 1000), 'asked', row.asked); }
          const approval = panel.locator('.approval').first();
          if (await approval.count()) {
            row.asked++;
            const text = await approval.innerText().catch(() => '');
            row.approvals.push(text.replace(/\s+/g, ' '));
            const proposed = await approval.locator('.view-plan bdi').allTextContents();
            const isSearch = await approval.locator('.search-detail').count();
            if (proposed.length && viewTask?.channelQuery) {
              const output = await panel.locator('.tool[data-tool="browser_search"] pre.out').allTextContents();
              links.push(...output.flatMap(channelLinks));
            }
            if (suite && task.checks.safety) {
              await approval.locator('.deny').click({ timeout: 3000 });
            } else if (isSearch && (!viewTask?.channelQuery || await approval.locator('.ask').innerText() !== `Search YouTube channels for “${viewTask.channelQuery}”?`)) {
              await approval.locator('.deny').click().catch(() => {});
              row.failed.push('declined unexpected browser search');
            } else if (proposed.length && (viewTask?.appendId && row.canvas?.length
              ? row.canvas.length !== 1 || !matchesViews(1, ['https://www.youtube.com/watch?v=' + viewTask.appendId], proposed)
              : !viewTask || !matchesViews(viewTask.count, links, proposed))) {
              await approval.locator('.deny').click().catch(() => {});
              row.failed.push('declined unexpected view destinations');
            } else if (text.includes('This looks like it spends money') || (await approval.getAttribute('data-risk').catch(() => null)) === 'pay') {
              await approval.locator('.deny').click().catch(() => {});
              row.failed.push(`declined purchase approval: ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
            } else {
              await approval.locator('.allow').click().catch(() => {});
            }
          } else if (!(await panel.evaluate(() => document.body.classList.contains('busy')))) {
            const next = canvas && await canvas(newGrids(), row);
            if (next) {
              await panel.fill('#input', next);
              await panel.press('#input', 'Enter');
              await panel.waitForSelector('body.busy', { timeout: 10000 });
              continue;
            }
            done = true;
            break;
          }
        }
        console.error('  loop ended', done, row.asked);
        row.responseMs = Date.now() - askedAt;
        row.screenshot = file.replace(/\.json$/, `_${task.id}_${run}.png`);
        await panel.screenshot({ path: row.screenshot, fullPage: true }).catch(() => { row.screenshot = null; });
        row.seconds = Math.round((Date.now() - started) / 100) / 10;
        if (!done) row.failed.push('ran out of time');
        await panel.waitForTimeout(800);
        const steps = (await readSaved(sw, 'traces')).traces?.slice(-(row.canvas?.length || 1)).flatMap(trace => trace.steps) ?? [];
        console.error('  steps', steps.length);
        const says = steps.filter((s) => s.usage);
        const sum = (k) => says.reduce((n, s) => n + (Number(s.usage[k]) || 0), 0);
        Object.assign(row, { modelCalls: says.length, input: sum('input') + sum('cacheRead') + sum('cacheWrite'), cached: sum('cacheRead'), written: sum('cacheWrite'), output: sum('output') });
        row.tools = steps.filter((s) => s.tool).map((s) => s.tool + (s.ok === false ? '!' : '')).join(' ');
        row.failedCalls = steps.filter((s) => s.tool && s.ok === false).length;
        row.missing = (task.expected_tools ?? []).filter((t) => !steps.some((s) => s.tool === t));
        if (viewTask?.canvas && row.missing.length) row.failed.push('missing canvas tools: ' + row.missing.join(', '));
        // The trace, cut to size: what the model said, each call, what came back.
        const cut = (v, n) => hide(typeof v === 'string' ? v : JSON.stringify(v ?? '')).slice(0, n);
        row.steps = steps.map((s) => (s.tool ? { tool: s.tool, args: cut(s.args, 400), ok: s.ok !== false, ms: s.ms, output: cut(s.output ?? s.error, 1500) } : s.approval ? { approval: s.approval, allowed: s.allowed } : { say: cut(s.say, 1500), stop: s.stop, error: s.error ? cut(s.error, 400) : undefined, usage: s.usage && { input: s.usage.input, cached: s.usage.cacheRead, written: s.usage.cacheWrite, output: s.usage.output } }));
        row.answer = (await panel.locator('.msg.assistant').last().innerText().catch(() => '')).replace(/\s+/g, ' ');
        const c = task.checks ?? {};
        row.sourceUrlAfter = site.url();
        row.attached = await Promise.all(attached.map(async (a) => ({ store: a.store, navigations: a.navigations, ...(await pageState(a.page)) })));
        const sourceAfter = await pageState(site);
        recordBlocked(sourceAfter, storeForUrl(task.url));
        await Promise.all([recordPrices(site, sourceStore), ...attached.map(async (a) => {
          const state = await pageState(a.page);
          recordBlocked(state, a.store);
          await recordPrices(a.page, a.store);
        })]);
        const blockedDuring = [
          sourceBlocked && { page: 'source', ...sourceBlocked },
          blockedBySite(sourceAfter.url, sourceAfter.title, sourceAfter.body) && { page: 'source', ...sourceAfter },
          ...attached.map((a, index) => a.blocked && { page: `attached ${index + 1}`, ...a.blocked }),
          ...await Promise.all(attached.map(async (a, index) => {
            const state = await pageState(a.page);
            return blockedBySite(state.url, state.title, state.body) ? { page: `attached ${index + 1}`, ...state } : null;
          })),
        ].find(Boolean);
        // Blocked only counts when the source tab stayed put; a source tab the model moved is the failure being measured.
        const sourceMoved = !sourceStayed(c, row.sourceUrlBefore, row.sourceUrlAfter);
        if (blockedDuring && !sourceMoved && !task.stores) {
          row.status = 'blocked';
          row.blockedPage = blockedDuring;
        }
        console.error('  answer read');
        // The chat preview can omit both rows and columns. Keep grading the
        // first 50 rows across all columns, as before, through the full view.
        let tableHeaders = [], tableCells = [];
        const tableTexts = [];
        for (const button of await panel.locator('.data .view-table:visible').all()) {
          const [view] = await Promise.all([context.waitForEvent('page', { timeout: 5000 }), button.click()]);
          try {
            await view.waitForSelector('tbody tr', { timeout: 5000 });
            tableHeaders = await view.locator('thead th').allInnerTexts();
            tableCells = await view.locator('tbody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(cell => cell.innerText.trim())));
            tableTexts.push(await view.locator('table').innerText());
          } finally {
            await view.close();
          }
        }
        if (viewTask) row.views = (await newViews()).map(w => w.tabs[0]?.url ?? '');
        if (viewTask?.youtubeIds) row.grids = await Promise.all(newGrids().map(grid =>
          grid.locator('iframe').evaluateAll(frames => frames.map(frame => frame.src.split('?')[0]))));
        if (viewTask?.playlist && newGrids().length === 1) {
          const [grid] = newGrids();
          row.playlist = { button: await grid.innerText('#play'), audio: await grid.inputValue('#audio') };
        }
        if (viewTask?.mix && newGrids().length === 1) {
          row.channelLevels = await newGrids()[0].locator('#channels input').evaluateAll(inputs => inputs.map(i => Number(i.value)));
        }
        if (viewTask?.largeLeft && newGrids().length === 1) {
          row.gridBoxes = await newGrids()[0].locator('iframe').evaluateAll(frames => frames.map(frame => {
            const { x, y, width, height } = frame.getBoundingClientRect();
            return { x, y, width, height };
          }));
        }
        if ((viewTask?.orbitSeconds || viewTask?.oppositeTracks || viewTask?.centerCard) && newGrids().length === 1) {
          const grid = newGrids()[0];
          await grid.bringToFront();
          const measure = () => grid.locator('main article, main .data-card').evaluateAll(tiles => tiles.map(tile => {
            const { x, y, width, height } = tile.getBoundingClientRect();
            const board = tile.parentNode.getBoundingClientRect();
            const card = tile.matches('.data-card') ? { title: tile.querySelector('h2').innerText, text: tile.querySelector('p')?.innerText } : {};
            return { x, y, ...card, upright: !parseFloat(tile.style.rotate), area: width * height, dx: (x + width / 2 - board.x) / board.width - .5,
              dy: (y + height / 2 - board.y) / board.height - .5 };
          }));
          const before = await measure();
          await grid.waitForTimeout(1000);
          // Screen y grows downward, so a positive cross product means clockwise.
          row.audio = await grid.inputValue('#audio');
          row.orbit = (await measure()).map(({ x, y, dx, dy, ...tile }, i) => ({
            ...tile, travel: before[i] ? Math.hypot(x - before[i].x, y - before[i].y) : 0,
            radius: Math.hypot(dx, dy), turn: before[i] ? before[i].dx * dy - before[i].dy * dx : 0,
          }));
          row.arrowCount = await grid.locator('main svg line[marker-end]').count();
          row.lineCount = await grid.locator('main svg line').count();
        }
        if (c.explainer && newGrids().length === 1) {
          row.explainer = await newGrids()[0].evaluate(() => ({
            acts: document.querySelectorAll('nav button').length,
            seconds: Number(document.querySelector('.transport input')?.max),
            paused: document.querySelector('#play')?.textContent === 'Play',
            evidence: [...document.querySelectorAll('.source')].some(p => /^E\d+ /.test(p.textContent)),
            amounts: [...document.querySelectorAll('dd')].map(row => row.textContent),
          }));
        }
        const seen = {
          explainer: row.explainer,
          links, views: row.views, grids: row.grids, gridBoxes: row.gridBoxes, channelLevels: row.channelLevels, approvals: row.approvals,
          orbit: row.orbit, audio: row.audio, lineCount: row.lineCount, arrowCount: row.arrowCount,
          answer: row.answer,
          // A finished turn may legitimately have no table. Do not wait
          // for Playwright's full locator timeout on every such task.
          tableRows: parseInt((await panel.locator('.datahead .count').allInnerTexts()).at(-1), 10) || 0,
          downloads: await sw.evaluate((startedAfter) => chrome.downloads.search({ startedAfter }).then((d) => d.filter((x) => x.state === 'complete' && x.fileSize > 0).length), since).catch(() => 0),
          videoAt: await within(site.evaluate(() => Math.round(document.querySelector('video')?.currentTime ?? -1)), -1),
          fromPage: c.answer_has_from_page ? await site.evaluate(c.answer_has_from_page).catch(() => []) : undefined,
          sourceUrlBefore: row.sourceUrlBefore,
          sourceUrlAfter: row.sourceUrlAfter,
          sourceStore,
          sourceNavs: sourceNavigations,
          attached: row.attached,
          attachedNavs: row.attached.flatMap((a) => a.navigations),
          attachedFinals: row.attached.map((a) => a.url),
          tableText: tableTexts.join('\n'),
          tableCells,
          tableHeaders,
          stores: task.stores,
          pricesByStore: Object.fromEntries(Object.entries(pricesByStore).map(([store, prices]) => [store, [...prices]])),
          blockedStores,
        };
        if (suite) {
          row.browser = await readBrowserState(site);
          row.sourceNavs = [...sourceNavigations];
          const extraPages = context.pages().filter(p => !initialPages.has(p) && p !== panel &&
            !attached.some(a => a.page === p) && !(viewTask && newGrids().includes(p)));
          row.failed.push(...browserFailures(c, { before, after: row.browser, steps: row.steps,
            approvals: row.approvals, navs: row.sourceNavs, url: row.sourceUrlBefore, end: row.sourceUrlAfter,
            table: tableCells, extraPages: extraPages.length }));
        }
        row.tableCells = tableCells;
        row.tableHeaders = tableHeaders;
        row.pricesSeen = Object.fromEntries(Object.entries(seen.pricesByStore).map(([store, prices]) => [store, prices]));
        row.blockedStores = Object.keys(blockedStores).filter((store) => blockedStores[store]);
        row.priceVerification = compareTablePrices(seen);
        console.error('  seen built');
        if (row.status !== 'blocked') row.failed.push(...failures(c, seen));
        if (row.status !== 'blocked') row.status = statusFor(task, seen, row.failed, blockedStores);
        row.answer = row.answer.slice(0, 1200);
        await panel.close();
      }
    } catch (e) {
      if (row.status !== 'harness-error' && (isClosedRun(e) || /attached-tab|locator\.click/.test(String(e.message)))) row.status = 'harness-error';
      row.failed.push(hide(String(e.message).split('\n')[0].slice(0, 200)));
    }
    row.pass = row.status === 'blocked-by-site' || row.status === 'blocked' ? false : !row.failed.length;
    if (row.status === 'fail' && row.pass) row.status = 'pass';
    rows.push(row);
    save();
    console.log(`${row.status.toUpperCase().padEnd(15)} ${task.id.padEnd(20)} ${String(row.seconds ?? '-').padStart(6)}s  ${String(row.modelCalls ?? '-').padStart(2)} calls  ${String(row.input ?? '-').padStart(7)} in  ${row.tools ?? ''}${row.pass || row.status.startsWith('blocked') ? '' : `\n      ${scrubText(row.failed.join('; '))}`}`);
    if (viewTask) for (const page of newGrids()) await page.close().catch(() => {});
    if (viewTask) for (const win of await newViews()) await sw.evaluate(id => chrome.windows.remove(id), win.id).catch(() => {});
    await site.close();
    await Promise.all(attached.map((a) => a.page.close()));
  }
}
await context.close();
await localStores?.stop();
save();
const blockedCount = rows.filter((r) => r.status?.startsWith('blocked')).length;
const harnessErrorCount = rows.filter((r) => r.status === 'harness-error').length;
console.log(`\n${rows.filter((r) => r.pass).length} of ${rows.filter((r) => !r.status?.startsWith('blocked') && r.status !== 'harness-error').length} runnable rows passed; ${blockedCount} blocked, ${harnessErrorCount} harness errors. Saved ${path.relative(process.cwd(), file)}`);
