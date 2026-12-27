import { $, h, icon } from '../dom.js';
import { showView } from '../views.js';
import { current } from '../state.js';
import { openSettings } from '../providers-ui.js';

export const manage = () => h('a', {
  class: 'link', href: 'https://staging.harness203.dev/account/', target: '_blank', rel: 'noreferrer noopener', text: 'Manage account',
});

const button = (text, onclick, cls = 'ghost') => h('button', { type: 'button', class: cls, text, onclick });
const benefit = 'Bring your chats and model connections to this browser.';
const disclosure = 'Signing in syncs new chats, tables, sources, saved documents and new notes with staging.harness203.dev. HarnessCloud can decrypt your existing and new API keys and tool server credentials to sync them.';

// The same disclosure and action are available from a blank profile and over an existing chat.
function choices(login, local, first) {
  const google = button('Continue with Google', login, 'account-primary');
  const status = h('p', { role: 'status' });
  const content = h('div', { class: 'account-options' },
    h('h2', { text: 'Pick up where you left off' }), h('p', { text: benefit }),
    h('p', { class: 'account-disclosure', text: disclosure }),
    h('details', {}, h('summary', { text: 'What stays on this device?' }),
      h('p', { text: 'Local history, diagnostics, older notes, ChatGPT sign-in and OAuth tool connections stay here. Save existing chats individually. Your model provider may charge for use.' })),
    status, google, button(first ? 'Connect a model without an account' : 'Keep working locally', local));
  return { content, google, status };
}

export function accountMenu({ signOut, devices, retry }) {
  const label = h('span');
  const account = h('button', { id: 'nav-account', type: 'button', class: 'nav cloud-account',
    popovertarget: 'account-menu', 'aria-haspopup': 'dialog' }, label);
  const menu = h('section', { id: 'account-menu', popover: 'auto', role: 'dialog', 'aria-label': 'HarnessCloud account' });
  document.querySelector('.nav-util').prepend(account);
  document.body.append(menu);
  const open = () => { if (!menu.matches(':popover-open')) menu.showPopover(); };
  const close = () => {
    if (!menu.matches(':popover-open')) return;
    menu.hidePopover();
    if (document.body.dataset.view === 'chat') $('input').focus({ preventScroll: true });
  };
  const action = (text, run) => button(text, () => { close(); run(); });
  const dismiss = h('button', { type: 'button', class: 'ghost', 'aria-label': 'Close account menu', onclick: close }, icon('x'));
  const heading = h('div', { class: 'account-heading' }, h('strong', {}, icon('logo'), 'HarnessCloud'), dismiss);
  const status = h('p', { role: 'status' });
  const retryButton = button('Retry sync', retry, 'link');
  const first = import.meta.cloudStaging && !current() ? h('div', { id: 'cloud-start' }) : null;
  if (first) $('chat-view').prepend(first);
  const brand = () => h('strong', { class: 'cloud-brand' }, icon('logo'), 'HarnessCloud');
  let forms = [];
  function connected() {
    if (!first?.isConnected) return;
    first.remove();
    if (document.body.dataset.view === 'chat') $('input').focus({ preventScroll: true });
  }
  function setup() {
    connected();
    openSettings(true);
  }
  function showStatus(text, problem = false) {
    status.textContent = text;
    retryButton.hidden = !problem;
    account.classList.toggle('attention', problem);
    if (first?.isConnected && account.classList.contains('signed-in')) {
      first.replaceChildren(brand(), h('p', { role: 'status', text }));
      if (problem) first.append(button('Retry sync', retry), button('Connect a model', setup));
    }
  }
  function signedOut(login) {
    account.classList.remove('signed-in');
    account.removeAttribute('aria-label');
    label.textContent = 'Sign in';
    account.title = 'Sign in to sync saved work';
    showStatus('');
    const compact = choices(login, close, false);
    forms = [compact];
    menu.replaceChildren(heading, compact.content);
    if (first?.isConnected) {
      const full = choices(login, setup, true);
      forms.push(full);
      first.replaceChildren(brand(), full.content);
    }
  }
  function progress(busy, text = '', code) {
    const cancelled = code === 'access_denied';
    if (cancelled) close();
    for (const { google, status } of forms) {
      google.disabled = busy;
      status.textContent = cancelled ? '' : text;
      google.textContent = code === 'not_invited' ? 'Choose another account' :
        !busy && text && !cancelled ? 'Try again' : 'Continue with Google';
    }
  }
  function signedIn(email) {
    close();
    forms = [];
    label.textContent = email ? email.slice(0, 1).toUpperCase() : 'Account';
    account.classList.add('signed-in');
    account.title = 'Account' + (email ? ' · ' + email : '');
    account.setAttribute('aria-label', account.title);
    showStatus('Syncing…');
    menu.replaceChildren(heading, h('h2', { text: email || 'Signed in with Google' }), status, retryButton,
      manage(), action('Saved work', () => showView('history')), action('Devices', devices), action('Sign out', signOut));
  }
  return { signedIn, signedOut, showStatus, open, progress, connected };
}
