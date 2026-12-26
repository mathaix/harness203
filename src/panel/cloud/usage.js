import { h } from '../dom.js';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
const dollars = amount => usd.format(amount / 1_000_000);
const hint = text => h('p', { class: 'hint', text });

export function capAmount(value) {
  if (!/^(0|[1-9]\d{0,3})(\.\d{1,2})?$/.test(value)) throw new Error('Enter a dollar amount with up to two decimal places.');
  const [whole, cents = ''] = value.split('.');
  const amount = Number(whole) * 1_000_000 + Number(cents.padEnd(2, '0')) * 10_000;
  if (amount > 1_000_000_000) throw new Error('The test cap is at most $1,000.');
  return amount;
}

export async function usageDialog(current, { button, label, active, dialog, handleAccessError }) {
  const client = current.client;
  const initial = await client.usage();
  if (!active(current) || dialog.open) return;
  const root = h('div', { class: 'cloud-usage' });
  const visible = () => active(current) && dialog.open && dialog.contains(root);
  function show(data, message = '') {
    const { rate, bound, receipts, available, holds, remaining, active: subscribed, paused } = data;
    const input = h('input', { inputmode: 'decimal', value: (data.cap / 1_000_000).toFixed(2) });
    const status = h('p', { role: 'status', text: message });
    const action = (name, run) => button(name, async () => {
      const buttons = root.querySelectorAll('button');
      for (const item of buttons) item.disabled = true;
      try {
        const next = await run();
        if (visible()) show(...next);
      } catch (error) {
        if (handleAccessError(current, error) || !visible()) return;
        status.textContent = error.code === 'cap_changed' ? 'Another browser changed the cap. Refresh before editing.' :
          error.status || error instanceof TypeError ? 'Refresh to check usage before trying again.' : error.message;
      } finally { for (const item of buttons) item.disabled = false; }
    });
    const save = action('Save cap', async () => [await client.changeCap(capAmount(input.value), data.capVersion), 'Cap saved.']);
    const simulate = action('Simulate one call', async () => {
      const key = crypto.randomUUID();
      try { await client.simulate(key, { turnId: crypto.randomUUID(), model: rate.model }); }
      catch (error) {
        if (error.status && error.status !== 402) throw error;
      }
      const next = await client.usage();
      const receipt = next.receipts.find(r => r.requestId === key);
      return [next, receipt ? `Test call: ${receipt.outcome}.` : 'No receipt found. No automatic retry.'];
    });
    const reason = !subscribed ? 'Test subscription ended.' : paused ? 'Managed spending paused.' :
      available < bound ? 'Not enough test credit.' : remaining < bound ? 'Not enough left under the cap.' : '';
    root.replaceChildren(
      h('h3', { text: 'Test usage' }),
      hint('Simulation only. No real charges or model calls. Chat still uses your own provider and its rates.'),
      h('p', {}, h('strong', { text: `${dollars(available)} available` }), ` · ${dollars(holds)} on hold\n${dollars(remaining)} left this month (UTC)`),
      hint(`Test subscription through ${new Date(data.paidThrough).toLocaleDateString()}. Only managed usage counts toward the cap.`),
      h('div', { class: 'cloud-device' }, label('Monthly cap ($)', input), save),
      h('p', { text: `${rate.model} · ${dollars(rate.perUnit)} per unit\nReserves up to ${dollars(bound)} per call.` }),
      reason ? hint(reason) : simulate,
      status,
      h('div', { class: 'usage-receipts' }, h('strong', { text: 'Recent calls' }),
        receipts.length ? receipts.map(r => h('details', {},
        h('summary', { text: `${dollars(r.amount)} · ${r.outcome} · ${new Date(r.createdAt).toLocaleString()}` }),
        hint(`${r.model} · ${r.rateVersion} · ${r.units ?? 'unverified'} units\nCall: ${r.requestId}\nTurn: ${r.turnId}`))) :
        hint('No simulated calls yet.')),
      h('div', { class: 'historybar' }, action('Refresh usage', async () => [await client.usage()]), button('Close', () => dialog.close())));
  }
  dialog.setAttribute('aria-label', 'Test usage');
  dialog.replaceChildren(root);
  show(initial);
  dialog.showModal();
}
