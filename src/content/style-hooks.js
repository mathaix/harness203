// One instance in the top document. The worker supplies only styles for
// this address. Never read page-provided CSS or run commands on navigation.
import { cssLoads, journal, quietly, recordStyle, resetEdits } from './edits.js';
import { checkStyleCss } from '../style-hooks.js';

let request = 0;
let address = '';
let reported = '';
const temporary = (entry) => entry.css && !entry.revision;

export const styleStatus = () => ({
  canKeep: /^https?:$/.test(location.protocol) && journal.some(temporary),
  applied: journal.filter((entry) => entry.revision).map((entry) => entry.revision),
});

export const draftCss = () => journal.filter(temporary).map((entry) => entry.css).join('\n');

// Storage notifications can arrive before or after the save completes.
// Replace just the temporary sheets the user inspected, once.
export async function keptStyle(css) {
  if (draftCss() === css) removeStyles(temporary);
  await refreshStyles();
  return {};
}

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

export async function refreshStyles() {
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return;
  const href = location.href;
  const current = ++request;
  if (address !== href) {
    address = href;
    undone.clear();
    // Leave the old scope immediately, even if the worker is still waking up.
    if (journal.some((entry) => entry.revision)) removeStyles((entry) => entry.revision);
  }
  let rules;
  try {
    rules = await chrome.runtime.sendMessage({ type: 'styles:get', path: location.pathname });
  } catch {
    return;
  }
  if (current !== request || location.href !== href || !Array.isArray(rules)) return;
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
        if (cssLoads(rule.css).length) continue;
        recordStyle(rule.css, rule.revision);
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

export function watchStyles() {
  refreshStyles();
  window.navigation?.addEventListener('currententrychange', () => {
    if (location.href !== address) refreshStyles();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refreshStyles();
  });
}
