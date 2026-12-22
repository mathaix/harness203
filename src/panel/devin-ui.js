import { h } from './dom.js';
import { DevinError, reconnectDevin, signInDevin } from './devin.js';

export const devinLink = () => h('a', { href: 'https://app.devin.ai', target: '_blank', rel: 'noopener noreferrer', text: 'Manage in Devin' });

export function devinForm(previous, start, save) {
  const status = h('div', { role: 'status' });
  const login = h('button', { type: 'button', class: 'primary', text: previous ? 'Reconnect Devin' : 'Connect Devin' });
  login.addEventListener('click', async () => {
    const controller = start();
    if (!controller) return;
    login.disabled = true;
    status.textContent = 'Checking Devin on this Mac. If a sign-in page opens in your browser, finish there and come back.';
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60_000)]);
      const account = await (previous?.slot ? reconnectDevin : signInDevin)(signal);
      const models = account.models.map(m => m.id);
      if (account.current && models.includes(account.current)) models.unshift(...models.splice(models.indexOf(account.current), 1));
      await save({ models, labels: Object.fromEntries(account.models.map(m => [m.id, m.name])), slot: crypto.randomUUID() });
    } catch (error) {
      if (controller.signal.aborted) return;
      status.textContent = error.name === 'TimeoutError' ? 'Sign-in timed out. Try again.'
        : error instanceof DevinError ? error.message : 'Could not connect Devin. Try again.';
    } finally {
      login.disabled = false;
      controller.abort();
    }
  });
  return h('div', { class: 'chatgpt-connect' },
    previous ? devinLink() : h('div', { text: 'Use your existing Devin plan.' }),
    h('div', { text: 'A helper on this Mac passes your messages, and the page content Devin reads, to Devin. Usage counts toward your Devin plan. Harness203 still asks before it acts.' }),
    login, status);
}
