import { h } from '../lib.js';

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

// Chrome can grant nativeMessaging without adding its methods to an already
// open panel. A fresh extension document sees the grant. Keep it inside the
// panel, with no scripts, page messages or access from websites.
export async function withRuntime(run) {
  const ready = runtime => runtime?.connectNative && runtime.sendNativeMessage;
  if (ready(chrome.runtime)) return run(chrome.runtime);
  if (!import.meta.storeBuild) throw new CompanionError();
  const frame = h('iframe', { hidden: true, src: chrome.runtime.getURL('companion.html') });
  try {
    await new Promise((resolve, reject) => {
      frame.onload = resolve;
      frame.onerror = () => reject(new CompanionError());
      document.body.append(frame);
    });
    const runtime = frame.contentWindow?.chrome?.runtime;
    if (runtime?.id !== chrome.runtime.id || !ready(runtime)) throw new CompanionError();
    return await run(runtime);
  } finally {
    frame.remove();
  }
}

export async function keychain(op, slot, session) {
  const reply = await withRuntime(runtime => runtime.sendNativeMessage(host, { op, slot, session }))
    .catch(() => { throw new CompanionError(); });
  if (!reply || reply.error || !('value' in reply)) throw new CompanionError();
  return reply.value;
}

// The companion starts listening before the login window opens. Closing the
// port cancels its listener, including when Chrome unloads the panel.
export function receiveCode({ state, clientId, signal }, open) {
  signal.throwIfAborted();
  return withRuntime(runtime => listen(runtime, state, clientId, signal, open));
}

function listen(runtime, state, clientId, signal, open) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const port = runtime.connectNative(host);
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
      const reason = runtime.lastError?.message;
      if (import.meta.storeBuild && reason === 'Access to the specified native messaging host is forbidden.' &&
          chrome.runtime.id !== 'hpheplhncejknajfdemooicnoafnligl') {
        return finish(new SignInError('The Mac companion blocked this extension ID. Open the Chrome Web Store version of Harness203 and try again.'));
      }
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
