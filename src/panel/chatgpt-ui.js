import { h } from './dom.js';
import { SignInError } from './chatgpt-callback.js';
import { signIn } from './chatgpt-auth.js';

export const usageLink = () => h('a', { href: 'https://chatgpt.com/settings/usage', target: '_blank', rel: 'noopener noreferrer', text: 'Manage usage' });

export function planForm(previous, start, save) {
  const status = h('div', { role: 'status' });
  const login = h('button', { type: 'button', class: 'primary', text: previous ? 'Reconnect with ChatGPT' : 'Continue with ChatGPT' });
  login.addEventListener('click', async () => {
    const controller = start();
    if (!controller) return;
    login.disabled = true;
    status.textContent = 'Finish signing in with OpenAI. If the passkey prompt doesn’t work, cancel it and look for another sign-in method.';
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60_000)]);
      await signIn(previous, signal, save);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.name === 'TimeoutError') {
        status.textContent = 'Sign-in timed out. Close the old sign-in window and try again.';
      } else if (error instanceof SignInError) {
        status.textContent = error.message;
      } else status.textContent = 'Could not finish ChatGPT sign-in. Check your connection and try again.';
    } finally {
      login.disabled = false;
      controller.abort();
    }
  });
  return h('div', { class: 'chatgpt-connect' },
    previous ? usageLink() : h('div', { text: 'Use your existing ChatGPT subscription.' }), login, status);
}
