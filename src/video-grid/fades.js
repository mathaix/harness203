// Levels are percentages of the master. Hold the final target until replay.
export function levelsAt(frames, seconds) {
  const next = frames.findIndex(f => f.at > seconds);
  if (next < 0) return frames.at(-1).volumes;
  if (!next) return frames[0].volumes;
  const from = frames[next - 1], to = frames[next];
  const fraction = (seconds - from.at) / (to.at - from.at);
  return from.volumes.map((level, i) => Math.round(level + (to.volumes[i] - level) * fraction));
}

// Visual motion can start before the first player and pause independently.
// Count wall time only while at least one player reports playback.
export function fadeClock({ volumes, keyframes }, update) {
  const frames = [{ at: 0, volumes }, ...keyframes];
  const end = frames.at(-1).at;
  let elapsed = 0, started, timer;
  function stop() {
    clearInterval(timer);
    started = undefined;
  }
  function sample() {
    const seconds = Math.min(end, elapsed + (performance.now() - started) / 1000);
    update(levelsAt(frames, seconds));
    if (seconds === end) {
      elapsed = end;
      stop();
    }
    return seconds;
  }
  function playing(active) {
    if (active && started === undefined && elapsed < end) {
      started = performance.now();
      timer = setInterval(sample, 50);
    } else if (!active && started !== undefined) {
      elapsed = sample();
      stop();
    }
  }
  function reset() {
    stop();
    elapsed = 0;
    update(volumes);
  }
  return { playing, reset, stop };
}
