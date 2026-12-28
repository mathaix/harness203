// Saves what is showing in the tab as a PNG in Downloads. The picture is not sent to the model.
export default async function (_args, { approve, capture, site, saved }) {
  await approve(`Save a picture of what is showing on ${site || 'this page'} to your Downloads folder?`);
  return save(capture, site, saved);
}

// `/snap` comes straight here: the user typed it, so there is no model call and nothing to ask.
export async function save(capture, site, saved = () => {}) {
  const blob = await capture();
  const url = URL.createObjectURL(blob);
  shutter();
  try {
    // Swedish dates are written 2026-12-22 17:45:03, so files sort by time.
    const when = new Date().toLocaleString('sv').replace(/\D+/g, '-');
    const filename = `harness203/screenshots/${site.replace(/[^\w.-]+/g, '-') || 'page'}-${when}.png`;
    const id = await chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false });
    const file = await finished(id);
    // Only the file's own name goes to the model: the full path holds the user's account name.
    const name = file.filename.split(/[\\/]/).pop();
    saved({ name, blob });
    return { result: `Saved the screenshot as ${name} in the Downloads folder, in harness203/screenshots.`, summary: `Saved a screenshot as ${name}` };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A camera's shutter: two short bursts of noise, made here so there is no sound file to ship.
function shutter() {
  try {
    const audio = new AudioContext();
    const bursts = [[0, 0.03, 0.35], [0.07, 0.05, 0.25]].map(([at, long, loud]) => {
      const noise = audio.createBuffer(1, audio.sampleRate * long, audio.sampleRate);
      const wave = noise.getChannelData(0);
      for (let i = 0; i < wave.length; i++) wave[i] = (Math.random() * 2 - 1) * loud * (1 - i / wave.length) ** 3;
      const burst = new AudioBufferSourceNode(audio, { buffer: noise });
      burst.connect(new BiquadFilterNode(audio, { type: 'bandpass', frequency: 2600, Q: 0.7 })).connect(audio.destination);
      burst.start(audio.currentTime + at);
      return burst;
    });
    bursts[1].onended = () => audio.close();
  } catch {} // a computer with no sound still saves the picture
}

async function finished(id) {
  for (let i = 0; i < 300; i++) {
    const [file] = await chrome.downloads.search({ id });
    if (file?.state === 'complete') return file;
    if (!file || file.state === 'interrupted') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Chrome did not finish saving the screenshot.');
}
