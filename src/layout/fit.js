import { pack, split } from './pack.js';

const sum = values => values.reduce((a, b) => a + b, 0);

// Try balanced bands in both directions, plus all ordered row breaks
// for small groups. Bound the search even on large displays.
function* bands(n, lines, limit) {
  if (lines < 1 || n > lines * limit || n < lines) return;
  if (lines === 1) yield [n];
  else for (let size = 1; size <= Math.min(limit, n - lines + 1); size++) {
    for (const tail of bands(n - size, lines - 1, limit)) yield [size, ...tail];
  }
}

function* patterns(n, lines, limit) {
  for (let k = 1; k <= Math.min(n, lines); k++) {
    if (n <= 7) yield* bands(n, k, limit);
    else if (k * limit >= n) yield Array.from({ length: k }, (_, i) => Math.floor(n / k) + Number(i < n % k));
  }
}

// The browser supplies the available rectangle and minimum usable tile.
// Input order is identity: changing geometry must never reorder playback.
export function fitLayout(width, height, ratios, hints, { minWidth, minHeight, gap, bar }) {
  const { anchor, primary = 1, rows, weights } = hints;
  const lead = anchor ? primary - 1 : -1;
  const ids = ratios.map((_, i) => i);
  const others = ids.filter(i => i !== lead);
  const equal = !anchor && !rows && !weights && ratios.every(r => r === ratios[0]);
  const weight = i => weights?.[i] ?? (i === lead ? Math.max(2, others.length * 1.5) : 1);
  const area = r => r.width * r.height;
  const picture = r => {
    const ratio = ratios[r.index];
    const w = Math.min(r.width, Math.max(0, r.height - bar) * ratio);
    return w * w / ratio;
  };

  function group(box, indices) {
    const total = sum(indices.map(weight));
    let best, score = -Infinity;
    function consider(tiles) {
      if (!tiles) return;
      // Compare visible picture, not occupied boxes. Penalize layouts
      // that buy a little more coverage by shrinking a requested subject.
      let value = 0;
      const visible = weights && sum(tiles.map(picture));
      for (const tile of tiles) {
        const fraction = weight(tile.index) / total;
        const deviation = weights ? Math.abs(picture(tile) - visible * fraction) : Math.abs(area(tile) - area(box) * fraction);
        value += picture(tile) - (weights ? .3 : .16) * deviation;
      }
      if (value > score) {
        best = tiles;
        score = value;
      }
    }
    const across = Math.floor((box.width + gap) / (minWidth + gap));
    const down = Math.floor((box.height + gap) / (minHeight + gap));
    if (across * down < indices.length) return;
    // For peers of the same shape, compare equal grids. Keep the final
    // row centered rather than stretching a lone player across it.
    if (equal) {
      for (let cols = Math.ceil(indices.length / down); cols <= Math.min(across, indices.length); cols++) {
        const lines = Math.ceil(indices.length / cols);
        const w = Math.floor((box.width + gap) / cols) - gap;
        const h = Math.floor((box.height + gap) / lines) - gap;
        consider(indices.map((index, i) => {
          const row = Math.floor(i / cols);
          const count = Math.min(cols, indices.length - row * cols);
          const left = Math.floor((box.width + gap - count * (w + gap)) / 2);
          return { index, x: left + i % cols * (w + gap), y: row * (h + gap), width: w, height: h };
        }));
      }
      return { tiles: best, score };
    }
    for (const horizontal of rows ? [true] : [true, false]) {
      const choices = rows ? [rows] : patterns(indices.length, horizontal ? down : across, horizontal ? across : down);
      for (const counts of choices) {
        let start = 0;
        const groups = counts.map(n => {
          const group = indices.slice(start, start + n);
          start += n;
          return group;
        });
        // Compare area weights with their linear equivalents and with
        // cuts that give different picture shapes a common height.
        const aspect = i => horizontal ? ratios[i] : 1 / ratios[i];
        for (const scale of weights ? [weight, i => Math.sqrt(weight(i)), aspect] : [weight, aspect]) {
          const sizes = groups.map(g => scale === aspect ? 1 / sum(g.map(aspect)) : sum(g.map(scale)));
          const strips = split(box, !horizontal, sizes, gap, horizontal ? minHeight : minWidth);
          if (!strips) continue;
          const layout = [];
          for (const [i, items] of groups.entries()) {
            const parts = split(strips[i], horizontal, items.map(scale), gap, horizontal ? minWidth : minHeight);
            if (!parts) break;
            parts.forEach((part, j) => layout.push({ ...part, index: items[j] }));
          }
          if (layout.length === indices.length) consider(layout);
        }
      }
    }
    // Mixed shapes can fit across the cut lines. Try the largest
    // natural-size packing first, without rotating any source.
    if (!rows && indices.some(i => ratios[i] !== ratios[indices[0]])) {
      for (const scale of [1, .95, .9, .85, .8, .75]) {
        const sizes = indices.map(index => {
          const h = scale * Math.sqrt(area(box) * weight(index) / total / ratios[index]);
          return { index, width: Math.max(minWidth, Math.floor(h * ratios[index])), height: Math.max(minHeight, Math.floor(h) + bar) };
        });
        const packed = pack(box, sizes, gap);
        if (packed) { consider(packed); break; }
      }
    }
    return best && { tiles: best, score };
  }

  function anchored(box, horizontal) {
    const center = anchor === 'center';
    const reverse = anchor === 'right' || anchor === 'bottom';
    const sides = center ? [others.filter((_, i) => !(i % 2)), others.filter((_, i) => i % 2)] : [others];
    const share = weight(lead) / sum(ids.map(weight));
    let best, score = -Infinity;
    // Include the exact cut that fits the lead picture, plus cuts that
    // leave just enough space for a whole number of companion columns.
    const span = (horizontal ? width : box.height) - gap * sides.length;
    // A tall stack of companion rows may scroll. Only the stack needs
    // that extra height, so score the lead at its on-screen size.
    const sideHeight = Math.min(box.height, Math.max(minHeight, height));
    const natural = horizontal ? (sideHeight - bar) * ratios[lead] : width / ratios[lead] + bar;
    const fractions = new Set([share, natural / span, .4, .45, .5, .55, .6, .65, .7, .75, .8]);
    const minimum = horizontal ? minWidth : minHeight;
    if (span < minimum * (sides.length + 1)) return;
    for (let n = 1; n <= sides[0].length; n++) {
      fractions.add(1 - sides.length * (n * minimum + (n - 1) * gap) / span);
    }
    for (const fraction of fractions) {
      if (!(fraction > 0 && fraction < 1)) continue;
      const rest = 1 - fraction;
      const cuts = center ? [rest / 2, fraction, rest / 2] : reverse ? [rest, fraction] : [fraction, rest];
      const parts = split(box, horizontal, cuts, gap, minimum);
      if (!parts) continue;
      const main = { ...parts.splice(center || reverse ? 1 : 0, 1)[0], index: lead };
      if (horizontal) main.height = sideHeight;
      const groups = sides.map((items, i) => group(parts[i], items));
      if (groups.some(g => !g)) continue;
      const companions = groups.flatMap(g => g.tiles);
      if (companions.some(tile => area(tile) >= area(main))) continue;
      const companionAreas = companions.map(picture);
      const visible = picture(main) + sum(companionAreas);
      const deviation = weights ? Math.abs(picture(main) - share * visible) : Math.abs(area(main) - share * area(box));
      // A tall portrait in a wide box can still look smaller than a
      // companion. Prefer an actual visual lead over a larger outer box.
      const penalty = Math.max(0, 1.5 * Math.max(...companionAreas) - picture(main));
      // Weight is a preference. Exact weight matching can leave black
      // bands above and below even the most important picture.
      const empty = area(main) - picture(main);
      // Above 25 percentage points over the requested share, enlarging
      // the lead further comes at too high a cost to the other pictures.
      const excess = Math.max(0, picture(main) - (share + .25) * visible);
      // Give each companion a vote, regardless of area. Otherwise one
      // full-width main picture can win with a strip of tiny thumbnails.
      const waste = sum(companions.map((tile, i) => 1 - companionAreas[i] / area(tile))) / companions.length;
      const value = picture(main) + sum(groups.map(g => g.score)) - deviation * (weights ? .3 : .2)
        - area(box) * (.6 * empty / area(main) + .55 * waste) - penalty - 2 * excess;
      if (value > score) {
        score = value;
        best = [main, ...companions];
      }
    }
    // Keep the side stacks together around the center player. Extra
    // height beyond the picture only separates landscape videos.
    if (best && center && horizontal) {
      for (const side of sides) {
        const stack = best.filter(tile => side.includes(tile.index));
        if (stack.some(tile => tile.x !== stack[0].x)) continue;
        for (const tile of stack) {
          tile.height = Math.min(tile.height, Math.max(minHeight, Math.ceil(tile.width / ratios[tile.index]) + bar));
        }
        let y = Math.floor((box.height - sum(stack.map(tile => tile.height)) - gap * (stack.length - 1)) / 2);
        for (const tile of stack) {
          tile.y = y;
          y += tile.height + gap;
        }
      }
    }
    return best && { tiles: best, score };
  }

  function arrange(box) {
    if (!anchor) return group(box, ids)?.tiles;
    if (anchor !== 'center') return anchored(box, anchor === 'left' || anchor === 'right')?.tiles;
    // Between two columns a tall window squeezes the lead into a narrow,
    // full-height strip. Compare it with companions above and below.
    const beside = anchored(box, true), stacked = anchored(box, false);
    return (stacked && !(beside?.score >= stacked.score) ? stacked : beside)?.tiles;
  }

  width = Math.max(minWidth, width);
  const columns = Math.max(1, Math.floor((width + gap) / (minWidth + gap)));
  const box = { x: 0, y: 0, width, height };
  if (equal) {
    const lines = Math.ceil(ids.length / columns);
    box.height = Math.max(height, lines * (minHeight + gap) - gap);
  }
  let layout = arrange(box);
  // A full-width Reel can be several screens tall. Leave some of the
  // next row visible while preserving the minimum for player controls.
  const leadHeight = anchor && Math.max(minHeight,
    Math.min(Math.round(height * .8), Math.round(width / ratios[lead]) + bar));
  // A row count is an explicit request. Keep it when only height is
  // missing, even if the last row needs a vertical scroll.
  if (!layout && rows) {
    const needed = rows.length * (minHeight + gap) - gap;
    const stacked = anchor === 'top' || anchor === 'bottom';
    box.height = Math.max(height, stacked ? needed + gap + leadHeight : needed);
    layout = arrange(box);
  }
  if (layout) return layout.sort((a, b) => a.index - b.index);

  // Prefer scrolling to shrinking a player. On a phone show the main
  // item first and wrap the remaining items in their original order.
  const result = [];
  let y = 0;
  if (anchor) {
    result.push({ index: lead, x: 0, y, width, height: leadHeight });
    y += leadHeight + gap;
  }
  let offset = 0;
  for (const count of rows ?? [others.length]) {
    for (let left = count; left > 0; left -= columns) {
      const line = others.slice(offset, offset + Math.min(left, columns));
      const parts = split({ ...box, y, height: minHeight }, true, line.map(weight), gap, minWidth);
      parts.forEach((part, j) => result.push({ ...part, index: line[j] }));
      y += minHeight + gap;
      offset += line.length;
    }
  }
  return result.sort((a, b) => a.index - b.index);
}
