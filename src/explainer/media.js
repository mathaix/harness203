// Only user-selected files reach this module. Native video audio is muted.
// A separate narration buffer follows the presentation clock at every seek.
export function localMedia() {
  const files = new Map();
  let active, context, track, sound, voice;
  function release(el) {
    if (!el) return;
    el.pause?.();
    URL.revokeObjectURL(el.src);
  }
  async function attach(index, file, onFrame) {
    if (!file) {
      release(files.get(index));
      files.delete(index);
      return;
    }
    const el = file.type.startsWith('video/') ? document.createElement('video') : new Image();
    el.muted = el.loop = true;
    el.src = URL.createObjectURL(file);
    try {
      if (el.decode) await el.decode();
      else {
        await new Promise((resolve, reject) => { el.onloadeddata = resolve; el.onerror = reject; });
        // An audio-only WebM can fire loadeddata without a drawable frame.
        if (!el.videoWidth || !el.videoHeight) throw new Error();
        // Chrome may present the first frame after loadeddata. A paused
        // chapter has no animation loop to repaint it when that happens.
        el.requestVideoFrameCallback(() => {
          if (files.get(index) === el) onFrame();
        });
      }
    } catch {
      release(el);
      throw new Error('Choose a PNG, JPEG or WebP image, or an MP4 or WebM with video.');
    }
    release(files.get(index));
    files.set(index, el);
  }

  function visual(act, offset, play) {
    const next = files.get(act.index);
    if (next !== active) active?.pause?.();
    active = next;
    if (next?.duration) {
      const time = offset % next.duration;
      if (Math.abs(next.currentTime - time) > (play ? .2 : .02)) next.currentTime = time;
      if (play && next.paused) next.play().catch(() => {});
      if (!play) next.pause();
    }
    return next;
  }

  async function loadAudio(file) {
    if (!file) { track = null; return; }
    context ??= new AudioContext();
    try {
      track = await context.decodeAudioData(await file.arrayBuffer());
      return track.duration;
    } catch {
      throw new Error('Unable to decode that audio. Choose a WAV or MP3 file.');
    }
  }
  async function startAudio(offset, record) {
    if (!track || offset >= track.duration) return;
    await context.resume();
    sound = context.createBufferSource();
    sound.buffer = track;
    sound.connect(context.destination);
    const output = record ? context.createMediaStreamDestination() : null;
    if (output) sound.connect(output);
    sound.start(0, offset);
    return output?.stream;
  }
  function speak(act, offset, localVoice, failed) {
    if (voice) { voice = null; speechSynthesis.cancel(); }
    const script = act.narration;
    const start = Math.floor(script.length * offset / act.seconds);
    voice = new SpeechSynthesisUtterance(script.slice(script.lastIndexOf(' ', start) + 1));
    voice.voice = localVoice;
    const current = voice;
    voice.onerror = () => { if (current === voice) failed(); };
    speechSynthesis.speak(voice);
  }
  function pause() {
    if (voice) { voice = null; speechSynthesis.cancel(); }
    if (sound) { sound.stop(); sound.disconnect(); sound = null; }
    active?.pause?.();
  }
  window.addEventListener('pagehide', () => {
    pause();
    for (const el of files.values()) release(el);
    context?.close();
  }, { once: true });
  return { attach, visual, loadAudio, startAudio, speak, pause, hasTrack: () => !!track, hasVisual: i => files.has(i) };
}
