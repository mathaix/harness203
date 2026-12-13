// A user-driven export. Only the spreadsheet ID and range go to Google for
// comparison. The panel holds the preview, never the model or chat history.
import { h, plural } from './dom.js';
import { appFor } from './integrations.js';
import { state } from './state.js';

export function sheetsConnections() {
  return [...state.toolServers.values()].filter((s) => s.status === 'ready' && appFor(s.config.url)?.name === 'google-sheets' &&
    ['get_values', 'append_values'].every((name) => s.tools.some((tool) => tool.name === name)));
}

export const sheetLabel = (server) => server.config.name === 'google-sheets' ? 'Google Sheets' : 'Google Sheets · ' + server.config.name;

export function sheetPlan(table, existing) {
  if (!Array.isArray(existing) || !existing.every(Array.isArray)) throw new Error('Google did not return readable rows.');
  const safe = (value) => /^\s*[=+@-]/.test(value) ? "'" + value : String(value ?? '');
  const columns = table.columns.map(safe);
  if (existing.length && (existing[0].length !== columns.length || columns.some((name, i) => existing[0][i] !== name))) {
    throw new Error('The column headings differ. Choose an empty tab or one with the same headings in the same order.');
  }
  const key = ['profile', 'source url', 'url', 'link', 'source'].map((name) => columns.findIndex((c) => c.trim().toLowerCase() === name)).find((i) => i >= 0);
  const seen = new Set(existing.slice(1).map((row) => row[key]));
  const rows = [];
  for (const row of table.rows) {
    const link = row[key];
    if (key != null && /^https?:\/\/\S+$/i.test(link)) {
      if (seen.has(link)) continue;
      seen.add(link);
    }
    rows.push(columns.map((_, i) => safe(row[i])));
  }
  return { columns, rows, values: existing.length ? rows : [columns, ...rows], match: columns[key] };
}

function responseData(result) {
  let data = result?.structuredContent;
  if (!data) {
    try { data = JSON.parse(result?.content?.[0]?.text); } catch { return; }
  }
  return data?.content ?? data;
}

function valuesFrom(result) {
  const data = responseData(result);
  return data?.values ?? (typeof data?.range === 'string' ? [] : undefined);
}

export function sheetExport(server, table, say) {
  const url = h('input', { type: 'url', required: true, placeholder: 'https://docs.google.com/spreadsheets/…' });
  const tab = h('input', { required: true, value: 'Sheet1' });
  const preview = h('div', { class: 'sheet-preview', 'aria-live': 'polite' });
  const compare = h('button', { type: 'submit', class: 'primary', text: 'Read sheet & compare' });
  const cancel = h('button', { type: 'button', class: 'ghost', text: 'Cancel', onclick: () => form.remove() });
  const form = h('form', { class: 'sheet-export', autocomplete: 'off' },
    h('strong', { text: 'Save to ' + sheetLabel(server) }),
    h('label', {}, 'Spreadsheet URL', url), h('label', {}, 'Sheet tab', tab),
    h('div', { class: 'actions' }, compare, cancel), preview,
  );
  const current = () => sheetsConnections().includes(server);
  form.oninput = () => preview.replaceChildren();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const spreadsheetId = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)(?:[/?#]|$)/.exec(url.value)?.[1];
    if (!spreadsheetId || !tab.value.trim()) {
      preview.textContent = 'Enter a Google Sheets URL and the name of the sheet tab.';
      return;
    }
    if (!current()) {
      preview.textContent = 'Connection changed. Close this preview and reopen it from Send.';
      return;
    }
    const range = "'" + tab.value.replaceAll("'", "''") + "'!A:ZZ";
    const target = { spreadsheetId, range };
    const open = h('a', { text: 'Open spreadsheet', href: 'https://docs.google.com/spreadsheets/d/' + spreadsheetId, target: '_blank', rel: 'noopener noreferrer' });
    const busy = h('span', { text: 'Reading the sheet…' });
    preview.replaceChildren(busy);
    compare.disabled = true;
    try {
      const result = await server.call('get_values', target, AbortSignal.timeout(30000));
      if (!busy.isConnected) return;
      if (result?.isError) throw new Error('Check the sheet name and read access, then try again.');
      const plan = sheetPlan(table, valuesFrom(result));
      const count = plural(plan.rows.length, 'row');
      const append = h('button', { type: 'button', class: 'primary', text: 'Append ' + count, disabled: !plan.rows.length });
      append.onclick = async () => {
        if (!current()) return preview.replaceChildren('Connection changed. Compare again.');
        append.disabled = compare.disabled = cancel.disabled = url.disabled = tab.disabled = true;
        say('Saving to Google Sheets…');
        try {
          const saved = await server.call('append_values', { ...target, values: plan.values });
          const data = responseData(saved);
          if (saved?.isError || data?.updates?.updatedRows !== plan.values.length) throw new Error();
          say('Saved ' + count + ' to ' + tab.value + '.', false, open);
        } catch {
          say('Save unconfirmed. Check the spreadsheet before trying again.', true, open);
        }
        form.remove();
      };
      preview.replaceChildren(
        h('div', { text: plan.match ? (table.rows.length - plan.rows.length) + ' skipped by matching ' + plan.match + ' links.' : 'No link column. All rows will be added.' }),
        h('div', { class: 'datascroll' }, h('table', {},
          h('thead', {}, h('tr', {}, plan.columns.map((text) => h('th', { text })))),
          h('tbody', {}, plan.rows.map((row) => h('tr', {}, row.map((text) => h('td', { text }))))))),
        plan.rows.length ? append : 'No new rows.', open,
      );
    } catch (error) {
      if (busy.isConnected) preview.textContent = error.message;
    } finally {
      compare.disabled = false;
    }
  };
  return form;
}
