// A private canvas stream avoids capturing the desktop, toolbar or other tabs.
export function record(canvas, audio, onFinish, onError) {
  const stream = canvas.captureStream(30);
  for (const track of audio?.getAudioTracks() ?? []) stream.addTrack(track);
  const release = () => stream.getTracks().forEach(track => track.stop());
  const chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: 4500000 });
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => {
      recorder.onstop = release;
      release();
      onError();
    };
    recorder.onstop = () => {
      release();
      if (chunks.length) onFinish(new Blob(chunks, { type: recorder.mimeType }));
      else onError();
    };
    recorder.start(1000);
  } catch (error) {
    release();
    throw error;
  }
  return () => { if (recorder.state !== 'inactive') recorder.stop(); };
}
