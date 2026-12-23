// One instance in the top document. The worker supplies only styles for
// this address. Never read page-provided CSS or run commands on navigation.
import { cssLoads, journal, peeking, quietly, recordStyle, resetEdits } from './edits.js';
import { checkStyleCss, matchesStyle } from '../style-hooks.js';

let request = 0;
let path = '';
let reported = '';
const temporary = (entry) => entry.css && !entry.revision;

export const styleStatus = () => ({
  canKeep: /^https?:$/.test(location.protocol) && journal.some(temporary),
  applied: journal.filter((entry) => entry.revision && (peeking || entry.live())).map((entry) => entry.revision),
});

// Take ownership from the isolated journal, never from DOM attributes.
// Several sheets can belong to one revision of an automatic hook.
export function styleDraft() {
  const entries = journal.filter(temporary);
  const sources = [...new Set(entries.map(entry => entry.hook?.sha256).filter(Boolean))];
  return { css: entries.map(entry => entry.css).join('\n'), sources };
}

// Storage notifications can arrive before or after the save completes.
// Replace just the temporary sheets the user inspected, once.
export async function keptStyle({ css, sources }) {
  const current = styleDraft();
  if (current.css === css && current.sources.join() === sources.join()) removeStyles(temporary);
  await refreshStyles();
  return {};
}

// A test shows its styles only until the editor is done with them.
export const undoRun = (run) => run && removeStyles((entry) => entry.hook?.run === run);

const undone = new Set();

export function undoVisit() {
  request++;
  reported = '';
  for (const edit of journal) if (edit.revision) undone.add(edit.revision);
  return resetEdits();
}

function removeStyles(predicate) {
  quietly(() => {
    for (let i = journal.length - 1; i >= 0; i--) {
      if (!predicate(journal[i])) continue;
      journal[i].undo();
      journal.splice(i, 1);
    }
  });
}

export async function refreshStyles(again) {
  if (window !== window.top || document.prerendering || !/^https?:$/.test(location.protocol)) return;
  const current = ++request;
  // Only the path selects styles. A jump to a heading or a query change
  // must neither interrupt an in-flight lookup nor reverse Undo.
  if (path !== location.pathname) {
    path = location.pathname;
    undone.clear();
    // Drop only styles that left their approved scope: saved styles and CSS
    // a hook run added. Keep matching nodes in place while the worker checks
    // the new route. CSS the user asked for in chat has no path and stays.
    if (journal.length) removeStyles((entry) => entry.path &&
      !matchesStyle({ origin: location.origin, path: entry.path }, location.href));
  }
  let rules;
  try {
    rules = await chrome.runtime.sendMessage({ type: 'styles:get', path });
  } catch {
    return;
  }
  if (current !== request || location.pathname !== path) return;
  // No list means the worker could not confirm this path yet. Keep what is
  // applied, and ask once more when Chrome has had time to catch up.
  if (!Array.isArray(rules)) {
    if (again !== true) setTimeout(() => refreshStyles(true), 1000);
    return;
  }
  const revisions = new Set(rules.map((rule) => rule.revision));
  for (const key of undone) if (!revisions.has(key)) undone.delete(key);
  const active = rules.filter((rule) => !undone.has(rule.revision));
  const applied = journal.filter((entry) => entry.revision);
  // Rebuild in saved order if a revision changed. Unrelated edits stay in the journal.
  if (applied.length !== active.length || applied.some((entry, i) => entry.revision !== active[i].revision)) {
    if (applied.length) removeStyles((entry) => entry.revision);
    for (const rule of active) {
      try {
        checkStyleCss(rule.css);
        cssLoads(rule.css, true);
        recordStyle(rule.css, rule.revision, rule.path);
      } catch {
        // A broken style must not prevent the other approved rules from running.
      }
    }
  }
  // A fast second navigation can supersede the request that removed a
  // style. Report the final revisions against what the panel last heard.
  const appliedKey = styleStatus().applied.join(',');
  if (reported !== appliedKey) {
    reported = appliedKey;
    chrome.runtime.sendMessage({ type: 'styles:changed' }).catch(() => {});
  }
}

export function watchPageHooks(documentId) {
  let lastPath = location.pathname;
  const report = (event, loadPath) => {
    // Only an open panel can start a skill. Never send page content here.
    chrome.runtime.sendMessage({ type: 'hook:visit', event, documentId, path: lastPath, loadPath }).catch(() => {});
  };
  const visit = event => {
    if (document.prerendering) return;
    lastPath = location.pathname;
    refreshStyles();
    report(event);
  };

  // Both injection paths install the watcher and restore local styles. Only
  // document-load.js, in the manifest, signals a real initial document.
  refreshStyles();
  window.navigation?.addEventListener('currententrychange', event => {
    if (event.isTrusted && location.pathname !== lastPath) visit('page:navigate');
  });
  window.addEventListener('pageshow', event => {
    if (event.isTrusted && event.persisted) visit('page:load');
  });
  return openingPath => {
    // A router can rewrite the URL before document_idle. Send one visit
    // with both paths so load and navigation grants are checked separately.
    const loaded = () => {
      lastPath = location.pathname;
      if (openingPath && openingPath !== lastPath) report('page:navigate', openingPath);
      else report('page:load');
    };
    if (!document.prerendering) return loaded();
    document.addEventListener('prerenderingchange', () => {
      refreshStyles();
      loaded();
    }, { once: true });
  };
}
