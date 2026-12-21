// Chrome connects only to the registered companion for this extension ID.
const host = import.meta.storeBuild ? 'com.claramap.harness203.store' : 'com.claramap.harness203';
// Only locally written messages may be shown in the panel. Never display
// OAuth responses, callback URLs or native error strings.
export class SignInError extends Error {}
export class CompanionError extends SignInError {
  constructor() {
    super(import.meta.storeBuild
      ? 'Could not reach the Mac companion. Check the setup guide, Chrome permission and Keychain, then reconnect.'
      : 'On your Mac, open Install Harness203.command in the scripts/bridge folder once. If already installed, check that Keychain is unlocked.');
  }
}

export async function keychain(op, slot, session) {
  if (!chrome.runtime.sendNativeMessage) throw new CompanionError();
  const reply = await chrome.runtime.sendNativeMessage(host, { op, slot, session })
    .catch(() => { throw new CompanionError(); });
  if (!reply || reply.error || !('value' in reply)) throw new CompanionError();
  return reply.value;
}

// The companion starts listening before the login window opens. Closing the
// port cancels its listener, including when Chrome unloads the panel.
export function receiveCode({ state, clientId, signal }, open) {
  signal.throwIfAborted();
  if (!chrome.runtime.connectNative) throw new CompanionError();
  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connectNative(host);
    let redirect, popup, done = false;
    const finish = (error, result) => {
      if (done) return;
      done = true;
      chrome.windows.onRemoved.removeListener(closed);
      signal.removeEventListener('abort', cancel);
      port.disconnect();
      if (error) reject(error);
      else resolve(result);
    };
    const closed = id => {
      if (id === popup?.id) finish(new SignInError('Sign-in window closed. Choose Continue with ChatGPT to try again.'));
    };
    chrome.windows.onRemoved.addListener(closed);
    const cancel = () => finish(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      finish(new CompanionError());
    });
    port.onMessage.addListener(message => {
      if (message.error === 'timeout') return finish(new DOMException('Sign-in expired.', 'TimeoutError'));
      if (message.error) return finish(redirect
        ? new SignInError('OpenAI did not complete sign-in. Try again and approve access to your ChatGPT subscription.')
        : new CompanionError());
      if (!redirect && message.redirect) {
        redirect = message.redirect;
        open(redirect).then(win => { popup = win; }, error => finish(error));
      } else if (redirect && message.code) {
        finish(null, { redirect, code: message.code, clientId: message.clientId });
      } else finish(new CompanionError());
    });
    port.postMessage({ op: 'login', state, clientId });
  });
}
