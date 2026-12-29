// The History view.
import { stepFor } from './chat.js';
import { $, clip, download, h, icon, markdown, plural } from './dom.js';
import { clearHistory, loadHistory, removeEntry } from './history.js';
import { saveSettings, state } from './state.js';
import { delimited } from './tables.js';
import { hostOf, siteOf } from './urls.js';
import { onView, showView } from './views.js';

// What a person wants to look back on: the page, the question, the answer.
export function historyEntry(trace, crash) {
  const stops = trace.steps.map((s) => s.stop);
  const error = crash || trace.steps.find((s) => s.error)?.error || '';
  return {
    id: trace.id,
    at: trace.startedAt,
    url: trace.page?.url ?? '',
    title: trace.page?.title ?? '',
    asked: trace.prompt || '(selection only)',
    about: trace.selections ?? [],
    reported: clip(trace.steps.filter((s) => s.say?.trim()).map((s) => s.say.trim()).join('\n\n'), 6000),
    did: trace.steps.filter((s) => s.tool).map((s) => s.summary || stepFor(s.tool)[s.ok ? 2 : 3]),
    result: error || stops.includes('error') ? 'failed' : stops.includes('aborted') ? 'stopped' : 'finished',
    error: clip(String(error), 500),
    model: trace.model?.model ?? '',
  };
}

const whenText = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// Local answers are read-only here. Never put a previous question into the composer or a model request.
export async function recentWork(welcome, firstTime) {
  const { site } = welcome.dataset;
  const slot = h('div');
  welcome.parentElement.querySelector('.first-time')?.remove();
  welcome.replaceChildren(slot);
  const all = state.settings.history ? await loadHistory().catch(() => []) : [];
  if (!slot.isConnected) return;
  if (state.settings.history && !all.length) {
    slot.append(h('img', { class: 'banner', src: 'banner-panel.svg', alt: 'Harness203: your personal browser assistant' }));
    welcome.parentElement.append(firstTime());
    return;
  }
  const recent = site && all.filter(e => siteOf(e.url) === site).slice(-3).reverse();
  const history = h('button', { type: 'button', class: 'link', text: 'View history', onclick: () => {
    showView('history');
    $('history-search').focus();
  } });
  slot.append(h('div', { class: 'welcome-heading' }, h('h2', { text: 'New chat' }), history));
  if (recent.length) {
    const list = h('div', { class: 'recent-work' }, h('h3', { text: 'Recent on ' + hostOf(site) }));
    for (const e of recent) {
      list.append(h('details', {},
        h('summary', {}, icon('clock', 'small'), h('span', { text: e.asked }), h('time', { text: whenText(e.at) })),
        h('p', { text: e.reported || e.error || 'No answer recorded.' })));
    }
    slot.append(list);
  }
  slot.append(h('h3', { text: 'Ask about this page' }));
}

function historyCard(e) {
  const site = siteOf(e.url) ? hostOf(siteOf(e.url)) : 'not a website';
  const reported = h('div', { class: 'reported msg' });
  markdown(e.reported || e.error || '(nothing was reported)', reported);
  const more = h('button', { type: 'button', class: 'link more', text: 'Show all', onclick: () => more.textContent = reported.classList.toggle('open') ? 'Show less' : 'Show all' });
  const copyText = e.reported || e.error || '';
  const copyBtn = copyText
    ? h('button', {
        type: 'button',
        class: 'ghost entry-copy',
        text: 'Copy answer',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(copyText);
            copyBtn.textContent = 'Copied';
          } catch {
            copyBtn.textContent = 'Copy failed';
          } finally {
            setTimeout(() => (copyBtn.textContent = 'Copy answer'), 1500);
          }
        },
      })
    : null;
  const long = (e.reported || '').length > 280 || (e.reported || '').split('\n').length > 4;
  return h(
    'div',
    { class: 'entry' + (e.result === 'finished' ? '' : ' bad') },
    h('div', { class: 'meta' }, h('span', { text: `${whenText(e.at)} · ${site}${e.result === 'finished' ? '' : ' · ' + e.result}` }), h('button', { type: 'button', class: 'ghost danger', title: 'Remove this entry', 'aria-label': 'Remove this entry', onclick: () => removeEntry(e.id) }, icon('x', 'small'))),
    siteOf(e.url) ? h('a', { class: 'where', href: e.url, target: '_blank', rel: 'noreferrer noopener', title: e.url, text: e.title || e.url }) : h('div', { class: 'where', text: e.title || e.url || 'A page Chrome keeps private' }),
    h('div', { class: 'label', text: 'Asked' }),
    h('div', { class: 'asked', text: e.asked + (e.about?.length ? `  (about: ${e.about.join(', ')})` : '') }),
    h('div', { class: 'label', text: 'Reported' }),
    reported,
    long || copyBtn ? h('div', { class: 'entry-actions' }, long ? more : null, copyBtn) : null,
    e.did?.length ? h('div', { class: 'did', text: e.did.join(' · ') }) : null,
  );
}

export async function renderHistory() {
  const all = (await loadHistory()).toReversed();
  const q = $('history-search').value.trim().toLowerCase();
  const shown = q ? all.filter((e) => [e.url, e.title, e.asked, e.reported].join('\n').toLowerCase().includes(q)) : all;
  const pages = new Set(all.map((e) => e.url)).size;
  const paused = state.settings.history === false;
  $('history-paused').hidden = !paused;
  $('history-count').textContent = all.length ? `${plural(all.length, 'question')} on ${plural(pages, 'page')}${q ? ` · ${shown.length} shown` : ''}` : '';
  $('history-download').disabled = $('history-clear').disabled = !all.length;
  const cards = shown.slice(0, 200).map(historyCard);
  if (shown.length > 200) cards.push(h('p', { class: 'hint', text: `Showing the newest 200 of ${shown.length} matching questions. Narrow your search or export CSV to see all.` }));
  const emptyText = all.length
    ? 'Nothing matches that search.'
    : paused ? 'Turn history on to keep new answers here.' : 'Your first question and answer will appear here.';
  $('history-list').replaceChildren(...(shown.length ? cards : [h('p', { class: 'hint', text: emptyText })]));
}

async function downloadHistory() {
  const all = await loadHistory();
  const table = {
    columns: ['when', 'site', 'page', 'address', 'asked', 'reported', 'steps', 'result', 'model'],
    rows: all.map((e) => [e.at, siteOf(e.url) ? hostOf(siteOf(e.url)) : '', e.title, e.url, e.asked, e.reported || e.error, (e.did ?? []).join('; '), e.result, e.model]),
  };
  download(`harness203-history-${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + delimited(table, ','), 'text/csv;charset=utf-8');
}

export function wireHistory() {
  $('history-search').addEventListener('input', renderHistory);
  $('history-download').addEventListener('click', downloadHistory);
  $('history-clear').addEventListener('click', clearHistory);
  $('history-on').addEventListener('change', (e) => saveSettings({ history: e.target.checked }));
  $('history-resume')?.addEventListener('click', async () => {
    await saveSettings({ history: true });
    renderHistory();
  });
}

onView('history', renderHistory);
