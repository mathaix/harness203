// Independent extension window. Only the opener's table and display choices
// arrive here. Filtering, sorting and exporting never call the agent.
import { $, download, h, plural } from './dom.js';
import { delimited, tableFile } from './table-export.js';
import { tableMatches } from './table-view.js';

const channel = new BroadcastChannel(location.hash.slice(1));
const pageSize = 50;
const grid = document.querySelector('.grid');
const search = $('search');
let table, host, pins, matches, sort, direction, start = 0;
let copiedTimer;

function exportTable() {
  return { columns: table.columns, rows: matches };
}

$('csv').onclick = () => {
  const file = tableFile(host, exportTable());
  download(file.name, file.text, file.type);
  channel.postMessage({ saved: file });
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(delimited(exportTable(), '\t'));
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Copy failed';
  }
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { if ($('copy')) $('copy').textContent = 'Copy'; }, 1800);
};

function renderPage() {
  const end = Math.min(start + pageSize, matches.length);
  const rows = matches.slice(start, end).map(row => h('tr', {}, table.columns.map((_, i) => {
    const value = String(row[i] ?? '');
    return h('td', {}, /^https?:\/\/\S+$/i.test(value)
      ? h('a', { href: value, target: '_blank', rel: 'noopener noreferrer', text: value }) : value);
  })));
  document.querySelector('tbody').replaceChildren(...rows);
  grid.scrollTop = 0;
  $('empty').hidden = matches.length > 0;
  document.querySelector('.pager').hidden = matches.length <= pageSize;
  $('range').textContent = `${start + 1}–${end} of ${matches.length}`;
  $('prev').disabled = start === 0;
  $('next').disabled = end === matches.length;
}
$('prev').onclick = () => { start -= pageSize; renderPage(); };
$('next').onclick = () => { start += pageSize; renderPage(); };

function filter() {
  matches = tableMatches(table.rows, search.value, sort, direction);
  start = 0;
  $('matches').textContent = `${matches.length} of ${plural(table.rows.length, 'row')}`;
  $('csv').disabled = $('copy').disabled = !matches.length;
  $('csv').textContent = 'CSV · ' + plural(matches.length, 'row');
  $('copy').title = 'Copy ' + plural(matches.length, 'row');
  renderPage();
}
search.oninput = filter;
$('clear').onclick = () => { search.value = ''; filter(); search.focus(); };

function headers() {
  const head = document.querySelector('thead tr');
  head.replaceChildren(...table.columns.map((name, index) => {
    const th = h('th', { scope: 'col' }, h('button', { text: name, onclick: () => {
      direction = sort === index ? -direction : 1;
      sort = index;
      for (const sibling of head.children) sibling.removeAttribute('aria-sort');
      th.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
      filter();
    } }));
    if (sort === index) th.setAttribute('aria-sort', direction === 1 ? 'ascending' : 'descending');
    return th;
  }));
}

function updatePins() {
  for (const [index, box] of $('choices').querySelectorAll('input').entries()) {
    const position = pins.indexOf(table.columns[index]);
    box.checked = position >= 0;
    box.disabled = !box.checked && pins.length >= 3;
    box.nextElementSibling.textContent = box.checked ? String(position + 1) : '';
  }
  $('reset').disabled = !pins.length;
}
function setPins(names) {
  pins = names;
  updatePins();
  channel.postMessage(pins);
}
$('reset').onclick = () => setPins([]);

const timeout = setTimeout(() => { $('waiting').textContent = 'Table unavailable. Open it again from the chat.'; }, 5000);
channel.onmessage = ({ data }) => {
  clearTimeout(timeout);
  if (data === 'closed') {
    clearTimeout(copiedTimer);
    channel.close();
    document.body.replaceChildren(h('p', { id: 'waiting', text: 'This table is no longer open in chat.' }));
    table = matches = null;
    window.close();
    return;
  }
  const first = !table;
  const columnsChanged = first || table.columns.length !== data.table.columns.length;
  ({ table, host, pins } = data);
  $('waiting').hidden = true;
  document.querySelector('main').hidden = false;
  if (columnsChanged) {
    headers();
    $('choices').replaceChildren(...table.columns.map(name => h('label', {},
      h('input', { type: 'checkbox', onchange: e => setPins(e.target.checked ? [...pins, name] : pins.filter(n => n !== name)) }),
      h('span'), name,
    )));
  }
  updatePins();
  filter();
  if (first) search.focus();
};
channel.postMessage('ready');
