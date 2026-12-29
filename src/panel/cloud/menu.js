import { $, h, icon } from '../dom.js';
import { inView, onView, showView } from '../views.js';
import { preview } from './preview.js';
import { accountUrl, openAccount } from './account-tab.js';

export const manage = () => h('a', {
  class: 'link', href: accountUrl, target: '_blank', rel: 'noreferrer noopener', text: 'Manage account',
});

const button = (text, onclick, cls = 'ghost') => h('button', { type: 'button', class: cls, text, onclick });
const synced = 'New chats with their tables and sources, documents, notes, skills and routines you share go to staging.harness203.dev. Harness203 Cloud can read them.';
const chosen = 'Model keys, including one made by signing in to OpenRouter, and tool server tokens sync only if you turn that on in your Cloud account. Harness203 Cloud can then read them too. Pictures harness203 takes of pages, and files it saves, stay here unless you turn that on.';
const kept = 'Earlier chats and notes, local history, diagnostics, your ChatGPT subscription sign-in, and tool servers you signed in to stay on this device. To sync an earlier chat, save it yourself. Your model provider still bills you.';

function choices(login) {
  const google = button('Continue with Google', login, 'account-primary');
  const status = h('p', { role: 'status' });
  const title = h('h2', { text: 'Your browser\u00a0work, in one place.' });
  const benefit = (name, text, about) => h('div', { class: 'account-benefit' }, icon(name),
    h('div', {}, h('strong', { text }), h('p', { text: about })));
  const why = h('div', { class: 'account-benefits' },
    h('p', { text: 'Keep your research, conversations and automations organized across browsers.' }),
    benefit('table', 'Save your work', 'Keep chats, tables, screenshots and files in your personal cloud workspace.'),
    benefit('search', 'Find anything you’ve saved', 'Search conversations, research and the original sources.'),
    benefit('skill', 'Take your setup with you', 'Sync your models, skills and routines across browsers.'));
  const more = h('details', {}, h('summary', {}, icon('shield'), 'Control what you share'),
    h('p', { text: synced }), h('p', { text: chosen }), h('p', { text: kept }));
  const offer = h('div', { class: 'account-offer' },
    h('button', { id: 'cloud-preview', type: 'button', class: 'link', onclick: preview }, 'Preview your workspace', icon('out', 'small')),
    h('strong', { text: 'Start your 14-day free trial' }),
    h('p', { text: 'No credit card required. Model usage is billed separately.' }));
  const content = h('div', { class: 'account-options' }, title, why, more, offer, status, google,
    h('p', { class: 'account-return', text: 'Already have an account? Use the same Google address.' }));
  return { content, google, status, title, why, more, offer };
}

export function accountMenu({ signOut, devices, retry, pause, files, showWaiting }) {
  const label = h('span', { text: 'Account' });
  const account = h('button', { id: 'nav-account', type: 'button', class: 'nav cloud-account', 'aria-label': 'Account' }, label);
  const menu = h('div', { id: 'account-menu' });
  const view = h('section', { id: 'account-view', hidden: true, 'aria-label': 'Harness203 Cloud account' }, menu);
  document.querySelector('.nav-util').prepend(account);
  $('doc-skip-setup').hidden = true;
  document.body.append(view);
  const open = () => showView('account');
  const close = () => { if (inView('account')) showView('chat'); };
  onView('account', showWaiting);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
  });
  const action = (text, run) => button(text, () => { close(); run(); });
  // One thing to do, with a line saying what it leads to. The name read out is the title alone.
  let rows = 0;
  function actionRow(name, title, about, run) {
    const id = 'account-row-' + ++rows;
    return h('button', { type: 'button', class: 'account-row', 'aria-label': title, 'aria-describedby': id, onclick: () => { close(); run(); } },
      icon(name), h('span', {}, h('strong', { text: title }), h('small', { id, text: about })), icon('out', 'small'));
  }
  const dismiss = h('button', { type: 'button', class: 'ghost', 'aria-label': 'Close account', onclick: close }, icon('x'));
  const heading = h('div', { class: 'account-heading' }, h('strong', {}, icon('logo'), 'Harness203 Cloud'), dismiss);
  const status = h('p', { role: 'status' });
  const retryButton = button('Retry sync', retry, 'link');
  let form;
  // Settings says keys are saved in Chrome. For an account that syncs keys that is half of it: they are in the
  // account as well.
  const also = [$('router-info'), document.querySelector('#settings-view .fineprint'), document.querySelector('.doc-safety span')].filter(Boolean).map(place => {
    const note = h('span', { hidden: true, text: ' Your Harness203 Cloud account syncs keys: model keys (an OpenRouter sign-in included) and tool server tokens are also saved to your account, which can read them, and sent to your other signed-in browsers.' });
    place.append(note);
    return note;
  });
  const keysOff = h('p', { class: 'account-keys', hidden: true }, 'Model keys and tool servers are not synced. ',
    button('Change this in your account', () => { close(); openAccount(false, 'sync'); }, 'link'));
  // true or false as the last round found it. Nothing is claimed either way until one has.
  function showKeys(on) {
    for (const note of also) note.hidden = on !== true;
    keysOff.hidden = on !== false;
  }
  const pauseBox = h('input', { type: 'checkbox', onchange: () => pause(pauseBox.checked) });
  const pauseRow = h('label', { class: 'switch account-pause' }, pauseBox, h('span', {}, h('b', { text: 'Pause sync on this browser' }),
    h('small', { text: 'Nothing is sent or fetched until you turn this off. New work waits here.' })));
  const filesBox = h('input', { type: 'checkbox', 'aria-describedby': 'account-files-about', onchange: () => {
    filesBox.disabled = true;
    files(filesBox.checked);
  } });
  const filesWaiting = h('p', { class: 'account-keys', role: 'status', hidden: true });
  const filesNote = h('p', { class: 'account-keys', role: 'status' });
  const filesRow = h('div', { class: 'account-files', hidden: true }, h('label', { class: 'switch' }, filesBox, h('span', {},
    h('b', { text: 'Also save snaps and files harness203 saves' }),
    h('small', { id: 'account-files-about', text: 'A snap is a picture harness203 takes of the page. It can show anything on the screen, such as names, messages or balances, and nothing is blotted out. ' +
      'Harness203 Cloud can read what is saved. This is for every browser signed in to this account, from now on. Turning it off discards waiting uploads. Files already in your account stay there.' }))),
    filesNote, button('See saved files', () => { close(); openAccount(false, 'storage'); }, 'link'));
  // The account's choice as the service last gave it. Not offered where the service does not have it.
  function showFiles(answer) {
    filesRow.hidden = !answer?.available;
    filesBox.checked = answer?.files === true;
    filesBox.disabled = pauseBox.checked;
  }
  function showFilesWaiting(count) {
    filesWaiting.hidden = !count;
    filesWaiting.textContent = count ? count + (count === 1 ? ' file waiting to upload.' : ' files waiting to upload.') : '';
  }
  const showFilesNote = text => { filesNote.textContent = text; };
  function showPaused(on) {
    pauseBox.checked = filesBox.disabled = on;
    if (!on) return;
    showKeys();
    showStatus('Sync is paused on this browser.');
  }
  function showStatus(text, problem = false) {
    status.textContent = text;
    retryButton.hidden = !problem;
    account.classList.toggle('attention', problem);
  }
  function initial(email, title) {
    label.textContent = 'Account';
    account.classList.add('signed-in');
    account.title = title + (email ? ' · ' + email : '');
    account.setAttribute('aria-label', account.title);
  }
  function signedOut(login) {
    showKeys();
    account.classList.remove('signed-in');
    account.setAttribute('aria-label', 'Account');
    label.textContent = 'Account';
    account.title = 'Sign in to sync saved work';
    showStatus('');
    form = choices(login);
    menu.replaceChildren(heading, form.content);
  }
  function progress(busy, text = '', code) {
    const cancelled = code === 'access_denied', ended = code === 'ended';
    if (cancelled) close();
    if (!form) return;
    account.classList.toggle('attention', ended);
    const { google, status, title, why, offer } = form;
    if (ended) { title.textContent = 'Sign in again'; why.hidden = offer.hidden = true; }
    google.disabled = busy;
    status.textContent = cancelled ? '' : text;
    google.textContent = code === 'not_invited' ? 'Use another account' : ended ? 'Sign in again' :
        !busy && text && !cancelled && code !== 'busy' ? 'Try again' : 'Continue with Google';
  }
  // Someone already signed in whose session this panel cannot reach right now. They are not asked for Google
  // again: the header keeps their initial and the menu says what is happening.
  function away(email, text, { retry: again, leave } = {}) {
    form = null;
    initial(email, 'Account');
    status.textContent = text;
    retryButton.hidden = true;
    account.classList.toggle('attention', !!again);
    menu.replaceChildren(heading, h('h2', { text: email || 'Signed in with Google' }), status,
      ...(again ? [action('Retry', again)] : []), ...(leave ? [action('Sign out', leave)] : []));
  }
  const deadline = h('p', { class: 'hint' });
  function endTrial(text, trial) {
    pauseRow.hidden = filesRow.hidden = keysOff.hidden = true;
    deadline.textContent = (trial ? 'Trial ended.' : 'Subscription ended.') + ' You can export saved work in your Cloud account.';
    showStatus(text);
  }
  function signedIn(email, trial) {
    pauseRow.hidden = false;
    close();
    showKeys();
    showFiles(null);
    showFilesNote('');
    showFilesWaiting(0);
    showPaused(false);
    form = null;
    initial(email, 'Account');
    showStatus('Syncing…');
    const who = h('div', { class: 'account-identity' }, h('span', { class: 'account-avatar', 'aria-hidden': 'true', text: (email || 'G').slice(0, 1).toUpperCase() }),
      h('div', {}, h('h2', { text: email || 'Signed in with Google' }), h('div', { class: 'account-sync' }, status, retryButton)));
    const date = trial && new Date(trial.endsAt).toLocaleDateString(undefined, { dateStyle: 'medium' });
    deadline.textContent = date ? 'Free trial ends ' + date + '.' : '';
    menu.replaceChildren(heading, who, deadline,
      h('div', { class: 'account-rows' },
        actionRow('tab', 'Cloud account', 'Set up models and tools, and see everything saved. Opens a tab.', () => openAccount()),
        actionRow('clock', 'Saved work', 'Chats, tables and notes this browser has synced.', () => showView('history')),
        actionRow('shield', 'Devices', 'The browsers signed in to your account.', devices)),
      filesWaiting, keysOff, filesRow, pauseRow,
      h('div', { class: 'account-leave' }, action('Sign out', signOut),
        h('p', { text: 'Signs out this browser only. Synced chats stay in your account and leave this browser. Model keys and tool connections on this browser stay here and keep working.' })));
  }
  return { signedIn, signedOut, showStatus, endTrial, showKeys, showFiles, showFilesNote, showFilesWaiting, showPaused, open, progress, away };
}
