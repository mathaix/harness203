// Keep provider protocols here. A frame can report only its own state.
// Never evaluate player scripts or accept navigation or HTML from messages.
const adapters = {
  YouTube: {
    origin: 'https://www.youtube.com',
    path: id => '/embed/' + id + '?enablejsapi=1&playsinline=1&origin=' + encodeURIComponent(location.origin),
    command(action, value) {
      const func = { play: 'playVideo', pause: 'pauseVideo', mute: 'mute', unmute: 'unMute', volume: 'setVolume', listen: 'addEventListener' }[action];
      const message = action === 'hello' ? { event: 'listening' } : { event: 'command', func, args: value === undefined ? [] : [value] };
      return JSON.stringify({ ...message, id: 1, channel: 'widget' });
    },
    event(message) {
      if (typeof message !== 'string') return;
      let data;
      try { data = JSON.parse(message); } catch { return; }
      if (data?.event === 'onReady') return 'ready';
      if (data?.event === 'onError') return 'error';
      if (data?.event === 'onAutoplayBlocked') return 'blocked';
      if (data?.event === 'onStateChange') return stateName(data.info);
    },
  },
  TikTok: {
    origin: 'https://www.tiktok.com',
    path: id => '/player/v1/' + id + '?autoplay=0',
    command(action) {
      const type = { play: 'play', pause: 'pause', mute: 'mute', unmute: 'unMute' }[action];
      if (type) return { 'x-tiktok-player': true, type };
    },
    event(data) {
      if (data?.['x-tiktok-player'] !== true) return;
      if (data.type === 'onPlayerReady') return 'ready';
      if (data.type === 'onPlayerError') return data.value?.errorCode === 3002 ? 'blocked' : 'error';
      if (data.type === 'onError') return 'error';
      if (data.type === 'onStateChange') return stateName(data.value);
    },
    errorLabel(data) {
      if (data.type !== 'onPlayerError') return;
      switch (data.value?.errorCode) {
        case 1001: return 'Video unavailable';
        case 2001: return 'Server error';
        case 3001: return 'Playback error';
      }
    },
  },
};

function stateName(value) {
  if (Number.isInteger(value)) return ['ended', 'playing', 'paused', 'buffering'][value];
}

export function player(frame, source, update) {
  // A frame load says nothing about playback for a provider-controlled post.
  if (source.provider === 'Instagram') {
    frame.src = source.url + 'embed/';
    return { dispose() {} };
  }
  if (source.provider === 'X') {
    frame.src = 'https://platform.twitter.com/embed/Tweet.html?dnt=true&hideThread=true&theme=dark&id=' + source.id;
    return { dispose() {} };
  }
  const adapter = adapters[source.provider];
  const send = (action, value) => {
    const message = adapter.command(action, value);
    if (message) frame.contentWindow?.postMessage(message, adapter.origin);
  };
  let ready = false, blocked = false;
  const hello = source.provider === 'YouTube' ? setInterval(() => send('hello'), 350) : null;
  const timeout = setTimeout(() => { clearInterval(hello); update('error'); }, 20000);
  function receive(event) {
    if (event.source !== frame.contentWindow || event.origin !== adapter.origin) return;
    const state = adapter.event(event.data);
    if (!state || (!ready && !['ready', 'error', 'blocked'].includes(state) && !(blocked && state === 'playing'))) return;
    if (state === 'ready' || state === 'error' || state === 'blocked') {
      clearInterval(hello);
      clearTimeout(timeout);
    }
    if (state === 'ready') {
      if (ready) return;
      ready = true;
      for (const name of ['onError', 'onStateChange', 'onAutoplayBlocked']) send('listen', name);
      if (blocked) return;
    }
    if (state === 'blocked') blocked = true;
    if (state === 'error') blocked = false;
    if (state === 'playing') { blocked = false; ready = true; }
    update(state, state === 'error' ? adapter.errorLabel?.(event.data) : undefined);
  }
  window.addEventListener('message', receive);
  frame.src = adapter.origin + adapter.path(source.id);
  return { send, dispose() {
    clearInterval(hello);
    clearTimeout(timeout);
    window.removeEventListener('message', receive);
  } };
}
