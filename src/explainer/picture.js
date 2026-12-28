import { amount } from './plan.js';

// The same canvas goes to the viewer and the recorder. Keep transport,
// local filenames and the evidence drawer outside the recorded picture.
const ink = '#faf7f0', muted = '#c3bfb6', gold = '#ffbc53';
const palette = [gold, '#88daca', '#b8acff', '#fe9074', '#acd985', '#80baf8'];
const face = '"Chakra Petch", system-ui';

function text(ctx, value, x, y, width, size, color = ink, align = 'left', display = false) {
  ctx.font = display ? '700 ' + size + 'px ' + face : '500 ' + size + 'px system-ui';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(value, x, y, width);
}

// Split the narration into short captions. Keep even a single unbroken
// word or a script without spaces inside the picture.
export function captions(script) {
  const chunks = [];
  const words = [...script.trim()];
  while (words.length > 64) {
    const line = words.slice(0, 64);
    const n = line.findLastIndex((c, i) => /[.?!]/.test(c) && line[i + 1] === ' ');
    const cut = n > 22 ? n + 1 : line.lastIndexOf(' ');
    chunks.push(words.splice(0, cut > 20 ? cut : 64).join('').trim());
  }
  if (words.length) chunks.push(words.join('').trim());
  return chunks.filter(Boolean);
}

function chart(ctx, act, reveal) {
  const breakdown = act.chart.kind === 'breakdown';
  const left = breakdown ? 668 : 88;
  const step = Math.min(104, 492 / act.rows.length);
  const top = 414 - step * (act.rows.length - 1) / 2;
  let angle = -Math.PI / 2;
  for (const [i, row] of act.rows.entries()) {
    const color = palette[i];
    const y = top + i * step;
    if (breakdown) {
      const end = angle + 2 * Math.PI * row.part * reveal;
      const gap = Math.min(.009, (end - angle) / 8);
      ctx.beginPath();
      ctx.arc(332, 410, 186, angle + gap, end - gap);
      ctx.lineWidth = 74;
      ctx.strokeStyle = color;
      ctx.stroke();
      angle = end;
      ctx.fillStyle = color;
      ctx.fillRect(left, y - 18, 18, 18);
      text(ctx, row.label, left + 40, y + 3, 414, 36);
      text(ctx, row.share, 1512, y + 3, 130, 40, color, 'right', true);
    } else {
      text(ctx, row.label, left, y + 3, 410, 36);
      ctx.fillStyle = '#343230';
      ctx.fillRect(524, y - 26, 684, 34);
      ctx.fillStyle = color;
      ctx.fillRect(524, y - 26, 684 * row.part * reveal, 34);
    }
    text(ctx, row.amount, breakdown ? 1330 : 1512, y + 3, breakdown ? 190 : 275, 38, ink, 'right', true);
  }
  if (breakdown) {
    const sum = act.chart.items.reduce((s, item) => s + item.value, 0);
    text(ctx, amount(sum, act.chart.unit), 332, 438, 243, 86, ink, 'center', true);
  }
}

function feature(ctx, act, reveal, media) {
  const w = media?.videoWidth ?? media?.naturalWidth, h = media?.videoHeight ?? media?.naturalHeight;
  const drawable = w && h && (media.readyState === undefined || media.readyState >= 2);
  if (drawable) {
    const scale = Math.min((act.figure ? 730 : 1424) / w, 510 / h);
    ctx.drawImage(media, (act.figure ? 1145 : 800) - w * scale / 2, 410 - h * scale / 2, w * scale, h * scale);
  } else {
    // A family of contour lines fans out once as the number comes in.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 158, 1600, 510);
    ctx.clip();
    for (let i = 0; i < 36; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 645 + i * 3);
      ctx.bezierCurveTo(850, 685 - i * 8, 1000, 110 - 210 * reveal + i * 16, 1600, 273 + i * 10);
      ctx.strokeStyle = 'rgba(255,188,83,' + (.12 + i / 95) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  if (act.figure) text(ctx, act.figure, 88, 465 + 20 * (1 - reveal), drawable ? 640 : 1270, 171, gold, 'left', true);
}

export function picture(canvas, story) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const scripts = story.acts.map(act => {
    const lines = captions(act.narration);
    const total = lines.join('').length;
    let end = 0;
    return lines.map(line => ({ line, until: (end += line.length) / total * act.seconds }));
  });
  return (act, seconds, playing, media) => {
    const local = seconds - act.start;
    const reveal = reduced.matches || !playing ? 1 : 1 - (1 - Math.min(local / .9, 1)) ** 3;
    ctx.fillStyle = '#191816';
    ctx.fillRect(0, 0, 1600, 900);
    text(ctx, act.title, 88, 101, 1424, 65, ink, 'left', true);
    if (act.chart) chart(ctx, act, reveal);
    else feature(ctx, act, reveal, media);
    ctx.fillStyle = '#44413c';
    ctx.fillRect(88, 700, 1424, 2);
    const lines = scripts[act.index];
    const caption = lines.find(c => local < c.until) ?? lines.at(-1);
    text(ctx, caption.line, 88, 780, 1424, 43);
    const refs = new Set(act.sources.map(({ id }) => id === 'example' ? 'Illustrative example' : id === 'user' ? 'User input' : id));
    text(ctx, [...refs].join('  ·  '), 88, 850, 1280, 29, muted);
    text(ctx, (act.index + 1) + ' / ' + story.acts.length, 1512, 850, 110, 30, gold, 'right', true);
  };
}
