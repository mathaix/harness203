import { check } from '../../tools/browser-layout/check.js';
import manifest from '../../tools/visual-explainer/tool.json' with { type: 'json' };

const schema = { type: 'object', required: manifest.required, properties: manifest.parameters };
export const stamp = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

export function amount(value, unit = '') {
  const number = value.toLocaleString('en-US', { maximumSignificantDigits: 14 });
  if (/^[€$£¥]$/.test(unit)) return unit + (number.includes('.') ? number.padEnd(number.indexOf('.') + 3, '0') : number + '.00');
  return number + (unit === '%' ? unit : unit && ' ' + unit);
}

export function chartRows({ items, kind, unit = '' }) {
  const total = items.reduce((n, item) => n + item.value, 0);
  const max = kind === 'breakdown' ? total : Math.max(...items.map(item => item.value));
  if (!max) throw new Error('Give at least one chart item a positive value.');
  return items.map(({ label, value }) => {
    const part = value / max;
    return { label, part, amount: amount(value, unit), share: kind === 'breakdown' ? Math.round(part * 100) + '%' : '' };
  });
}

// Compile absolute offsets once. Nothing relies on timers firing at an act boundary.
export function timeline(input) {
  check(input, schema, 'presentation');
  let duration = 0;
  const acts = input.acts.map((act, index) => {
    if (act.figure && act.chart) throw new Error('Choose either a figure or a chart for each act.');
    const start = duration;
    duration += act.seconds;
    const rows = act.chart && chartRows(act.chart);
    return { ...act, index, start, end: duration, rows };
  });
  if (duration > 180) throw new Error('Keep the presentation within 180 seconds.');
  return { title: input.title, duration, acts, at: seconds => acts.find(act => seconds < act.end) ?? acts.at(-1) };
}

export function describeAct(act, notes) {
  return [
    stamp(act.start) + ' – ' + stamp(act.end) + '   ' + act.title,
    act.figure, act.chart && (act.chart.kind === 'bars' ? 'Bar chart' : 'Breakdown'),
    ...(act.rows ?? []).map(r => [r.label, r.amount, r.share].filter(Boolean).join(' · ')),
    act.narration, ...notes,
  ].filter(Boolean).join('\n');
}
