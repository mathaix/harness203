import { $, h } from '../panel/dom.js';
import { stamp } from './plan.js';

const button = (id, text) => h('button', { id, type: 'button', text });
const file = (id, accept) => h('input', { id, type: 'file', accept, hidden: true });

export function playerView(story, notes) {
  const board = document.querySelector('main');
  document.body.classList.add('explainer');
  document.title = 'Visual Explainer · Harness203';
  document.querySelector('h1').textContent = 'Visual Explainer';
  $('status').textContent = '';
  const controls = $('controls');
  const voice = button('voice', 'Preview voice');
  voice.setAttribute('aria-pressed', 'false');
  voice.hidden = true;
  const track = button('track', 'Add narration');
  const record = button('record', 'Record');
  const save = h('a', { id: 'save', text: 'Save WebM', hidden: true, download: 'explainer.webm' });
  const play = button('play', 'Play');
  const audioFile = file('audio-file', 'audio/*');
  const visualFile = file('visual-file', 'video/mp4,video/webm,image/png,image/jpeg,image/webp');
  const scriptData = { acts: story.acts.map(({ narration, seconds }) => ({ narration, seconds })) };
  const download = h('a', { text: 'Save script', download: 'script.json',
    href: URL.createObjectURL(new Blob([JSON.stringify(scriptData, null, 2)], { type: 'application/json' })) });
  controls.replaceChildren(download, voice, track, audioFile, save, record);
  controls.hidden = false;

  const chapters = story.acts.map(act => h('button', { type: 'button' },
    h('time', { text: stamp(act.start) }), h('span', { text: act.title, dir: 'auto' })));
  const canvas = h('canvas', { width: 1600, height: 900, role: 'img' });
  const seek = h('input', { type: 'range', min: 0, max: story.duration, step: .1, value: 0, 'aria-label': 'Presentation time' });
  const time = h('output');
  const script = h('section', { id: 'transcript' });
  const visual = button('visual', 'Add visual');
  const info = h('p', { id: 'audio-note' });
  const stage = h('section', { class: 'stage' },
    h('div', { class: 'screen' }, canvas),
    h('div', { class: 'transport' }, play, seek, time, button('full', 'Full screen')),
    info);
  board.setAttribute('aria-label', 'Visual explainer');
  board.replaceChildren(stage, h('aside', {},
    h('h2', { text: story.title, dir: 'auto' }),
    h('nav', { 'aria-label': 'Chapters' }, chapters), script, visual, visualFile));

  function chapter(act, hasVisual) {
    chapters.forEach((b, i) => b.setAttribute('aria-current', String(i === act.index)));
    canvas.setAttribute('aria-label', act.title);
    script.replaceChildren(h('div', {},
      h('h3', { text: 'Narration' }), h('p', { text: act.narration, dir: 'auto' }),
      act.figure && h('p', { text: act.figure }),
      act.rows && h('dl', {}, act.rows.map(row => h('div', {},
        h('dt', { text: row.label }), h('dd', { text: [row.amount, row.share].filter(Boolean).join(' · ') })))),
      h('h3', { text: 'Sources' }),
      ...notes[act.index].map(text => h('p', { class: 'source', dir: 'auto', text }))));
    visual.hidden = !!act.chart;
    visual.textContent = hasVisual ? 'Remove visual' : 'Add image or video';
  }

  function position(seconds) {
    seek.value = seconds;
    time.textContent = stamp(seconds) + ' / ' + stamp(story.duration);
    seek.setAttribute('aria-valuetext', time.textContent);
  }

  function mode(playing, recording, busy, ended) {
    play.disabled = recording || busy;
    play.textContent = playing && !recording ? 'Pause' : ended ? 'Replay' : 'Play';
    for (const el of [seek, ...chapters, track, visual, voice]) el.disabled = recording || busy;
    $('full').disabled = recording || busy;
    record.disabled = busy;
    record.textContent = recording ? 'Stop recording' : 'Record';
    record.classList.toggle('live', recording);
  }
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen();
  document.onfullscreenchange = () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; };
  return { chapters, canvas, play, seek, track, audioFile, visual, visualFile, record, save, voice, info,
    chapter, position, mode, status: message => { $('status').textContent = message; } };
}
