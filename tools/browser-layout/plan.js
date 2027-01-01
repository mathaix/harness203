import { videoPlan } from './videos.js';
import { arrangementFor } from './arrangement.js';
import { check } from './check.js';
import { checkSignalSources } from './scene.js';
import manifest from './tool.json' with { type: 'json' };

// Use the advertised field names so a misplaced setting gets the same
// correction before schema validation and when the grid rechecks the plan.
const groups = ['playback', 'arrangement'];
export function checkLayoutFields(args, fields = manifest.parameters) {
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!object(args)) throw new Error('Supply a layout request with urls.');
  // Some models emit null for omitted option groups. Remove those keys
  // before schema validation. An explicit {} still requests equal copies.
  if (groups.some(key => args[key] === null)) {
    args = { ...args };
    for (const key of groups) if (args[key] === null) delete args[key];
  }
  for (const group of ['', ...groups]) {
    const input = group ? args[group] : args;
    if (input === undefined) continue;
    if (!object(input)) throw new Error(`Use an object for ${group}.`);
    for (const key of Object.keys(input)) {
      if (Object.hasOwn(group ? fields[group].properties : fields, key)) continue;
      // Older calls and the internal plan carry playback fields at the top level.
      if (!group && ['audio', 'delay_seconds'].includes(key)) {
        if (args.playback?.[key] !== undefined) throw new Error(`Specify ${key} only once, in playback.${key}.`);
        continue;
      }
      if (['tracks', 'cards', 'draw', 'keyframes', 'spotlight', 'signals', 'advance'].includes(key) && !fields.arrangement.properties.tracks) {
        throw new Error('For custom scenes load video-workspace with use_skill, then call video_scene.');
      }
      const owner = groups.find(name => Object.hasOwn(fields[name].properties, key));
      if (owner) throw new Error(`Move ${key} to ${owner}.${key} and retry.`);
      if (Object.hasOwn(fields, key)) throw new Error(`Move ${key} to the top level and retry.`);
      throw new Error(`Use only supported ${group || 'browser_layout'} fields.`);
    }
  }
  return args;
}

function mixFor({ volumes, keyframes, audio }, sources, count, schema) {
  if (volumes === undefined && keyframes === undefined) return;
  if (audio !== 'mix' || sources.some(s => s.provider !== 'YouTube')) {
    throw new Error('Per-video levels need playback.audio set to mix and only YouTube videos.');
  }
  if (!volumes) throw new Error('Supply playback.volumes for the starting mix.');
  const mix = { volumes };
  if (keyframes !== undefined) mix.keyframes = keyframes;
  check(mix, schema, 'playback');
  if (volumes.length !== count || keyframes?.some(frame => frame.volumes.length !== count)) {
    throw new Error(`Supply ${count} volumes in video order, including copies and excluding cards.`);
  }
  if (keyframes?.some((frame, i) => i && frame.at <= keyframes[i - 1].at)) {
    throw new Error('Use increasing playback.keyframes times in seconds.');
  }
  return structuredClone(mix);
}

// Copy the exact destinations before approval. The same strings go to Chrome.
export function planViews(args, fields = manifest.parameters) {
  const { urls, layout = 'grid', labels, copies, arrangement, playback = {} } = checkLayoutFields(args, fields);
  const sound = { ...args, ...playback };
  const { audio = 'focus', delay_seconds = 0, advance } = sound;
  const videos = layout === 'video_grid';
  if (!videos && (sound.volumes !== undefined || sound.keyframes !== undefined)) {
    throw new Error('Use video_grid for individual volumes.');
  }
  if (!videos && copies !== undefined && Array.isArray(urls) && urls.length === 1) {
    throw new Error('Set "layout":"video_grid" for copies. Keep one URL, the total copies, playback.audio and any requested playback.delay_seconds.');
  }
  if (!videos && arrangement !== undefined) {
    if (args.layout === 'grid' || args.layout === 'spotlight') throw new Error('Remove arrangement for separate windows. Keep layout and urls unchanged.');
    throw new Error('Set layout to "video_grid" for videos together in one tab. Omit arrangement for separate windows.');
  }
  const max = videos ? 12 : 6;
  if (copies !== undefined) {
    if (!videos || !Number.isInteger(copies) || copies < 2 || copies > max || !Array.isArray(urls) || urls.length !== 1) {
      throw new Error('For copies, set layout to "video_grid" with one video URL and 2 to 12 copies.');
    }
  } else if (videos && Array.isArray(urls) && urls.length === 1) {
    throw new Error('For an explicit repeat, set copies to the requested total. Otherwise supply 2 to 12 distinct video links.');
  } else if (!Array.isArray(urls) || urls.length < 2 || urls.length > max) throw new Error('Choose 2 to ' + max + ' links.');
  if (!Number.isInteger(delay_seconds) || delay_seconds < 0 || delay_seconds > 60 || (delay_seconds && !videos)) {
    throw new Error('Use playback.delay_seconds only in a video_grid, from 0 to 60 whole seconds.');
  }
  if (!fields.layout.enum.includes(layout)) throw new Error('Choose grid, spotlight or video_grid for layout.');
  if (!fields.playback.properties.audio.enum.includes(audio) || (!videos && audio === 'follow')) throw new Error('Choose focus, mute or mix for playback.audio.');
  const addresses = urls.map(value => {
    const invalid = new Error('Use full HTTP or HTTPS addresses without credentials.');
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) throw invalid;
    let url;
    try { url = new URL(value); } catch { throw invalid; }
    if (url.username || url.password) throw invalid;
    return url.href;
  });
  if (new Set(addresses).size !== addresses.length) throw new Error('Choose different addresses for each view.');
  if (videos) {
    const sources = videoPlan(addresses, labels);
    const mix = mixFor(sound, sources, copies ?? sources.length, fields.playback);
    if (advance !== undefined) {
      check(advance, fields.playback.properties.advance, 'playback.advance');
      if (delay_seconds || sources.some(s => s.provider === 'Instagram')) {
        throw new Error('Playlists need YouTube or TikTok videos without staggered starts.');
      }
    }
    if (delay_seconds && sources.some(s => s.provider === 'Instagram')) throw new Error('Instagram starts each video manually.');
    // Resolve the default before approval. Even an empty arrangement asks
    // for peers, and five distinct links never imply a featured player.
    const hints = (mix?.keyframes || advance) && !arrangement?.spotlight && !arrangement?.signals
      ? { tracks: [{ frames: [{ at: 0, shape: 'grid' }] }], ...arrangement }
      : arrangement ?? (copies === 5 ? { anchor: 'center' } : undefined);
    if (fields.arrangement.properties.tracks && !arrangement && !mix?.keyframes && !advance) throw new Error('Supply a scene arrangement.');
    const resolved = arrangementFor(hints, copies ?? sources.length, fields.arrangement);
    checkSignalSources(resolved, sources, audio === 'follow');
    if (audio === 'follow' && (resolved?.tracks?.length !== 1 || resolved.tracks[0].frames[0].shape !== 'ring' ||
        resolved.tracks[0].frames.some(frame => frame.shape && frame.shape !== 'ring') ||
        resolved.cards || sources.some(s => s.provider === 'Instagram'))) {
      throw new Error('Follow sound needs one ring track with only YouTube or TikTok videos.');
    }
    return { addresses: sources.map(s => s.url), layout, audio, mix, advance, sources, copies, delay_seconds, arrangement: resolved };
  }
  return { addresses, layout, audio };
}

// Partition by shared edges so odd sizes and displays to the left of the
// primary monitor don't leave gaps. On portrait displays transpose the plan.
export function tiles(count, layout, { availLeft = 0, availTop = 0, availWidth, availHeight }) {
  const portrait = availHeight > availWidth;
  const [width, height] = portrait ? [availHeight, availWidth] : [availWidth, availHeight];
  const result = [];
  function add(x, y, right, bottom) {
    const [l, t, r, b] = (portrait ? [y, x, bottom, right] : [x, y, right, bottom]).map(Math.round);
    result.push({ left: availLeft + l, top: availTop + t, width: r - l, height: b - t });
  }
  let start = 0;
  let rows = count <= 2 ? 1 : 2;
  if (layout === 'spotlight') {
    start = width * (count < 5 ? 0.6 : 0.5);
    add(0, 0, start, height);
    count--;
    // Stack up to three companions. Four fit evenly beside the main page.
    rows = count === 4 ? 2 : Math.min(3, count);
  }
  for (let row = 0; row < rows; row++) {
    const columns = Math.ceil(count / (rows - row));
    const unit = (width - start) / columns;
    for (let i = 0; i < columns; i++) {
      add(start + i * unit, row * height / rows, start + (i + 1) * unit, (row + 1) * height / rows);
    }
    count -= columns;
  }
  return result;
}
