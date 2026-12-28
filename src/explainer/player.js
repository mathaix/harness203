import { timeline, stamp } from './plan.js';
import { picture } from './picture.js';
import { localMedia } from './media.js';
import { record } from './record.js';
import { playerView } from './view.js';

export async function present({ input, notes }) {
  const story = timeline(input);
  if (!Array.isArray(notes) || notes.length !== story.acts.length || notes.some((rows, i) =>
    !Array.isArray(rows) || rows.length !== story.acts[i].sources.length ||
    rows.some(note => typeof note !== 'string' || note.length > 1000))) throw new Error('Invalid source notes');
  await document.fonts.load('700 40px "Chakra Petch"');
  const ui = playerView(story, notes);
  const media = localMedia();
  const draw = picture(ui.canvas, story);
  let act, seconds = 0, playing = false, busy = false, started, frame, stopRecorder, localVoice;
  const update = () => ui.mode(playing, !!stopRecorder, busy, seconds === story.duration);
  const previewing = () => ui.voice.getAttribute('aria-pressed') === 'true';

  function render(restart = false) {
    const next = story.at(seconds);
    const changed = act !== next;
    act = next;
    if (changed || restart) {
      ui.chapter(act, media.hasVisual(act.index));
      if (playing && !stopRecorder && localVoice && previewing() && !media.hasTrack()) {
        media.speak(act, seconds - act.start, localVoice, () => ui.status('Voice unavailable. Follow the captions.'));
      }
    }
    const visual = media.visual(act, seconds - act.start, playing);
    if (visual && !playing) visual.onseeked = () => {
      if (!playing && act === next && media.hasVisual(act.index)) draw(act, seconds, false, visual);
    };
    draw(act, seconds, playing, visual);
    ui.position(seconds);
  }

  function pause() {
    cancelAnimationFrame(frame);
    playing = false;
    media.pause();
    if (stopRecorder) {
      busy = true;
      stopRecorder();
      stopRecorder = null;
      ui.status('Finishing recording…');
    }
    update();
  }
  function tick() {
    seconds = Math.min(story.duration, (performance.now() - started) / 1000);
    render();
    if (seconds >= story.duration) pause();
    else frame = requestAnimationFrame(tick);
  }
  function finished(blob) {
    stopRecorder = null;
    if (!blob) pause();
    busy = false;
    if (blob) {
      if (!ui.save.hidden) URL.revokeObjectURL(ui.save.href);
      ui.save.href = URL.createObjectURL(blob);
      ui.save.hidden = false;
    }
    ui.status(blob ? 'Recording ready' : 'Recording failed. Try again.');
    update();
  }
  async function start(recording) {
    if (busy) return;
    pause();
    busy = true;
    update();
    if (seconds === story.duration || recording) seconds = 0;
    let audio;
    try {
      audio = await media.startAudio(seconds, recording);
      if (document.hidden) throw new Error();
      if (recording) stopRecorder = record(ui.canvas, audio, finished, () => finished(null));
      playing = true;
      started = performance.now() - seconds * 1000;
      ui.status(recording ? 'Recording' : '');
      render(true);
      frame = requestAnimationFrame(tick);
    } catch {
      audio?.getTracks().forEach(track => track.stop());
      pause();
      ui.status('Could not start. Keep this tab visible and try again.');
    } finally {
      busy = false;
      update();
    }
  }
  function seek(value) {
    if (busy || stopRecorder) return;
    const resume = playing;
    pause();
    seconds = value;
    render();
    update();
    if (resume) start(false);
  }
  ui.play.onclick = () => playing ? pause() : start(false);
  ui.record.onclick = () => stopRecorder ? pause() : start(true);
  ui.seek.oninput = () => seek(ui.seek.valueAsNumber);
  ui.chapters.forEach((button, index) => { button.onclick = () => seek(story.acts[index].start); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
  window.addEventListener('pagehide', pause, { once: true });

  function voiceOptions() {
    const voices = window.speechSynthesis?.getVoices().filter(v => v.localService) ?? [];
    localVoice = voices.find(v => v.default) ?? voices[0];
    ui.voice.hidden = !localVoice || media.hasTrack();
    if (!media.hasTrack()) ui.info.textContent = 'Record starts at 0:00 with captions. Add a narration file for sound.' +
      (localVoice ? ' Device voice is for preview only.' : '');
  }
  ui.voice.onclick = () => {
    pause();
    ui.voice.setAttribute('aria-pressed', String(!previewing()));
    if (previewing()) start(false);
  };
  window.speechSynthesis?.addEventListener('voiceschanged', voiceOptions);
  voiceOptions();
  async function change(kind, file) {
    busy = true;
    update();
    ui.status('');
    try {
      if (kind === 'audio') {
        const length = await media.loadAudio(file);
        ui.track.textContent = file ? 'Remove narration' : 'Add narration';
        if (file) ui.info.textContent = 'Recording includes ' + file.name + ' (' + stamp(length) + '). ' +
          (length < story.duration - .1 ? 'The remaining time will be silent.' : 'Audio ends with the presentation.');
        ui.voice.setAttribute('aria-pressed', 'false');
        voiceOptions();
      } else {
        const chapter = act;
        await media.attach(chapter.index, file, () => {
          if (!playing && act === chapter) render();
        });
        render(true);
      }
    } catch (error) {
      ui.status(error.message);
    } finally {
      busy = false;
      update();
    }
  }
  for (const [kind, button, input] of [['audio', ui.track, ui.audioFile], ['visual', ui.visual, ui.visualFile]]) {
    button.onclick = () => {
      pause();
      if (kind === 'audio' ? media.hasTrack() : media.hasVisual(act.index)) change(kind, null);
      else input.click();
    };
    input.onchange = () => {
      if (input.files[0]) change(kind, input.files[0]);
      input.value = '';
    };
  }
  render();
  update();
}
