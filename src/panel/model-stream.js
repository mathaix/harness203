// A provider can leave a stream open without sending a final event. Bound each
// wait separately, including connection setup and the last result. Never retry
// a prompt here, since earlier tools may already have acted.
export function watchedStream(open, signal, idleMs = 120000) {
  const controller = new AbortController();
  const request = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  async function wait(next) {
    request.throwIfAborted();
    let timer, stop;
    const stopped = new Promise((_, reject) => {
      stop = () => reject(request.reason);
      request.addEventListener('abort', stop, { once: true });
      timer = setTimeout(() => controller.abort(new Error(
        'The model stopped responding. Check your connection and try again.')), idleMs);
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
      stream = await wait(() => open(request));
      const events = stream[Symbol.asyncIterator]();
      while (true) {
        const event = await wait(() => events.next());
        if (event.done) return;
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
