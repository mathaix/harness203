import { manualPlayback } from './videos.js';

export function describeSignal({ when, seconds, actions, fade_seconds }) {
  const event = { playing: 'When a video starts or resumes', ended: 'When a video ends',
    select: 'When you select a title', interval: 'Every ' + seconds + ' s of playback' };
  const target = { ended: 'the next available video', interval: 'the next playing video' }[when] ?? 'that video';
  const effect = { center: 'center it', highlight: 'highlight it', connect: 'draw a line from the previous video',
    audio: fade_seconds ? 'fade its sound in over ' + fade_seconds + ' s' : 'switch sound to it' };
  return event[when] + ', target ' + target + ' and ' + actions.map(a => effect[a]).join(', ') + '.';
}

function describeScene({ tracks, draw, cards, spotlight, signals = [] }) {
  const lines = tracks.map(({ tiles, frames, repeat = 'once' }) => {
    const shapes = [], centers = [];
    let shape = 'grid', primary = tiles?.[0] ?? 1;
    for (const frame of frames) {
      shape = frame.shape ?? shape;
      primary = frame.primary ?? primary;
      if (shape !== shapes.at(-1)) shapes.push(shape);
      if (shape === 'ring' && primary !== centers.at(-1)) centers.push(primary);
    }
    const path = shapes.join(' → ');
    const time = frames.at(-1).at;
    const movement = repeat === 'alternate' ? 'each way' : repeat === 'loop' ? 'on a loop' : 'once';
    const effects = [
      frames.some(f => f.phase) && 'orbit',
      frames.some(f => f.rotate) && 'rotation',
      frames.some(f => f.opacity !== undefined) && 'opacity',
      frames.some(f => f.scale || f.radius !== undefined) && 'sizing',
      frames.some(f => f.x !== undefined || f.y !== undefined) && 'position',
    ].filter(Boolean);
    return (tiles ? 'Tiles ' + tiles.join(', ') : 'All tiles') + ' · ' + path +
      (centers.length ? ' with center ' + centers.join(' → ') : '') +
      (effects.length ? ' · ' + effects.join(', ') : '') +
      (time ? ' · ' + time + ' s ' + movement : '') + '.';
  });
  if (spotlight) lines.push(spotlight.when === 'playing'
    ? 'Center the latest video to start playing.'
    : `Cycle the center through playing videos every ${spotlight.seconds} s of playback.`);
  lines.push(...signals.map(describeSignal));
  if (draw) lines.push('Draw ' + draw.length + (draw.length === 1 ? ' annotation' : ' annotations') + ' behind the tiles.');
  if (cards) lines.push('Include ' + cards.length + (cards.length === 1 ? ' local card.' : ' local cards.'));
  return lines.join(' ');
}

// Keep model text separate from the extension's instructions. No truncation:
// the approval and the receiving tab use the exact same validated strings.
function previewFor(sources, { cards = [], draw = [] } = {}) {
  const preview = [];
  sources.forEach(({ label }, i) => {
    if (label) preview.push('Video ' + (i + 1) + ' · ' + label);
  });
  for (const { kind, from, to, label, x, y } of draw) {
    const where = kind === 'text' ? x + '%, ' + y + '%' : from + (to ? ' → ' + to : '');
    preview.push(kind + ' · ' + where + (label ? ' · ' + label : ''));
  }
  for (const { title, text, bars, table } of cards) {
    const body = text ?? bars?.join(', ') ?? table.map(row => row.join('  |  ')).join('\n');
    preview.push(title + '\n' + body);
  }
  return preview;
}

const sound = {
  follow: 'Sound follows the center video until you choose another audio source.',
  focus: 'Sound follows the view you select.',
  mute: 'All views start muted.',
  mix: 'All views can play sound.',
};

export function describePlan(plan) {
  const { addresses, layout, audio } = plan;
  if (layout !== 'video_grid') {
    const arrangement = layout === 'grid' ? 'in a grid' : 'with the first one larger';
    return { ask: `Open ${addresses.length} windows ${arrangement}?`, detail: sound[audio] };
  }
  const count = plan.copies ?? addresses.length;
  const subject = plan.copies ? count + ' copies of this video' : count + ' videos';
  const providers = [...new Set(plan.sources.map(s => s.provider))];
  const manuals = providers.filter(provider => manualPlayback({ provider }));
  const controls = manuals.map(p => `Use ${p}’s own controls for its posts.`).join(' ');
  const shared = providers.filter(p => !manuals.includes(p));
  const timing = plan.delay_seconds ? 'Starts are ' + plan.delay_seconds + ' s apart.' : '';
  const levels = values => values.map(n => n + '%').join(', ');
  const routed = plan.arrangement?.signals?.some(rule => rule.actions.includes('audio'));
  const volume = plan.mix
    ? 'Mix in video order at ' + levels(plan.mix.volumes) + ' of master volume.' +
      (plan.mix.keyframes ? ' Fade between levels from the first playback.' : '')
    : routed && audio !== 'mute' ? 'Sound follows signals until you choose another audio source.'
    : plan.advance && audio === 'focus' ? 'Sound follows the playlist until you choose another audio source.'
    : plan.copies && audio === 'focus' ? 'Only the first copy starts with sound.' : sound[audio];
  const { anchor, primary = 1, rows, orbit_seconds, connectors, overlap, layers, weights, gap, aspect_ratio, cinema } = plan.arrangement ?? {};
  const position = { center: 'in the center', left: 'on the left', right: 'on the right', top: 'at the top', bottom: 'at the bottom' };
  const placement = anchor ? `Place tile ${primary} ${position[anchor]} and make it larger.` : '';
  const scene = plan.arrangement?.tracks ? describeScene(plan.arrangement) : '';
  const grouping = rows ? `Arrange the ${anchor ? 'others' : 'videos'} in ${new Set(rows).size === 1
    ? rows.length + (rows.length === 1 ? ' row of ' : ' rows of ') + rows[0]
    : 'rows of ' + rows.join(', ')}.` : '';
  const options = [
    weights && 'Relative sizes in tile order — ' + weights.join(', ') + '.',
    gap !== undefined && 'Spacing ' + gap + ' px.',
    aspect_ratio && 'Picture shape ' + aspect_ratio + '.',
    (cinema !== undefined || plan.copies === 5) && ((cinema ?? true) ? 'Cinema on.' : 'Cinema off.'),
    orbit_seconds && `Move the others clockwise one position every ${orbit_seconds} s.`,
    connectors === false && 'No connecting lines.',
    connectors && 'Connect each video to the center with a line.',
    overlap !== undefined && `Move the outer videos inward by ${overlap}% of their size.`,
    layers && `Stack tiles back to front in this order — ${layers.join(', ')}.`,
  ].filter(Boolean).join(' ');
  const start = plan.advance ? 'Play playlist starts one video at a time in order. Each ending starts the next video. Stop after the last.'
    : `Use Play all for ${shared.join(' and ')}.`;
  const playback = shared.length ? [start, timing, volume].filter(Boolean).join(' ') : '';
  return {
    ask: `Open ${subject} in one Video Grid tab?`,
    detail: [`This loads embedded players from ${providers.join(', ')}.`, placement, grouping, scene, options, playback, controls].filter(Boolean).join(' '),
    preview: [
      ...(plan.mix?.keyframes ?? []).map(frame => frame.at + ' s · ' + levels(frame.volumes)),
      ...previewFor(plan.sources, plan.arrangement),
    ],
    geometry: [placement, grouping, scene, options].filter(Boolean).join(' '),
    subject, playback, controls,
  };
}
