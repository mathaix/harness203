// The shared panel controls for user-started console and network watching.
import { refreshAgent } from './agent.js';
import { addNote } from './chat.js';
import { isWatchingTab, onWatchChange, startWatchingTab, stopWatchingTab, watchCounts } from './cdp.js';
import { $, h, plural } from './dom.js';
import { state } from './state.js';
import { siteOf } from './urls.js';

const BLOCKED = 'Chrome is blocking the debugger for this extension (often a work or school policy), so watching did not start.';
const STARTED = 'Watching this tab. Reproduce the problem, then ask what went wrong. Cookies, sign-in headers and secrets are left out. Chrome shows a “debugging” bar while this is on.';

function setStatus(text, kind = '') {
  const status = $('watch-status');
  if (!status) return;
  status.className = `test${kind ? ` ${kind}` : ''}`;
  status.textContent = text;
}

function watchChip() {
  let chip = $('watch-chip');
  if (chip || !$('tabinfo')) return chip;
  chip = h('button', {
    id: 'watch-chip',
    type: 'button',
    title: 'Stop watching this tab',
    'aria-label': 'Stop watching this tab',
    hidden: true,
    onclick: () => toggleWatch(),
  });
  $('tabinfo').after(chip);
  return chip;
}

export function renderWatch() {
  const tabId = state.tab?.id;
  const on = isWatchingTab(tabId);
  const counts = watchCounts(tabId);
  const btn = $('watch-tab');
  if (btn) {
    btn.disabled = !tabId || !siteOf(state.tab?.url);
    btn.textContent = on ? 'Stop watching' : 'Watch this tab';
    btn.className = on ? 'ghost danger' : 'primary';
  }
  const count = $('watch-count');
  if (count) count.textContent = on ? `watching · ${plural(counts.errors, 'error')}` : 'off';
  const chip = watchChip();
  if (chip) {
    chip.hidden = !on;
    chip.textContent = counts.errors ? `Watching · ${plural(counts.errors, 'error')}` : 'Watching';
  }
  if (on) setStatus(`Watching errors and network requests on this tab. ${plural(counts.errors, 'error')} and ${plural(counts.requests, 'request')} recorded.`, 'ok');
  else setStatus('');
}

export async function toggleWatch() {
  const tabId = state.tab?.id;
  if (!tabId) return;
  if (isWatchingTab(tabId)) {
    const counts = watchCounts(tabId);
    await stopWatchingTab(tabId);
    const text = `Stopped watching. ${plural(counts.errors, 'error')} and ${plural(counts.requests, 'request')} were recorded.`;
    setStatus(text);
    addNote(text);
    return;
  }
  if (!siteOf(state.tab?.url)) return addNote('Watching works on web pages only, not on this page.');
  try {
    const started = await startWatchingTab(tabId, state.tab?.url);
    if (!started) {
      setStatus(BLOCKED, 'bad');
      addNote(BLOCKED, 'error');
      return;
    }
    setStatus('Watching errors and network requests on this tab. 0 errors and 0 requests recorded.', 'ok');
    addNote(STARTED);
  } catch (err) {
    const reason = String(err?.message || err);
    setStatus(reason, 'bad');
    addNote(reason, 'error');
  }
}

export function wireWatch() {
  $('watch-tab')?.addEventListener('click', toggleWatch);
  let wasWatching = isWatchingTab(state.tab?.id);
  onWatchChange(() => {
    const watching = isWatchingTab(state.tab?.id);
    renderWatch();
    if (watching !== wasWatching) refreshAgent();
    wasWatching = watching;
  });
}
