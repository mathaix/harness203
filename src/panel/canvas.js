import { state } from './state.js';

// Each opened grid supplies a fresh, in-memory return address. Never expose
// it to the model or reconstruct it from a tab URL.
export function connectCanvas(key, onClose) {
  state.canvas?.close();
  const channel = new BroadcastChannel('canvas-' + key);
  state.canvas = channel;
  channel.onmessage = ({ data }) => {
    if (data === 'closed' && state.canvas === channel) {
      channel.close();
      state.canvas = null;
      onClose?.();
    }
  };
}

function request(channel, message, signal) {
  signal?.throwIfAborted();
  const id = crypto.randomUUID();
  let timer, abort, answer;
  return new Promise((resolve, reject) => {
    abort = () => reject(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => reject(new Error('The canvas is no longer responding. Check that its tab is open.')), 4000);
    answer = ({ data }) => {
      if (data.reply !== id) return;
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    if (channel !== state.canvas) throw new Error('Canvas closed or replaced.');
    channel.addEventListener('message', answer);
    channel.postMessage({ id, ...message });
  }).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    channel.removeEventListener('message', answer);
  });
}

export async function editCanvas(action, args, { signal, approve }) {
  const channel = state.canvas;
  if (!channel) throw new Error('No Video Grid in this chat. Ask before opening another.');
  const plan = await request(channel, { action, args }, signal);
  if (action === 'inspect') return { result: plan.receipt, summary: 'Measured the current canvas' };
  const undo = action === 'undo';
  await approve(undo ? 'Undo the last canvas edit?' : 'Update the current Video Grid?', { preview: plan.preview, addresses: plan.addresses });
  const result = await request(channel, { action: 'commit', ticket: plan.ticket }, signal);
  return { result: result.receipt, summary: undo ? 'Undid the last canvas edit' : 'Updated the canvas in place' };
}
