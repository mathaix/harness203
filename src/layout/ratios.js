// Third-party frames don't expose their picture dimensions. Use the
// requested aspect ratio or a provider hint, without inspecting the embed.
export function pictureRatios(sources, hints) {
  const [w, h] = hints.aspect_ratio?.split(':').map(Number) ?? [];
  return sources.map(source => w ? w / h : source.provider === 'YouTube' ? 16 / 9 : 9 / 16);
}

// These hints need the timeline. Everything else is a static fit.
export const needsScene = hints =>
  !!(hints.tracks || hints.orbit_seconds || hints.connectors || hints.overlap !== undefined || hints.layers);
