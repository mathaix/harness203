import { hostOf } from './urls.js';

// A provider can leave a stream open without sending a final event. Bound each
// wait separately, including connection setup and the last result. Never retry
// a prompt here, since earlier tools may already have acted.
export function watchedStream(open, signal, { baseUrl, idleMs = 120_000 } = {}) {
  const controller = new AbortController();
  const request = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  // A local server may load weights and process the prompt before
  // producing any tokens. Pi can emit a start event before that work.
  const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?$/.test(hostOf(baseUrl));
  async function wait(next, timeout = idleMs) {
    request.throwIfAborted();
    let timer, stop;
    const stopped = new Promise((_, reject) => {
      stop = () => reject(request.reason);
      request.addEventListener('abort', stop, { once: true });
      timer = setTimeout(() => controller.abort(new Error(
        'The model stopped responding. Check your connection and try again.')), timeout);
    });
    try {
      return await Promise.race([stopped, next()]);
    } finally {
      clearTimeout(timer);
      request.removeEventListener('abort', stop);
    }
  }

  let stream;
  return {
    async *[Symbol.asyncIterator]() {
      let deadline = local ? Date.now() + 300_000 : 0;
      const remaining = () => deadline ? Math.max(0, deadline - Date.now()) : idleMs;
      stream = await wait(() => open(request), remaining());
      const events = stream[Symbol.asyncIterator]();
      while (true) {
        const event = await wait(() => events.next(), remaining());
        if (event.done) return;
        if (!event.value.type.endsWith('start')) deadline = 0;
        yield event.value;
      }
    },
    result: () => wait(() => stream.result()),
  };
}

export function replyError(message) {
  if (message.stopReason === 'aborted') return '';
  if (message.stopReason === 'error') return message.errorMessage || 'The model call failed.';
  if (message.stopReason === 'length') return 'The model reached its token limit. The reply is incomplete. Ask for a shorter answer or continue in a new chat.';
  if (!message.content?.some(c => c.type === 'toolCall' || (c.type === 'text' && c.text.trim())))
    return 'The model returned no answer. Try again or choose another model.';
  return '';
}
