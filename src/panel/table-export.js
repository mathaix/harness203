import { download } from './dom.js';

// Scraped text is untrusted. A cell that starts like a formula would be run by
// a spreadsheet, so it gets a leading apostrophe, which spreadsheets show as text.
const guard = (v) => (/^[=+\-@\t\r]/.test(v) ? "'" + v : v);

export function delimited(table, sep) {
  const cell = (v) => {
    v = guard(String(v ?? ''));
    if (sep === '\t') return v.replace(/[\t\r\n]+/g, ' ');
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  return [table.columns, ...table.rows].map((r) => r.map(cell).join(sep)).join(sep === '\t' ? '\n' : '\r\n');
}

export function downloadTable(host, table) {
  download(`${host}-${table.rows.length}-rows-${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + delimited(table, ','), 'text/csv;charset=utf-8');
}
