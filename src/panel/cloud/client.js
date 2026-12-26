const origin = 'http://127.0.0.1:8787';

export function cloudClient(token, fetcher = globalThis.fetch) {
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(token ?? '')) throw new Error('Enter a local test token.');
  const controller = new AbortController();
  const read = async (path, { key, body, method = key ? 'POST' : 'GET' } = {}) => {
    const headers = { Authorization: 'Bearer ' + token };
    if (key) Object.assign(headers, { 'Content-Type': 'application/json', 'Idempotency-Key': key });
    const response = await fetcher(origin + '/v1' + path, {
      method, headers, body: key ? JSON.stringify(body) : undefined,
      credentials: 'omit', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error('The local test service refused the request.'), {
      status: response.status, code: data?.error?.code,
    });
    return data;
  };
  return {
    close: () => controller.abort(),
    me: () => read('/me'),
    devices: () => read('/devices'),
    revoke: id => read('/devices/' + encodeURIComponent(id), { method: 'DELETE' }),
    logout: () => read('/logout', { method: 'POST' }),
    inventory: (after, watermark) => read('/inventory' + (after ? '?' + new URLSearchParams({ after, watermark }) : '')),
    changes: after => read('/changes?' + new URLSearchParams({ after })),
    mutate: ({ key, body }) => read('/mutations', { key, body }),
    record: async id => {
      const path = '/records/' + encodeURIComponent(id);
      const record = await read(path);
      while (record.kind === 'conversation' && record.nextOffset != null) {
        const page = await read(path + '?offset=' + record.nextOffset);
        if (page.revision !== record.revision || page.id !== id || page.nextOffset != null && page.nextOffset <= record.nextOffset) {
          throw new Error('Chat changed while reading it.');
        }
        record.turns.push(...page.turns);
        record.nextOffset = page.nextOffset;
      }
      return record;
    },
    rows: (id, offset = 0) => read('/tables/' + encodeURIComponent(id) + '/rows?' + new URLSearchParams({ offset })),
  };
}
