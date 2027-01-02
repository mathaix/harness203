import { videoPlan } from '../../tools/browser-layout/videos.js';

// Slots are indices into the grid *before* the edit. A replacement inherits
// the channel, but only the exact same source object keeps its iframe.
export function mediaEdit(sources, operations) {
  const entries = sources.map((source, slot) => ({ source, slot }));
  const touched = new Set();
  for (const { op, tile, url, label } of operations) {
    if (op === 'add' ? tile !== undefined : !tile || tile > sources.length || touched.has(tile)) {
      throw new Error('Use each original video number once for replace or remove. Omit tile for add.');
    }
    touched.add(tile);
    if (op === 'remove') {
      if (url !== undefined || label !== undefined) throw new Error('Remove needs only a video number.');
      entries[tile - 1] = null;
      continue;
    }
    const [source] = videoPlan([url], [label ?? '']);
    if (op === 'add') entries.push({ source, slot: -1 });
    else {
      const previous = entries[tile - 1].source;
      if (source.url !== previous.url || source.label !== (previous.label ?? '')) entries[tile - 1].source = source;
    }
  }
  const kept = entries.filter(Boolean);
  if (kept.length < 2 || kept.length > 12) throw new Error('Keep 2 to 12 videos in the grid.');
  const next = kept.map(e => e.source);
  const same = (a, b) => a.provider === b.provider && a.id === b.id;
  for (const { source } of kept) {
    if (!sources.includes(source) && next.some(s => s !== source && same(s, source))) {
      throw new Error('Choose a different video for each added or replaced player.');
    }
  }
  return { sources: next, slots: kept.map(e => e.slot) };
}

export function reverseMedia(sources, edit) {
  return { sources: [...sources], slots: sources.map((_, i) => edit.slots.indexOf(i)) };
}

export function describeMedia(sources, edit) {
  const addresses = [], preview = [];
  sources.forEach((s, i) => {
    if (!edit.slots.includes(i)) preview.push('Remove video ' + (i + 1) + ' · ' + s.provider);
  });
  edit.sources.forEach((source, i) => {
    const slot = edit.slots[i];
    if (sources[slot] === source) return;
    addresses.push(source.url);
    const action = slot < 0 ? 'Add video ' + (i + 1) : 'Replace video ' + (slot + 1);
    preview.push(action + ' with link ' + addresses.length + (source.label ? ' · ' + source.label : ''));
  });
  preview.push('Grid after edit · ' + edit.sources.length + ' videos.' + (addresses.length ? ' New players load paused.' : ''));
  return { addresses: addresses.length ? addresses : undefined, preview };
}

// Follow surviving video and card identities. A new layout or drawing
// supplied in the same patch already refers to the final numbering.
export function reindex(layout, count, { slots }, changes) {
  if (!layout || (slots.length === count && slots.every((n, i) => n === i))) return layout;
  const next = structuredClone(layout);
  const id = n => n > count ? n - count + slots.length : slots.indexOf(n - 1) + 1;
  if (slots.length !== count) delete next.rows;
  if (next.weights) next.weights = slots.map(i => next.weights[i] ?? 1);
  if (next.primary) next.primary = id(next.primary) || 1;
  if (slots.length === 2 && !next.cards && !changes.shape && !changes.tracks &&
      (next.anchor === 'center' || next.tracks?.some(g => g.frames.some(f => f.shape === 'ring')))) {
    if (next.spotlight || next.signals?.some(r => r.actions.includes('center'))) {
      throw new Error('Turn off centering and choose a grid for two videos.');
    }
    for (const key of ['anchor', 'primary', 'connectors', 'orbit_seconds', 'overlap', 'layers', 'tracks']) delete next[key];
  }
  if (next.layers) {
    next.layers = next.layers.map(id).filter(Boolean);
    slots.forEach((slot, i) => { if (slot < 0) next.layers.push(i + 1); });
  }
  if (!changes.draw && next.draw) {
    next.draw = next.draw.filter(d => (!d.from || id(d.from)) && (!d.to || id(d.to)));
    if (!next.draw.length) delete next.draw;
    for (const d of next.draw ?? []) {
      if (d.from) d.from = id(d.from);
      if (d.to) d.to = id(d.to);
    }
  }
  if (!changes.shape && !changes.tracks && next.tracks) {
    if (next.tracks.length > 1 && slots.includes(-1)) throw new Error('Supply new tracks or a shape to place added videos in a grouped scene.');
    for (const group of next.tracks) {
      if (group.tiles) {
        group.tiles = group.tiles.map(id).filter(Boolean);
        slots.forEach((slot, i) => { if (slot < 0) group.tiles.push(i + 1); });
      }
      for (const frame of group.frames) if (frame.primary) frame.primary = id(frame.primary) || group.tiles?.[0] || 1;
    }
    next.tracks = next.tracks.filter(g => !g.tiles || g.tiles.length);
  }
  return next;
}
