import { h } from './dom.js';
import { SignInError } from './chatgpt-callback.js';
import { signIn } from './chatgpt-auth.js';
import { requestCompanionAccess } from './grants.js';

export const usageLink = () => h('a', { href: 'https://chatgpt.com/settings/usage', target: '_blank', rel: 'noopener noreferrer', text: 'Manage usage' });

export function planForm(previous, start, save) {
  const status = h('div', { role: 'status' });
  // The provider list can leave the button at the very bottom of the panel.
  function showStatus(text) {
    status.textContent = text;
    status.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  const login = h('button', { type: 'button', class: 'primary', text: previous ? 'Reconnect with ChatGPT' : 'Continue with ChatGPT' });
  login.addEventListener('click', async () => {
    const controller = start();
    if (!controller) return;
    login.disabled = true;
    try {
      if (import.meta.storeBuild) {
        const permission = requestCompanionAccess();
        showStatus('Waiting for Chrome. Choose Allow to connect to the Mac companion.');
        if (!(await permission)) {
          showStatus('Chrome needs permission to connect to the Mac companion. Try again or choose another provider.');
          return;
        }
      }
      controller.signal.throwIfAborted();
      showStatus('Finish signing in with OpenAI. If the passkey prompt doesn’t work, cancel it and look for another sign-in method.');
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60_000)]);
      await signIn(previous, signal, save);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.name === 'TimeoutError') {
        showStatus('Sign-in timed out. Close the old sign-in window and try again.');
      } else if (error instanceof SignInError) {
        showStatus(error.message);
      } else showStatus('Could not finish ChatGPT sign-in. Check your connection and try again.');
    } finally {
      login.disabled = false;
      controller.abort();
    }
  });
  const setup = import.meta.storeBuild && h('div', {},
    h('a', { class: 'link', href: 'https://github.com/mathaix/harness203/blob/main/docs/local-model-bridge.md#install-for-the-chrome-web-store',
      target: '_blank', rel: 'noopener noreferrer', text: 'Install the Mac companion' }),
    ' once. Allow Chrome to connect so it can finish sign-in and save tokens in Keychain.');
  return h('div', { class: 'chatgpt-connect' },
    previous && usageLink(), setup || (!previous && h('div', { text: 'Use your existing ChatGPT subscription.' })), login, status);
}
