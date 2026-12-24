// Where the main video is, and move it. The time is seconds, or 17:03, or 1:02:30.
export default async function ({ to, play } = {}, { shown, say }) {
  const v = [...document.querySelectorAll('video')].filter(shown).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  if (!v) throw new Error('No video is showing on this page.');
  const clock = (s) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60].filter((n, i) => i || n).map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':');
  let note = '';
  if (to != null && to !== '') {
    const want = String(to).split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
    if (!Number.isFinite(want) || want < 0) throw new Error('to must be a time such as 95, 1:35 or 1:02:30.');
    // An advert is its own short video in the same player: give it a while to end.
    // ponytail: waits out an advert for up to 40 seconds, does not skip it.
    for (let i = 0; i < 80 && Number.isFinite(v.duration) && want > v.duration; i++) await new Promise((r) => setTimeout(r, 500));
    if (Number.isFinite(v.duration) && want > v.duration) note = ` It was not moved: ${clock(want)} is past the end. If the real video is longer, an advert is still playing after a 40 second wait; call video again.`;
    else {
      // Some players put a video that has not started back to the beginning: check the move held, and start it if not.
      const held = async () => (await new Promise((r) => setTimeout(r, 700)), Math.abs(v.currentTime - want) < 3);
      v.currentTime = want;
      if (!(await held())) {
        await v.play().catch(() => {});
        v.currentTime = want;
        if (!(await held())) note = ' The player did not keep the new time.';
      }
      say(`Moved the video to ${clock(want)}`);
    }
  }
  // Chrome clears paused before playback starts. A background player can
  // stay in that state indefinitely, so only count confirmed starts.
  let confirmed = true;
  if (play === true) {
    confirmed = await Promise.race([
      v.play().then(() => true, () => false),
      new Promise(resolve => setTimeout(() => resolve(false), 1500)),
    ]);
  }
  if (play === false) v.pause();
  const playing = v.paused ? false : confirmed && v.readyState >= 2 && !v.ended ? true : null;
  const status = playing === null ? 'playback unconfirmed' : playing ? 'playing' : 'paused';
  const result = `The video is at ${clock(v.currentTime)} of ${Number.isFinite(v.duration) ? clock(v.duration) : 'a live stream'}, ${status}.${note}`;
  return { result, playing };
}
