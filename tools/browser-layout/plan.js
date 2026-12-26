import { videoPlan } from './videos.js';

// Copy the exact destinations before approval. The same strings go to Chrome.
export function planViews({ urls, layout = 'grid', audio = 'focus', labels, copies, delay_seconds = 0 }) {
  const videos = layout === 'video_grid';
  const max = videos ? 12 : 6;
  if (copies !== undefined) {
    if (!videos || !Number.isInteger(copies) || copies < 2 || copies > max || !Array.isArray(urls) || urls.length !== 1) {
      throw new Error('For copies, use Video Grid with one video link and 2 to 12 copies.');
    }
  } else if (!Array.isArray(urls) || urls.length < 2 || urls.length > max) throw new Error('Choose 2 to ' + max + ' links.');
  if (!Number.isInteger(delay_seconds) || delay_seconds < 0 || delay_seconds > 60 || (delay_seconds && !copies)) {
    throw new Error('Use a delay of 0 to 60 whole seconds between copies.');
  }
  if (!['grid', 'spotlight', 'video_grid'].includes(layout) || !['focus', 'mute', 'mix'].includes(audio)) throw new Error('Unknown layout or audio mode.');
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
    if (delay_seconds && sources[0].provider === 'Instagram') throw new Error('Instagram starts each video manually.');
    return { addresses: sources.map(s => s.url), layout, audio, sources, copies, delay_seconds };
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
