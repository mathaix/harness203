// Only tabs this panel just opened belong to a layout. A moved tab leaves it.
// Keep controls beside the composer so they survive scrolling and New chat.
import { controlStrip } from './control-strip.js';
import { activeViewControls } from './grants.js';
import { playView } from './tab.js';
import { h, plural } from './dom.js';

export async function manageViews(views, audio, addresses, destination) {
  const spec = await activeViewControls();
  const origins = new Map([...views.keys()].map((id, i) => [id, new URL(addresses[i]).origin]));
  let selected = views.keys().next().value;
  let pending = Promise.resolve();
  const show = h('button', { type: 'button', title: 'Bring the views to the front' });
  const message = h('span', { role: 'status' });
  const mode = h('select', { 'aria-label': 'View audio' },
    h('option', { value: 'focus', text: 'Focus audio' }),
    h('option', { value: 'mute', text: 'Mute all' }),
    h('option', { value: 'mix', text: 'Mix audio' }));
  mode.value = audio;
  const gather = h('button', { type: 'button', text: 'Gather tabs', title: 'Bring these pages back as tabs in this window' });
  const play = h('button', { type: 'button', onclick: () => playback(true) });
  const pause = h('button', { type: 'button', onclick: () => playback(false) });
  let previousAudio = audio === 'mute' ? 'focus' : audio;
  const mute = h('button', { type: 'button', onclick: () => {
    mode.value = mode.value === 'mute' ? previousAudio : 'mute';
    syncAudio();
  } });
  const bar = controlStrip(spec, {
    'workspace.show': show, 'workspace.setAudio': mode, 'workspace.gather': gather,
    'workspace.mute': mute, 'video.play': play, 'video.pause': pause,
  }, message);
  const muteLabel = mute.textContent;
  let moving = false;
  function busy(value, movingWindows = value) {
    moving = movingWindows;
    for (const el of [play, pause, mute, show, mode, gather]) el.disabled = value;
  }
  async function playback(start) {
    busy(true, false);
    message.textContent = start ? 'Starting videos…' : 'Pausing videos…';
    try {
      const outcomes = await Promise.allSettled([...views.keys()].map(async id => {
        const tab = await owned(id);
        if (!tab || !tab.url || new URL(tab.url).origin !== origins.get(id)) return false;
        return playView(id, tab.windowId, origins.get(id), start);
      }));
      const count = outcomes.filter(item => item.value === true).length;
      const result = (start ? 'Playing ' : 'Paused ') + count + ' of ' + outcomes.length + '.';
      if (!count) message.textContent = start ? 'Playback unconfirmed. Try Play in each view.' : 'Could not pause. Check each player.';
      else message.textContent = result + (count < outcomes.length ? ' Check the other players.' : '');
    } finally {
      busy(false);
    }
  }

  function refresh() {
    show.textContent = 'Show ' + plural(views.size, 'view');
    if (views.size) return;
    chrome.tabs.onRemoved.removeListener(forget);
    chrome.tabs.onDetached.removeListener(forget);
    chrome.windows.onFocusChanged.removeListener(focus);
    bar.dispatchEvent(new Event('dispose'));
    // The tabs are already gone. Only the inactive strip waits for its exit.
    bar.inert = true;
    Promise.allSettled(bar.getAnimations().map(a => a.finished)).then(() => bar.remove());
  }
  function forget(id) {
    if (!views.delete(id)) return;
    if (selected === id) selected = views.keys().next().value;
    message.textContent = '';
    refresh();
    if (views.size && mode.value === 'focus' && !moving) syncAudio();
  }
  async function owned(id) {
    const tab = await chrome.tabs.get(id).catch(() => null);
    if (tab && views.get(id) === tab.windowId) return tab;
    forget(id);
  }

  // Mute the old source before unmuting the new one, including on fast switches.
  function syncAudio() {
    if (mode.value !== 'mute') previousAudio = mode.value;
    mute.textContent = mode.value === 'mute' ? 'Unmute' : muteLabel;
    mute.title = mode.value === 'mute' ? (previousAudio === 'mix' ? 'Restore mixed audio' : 'Restore audio in the selected view') : 'Silence every view';
    pending = pending.then(async () => {
      const target = selected;
      const current = mode.value;
      const muted = id => current === 'mute' || (current === 'focus' && id !== target);
      const ids = [...views.keys()].sort((a, b) => Number(muted(b)) - Number(muted(a)));
      for (const id of ids) {
        const tab = await owned(id);
        if (current !== mode.value || target !== selected) return;
        if (tab && tab.mutedInfo.muted !== muted(id)) await chrome.tabs.update(id, { muted: muted(id) });
      }
    }).catch(() => { message.textContent = 'Could not switch audio. Try again.'; });
  }
  function focus(windowId) {
    for (const [id, owner] of views) {
      if (owner !== windowId || moving) continue;
      selected = id;
      if (mode.value === 'focus') syncAudio();
    }
  }
  // Returning to Chat can hide every tile behind the original browser.
  // Raise the selected one last so showing the layout keeps the same sound.
  show.onclick = async () => {
    busy(true);
    try {
      for (const id of [...views.keys()].sort((a, b) => Number(a === selected) - Number(b === selected))) {
        const tab = await owned(id);
        if (tab) await chrome.windows.update(tab.windowId, { focused: true });
      }
      syncAudio();
    } catch {
      message.textContent = 'Could not show all views. Try again.';
    } finally {
      busy(false);
    }
  };
  // Keep the live pages, including playback and unsaved work. Never close a
  // window or move any other tabs the user may have added to it.
  gather.onclick = async () => {
    busy(true);
    try {
      await pending;
      for (const id of [...views.keys()]) {
        if (!await owned(id)) continue;
        await chrome.tabs.move(id, { windowId: destination, index: -1 });
        forget(id);
      }
      await chrome.windows.update(destination, { focused: true });
    } catch {
      message.textContent = 'Could not gather all tabs. Try again.';
    } finally {
      busy(false);
    }
  };
  mode.onchange = syncAudio;
  chrome.windows.onFocusChanged.addListener(focus);
  chrome.tabs.onRemoved.addListener(forget);
  chrome.tabs.onDetached.addListener(forget);
  refresh();
  syncAudio();
}
