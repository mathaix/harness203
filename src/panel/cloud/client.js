const origin = 'http://127.0.0.1:8787';

export async function signIn(email, login, create, fetcher = globalThis.fetch) {
  const response = await fetcher(origin + (create ? '/v1/register' : '/v1/login'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, login }), credentials: 'omit', redirect: 'error',
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'Wait a minute before signing in again.' :
    response.status === 401 ? 'Check your test account and password.' : 'Test sign-in is unavailable.');
  return (await response.json()).token;
}

export function cloudClient(token, fetcher = globalThis.fetch) {
  if (!/^[A-Za-z0-9_-]{22,128}$/.test(token ?? '')) throw new Error('Enter a local test token.');
  const controller = new AbortController();
  const read = async (path, { key, body, method = key ? 'POST' : 'GET' } = {}) => {
    const headers = { Authorization: 'Bearer ' + token };
    if (key) headers['Idempotency-Key'] = key;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetcher(origin + '/v1' + path, {
      method, headers, body: JSON.stringify(body),
      credentials: 'omit', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    });
    const data = await response.json();
    const message = data?.error?.code === 'fresh_session_required' ? 'Reconnect with a fresh local test token first.' :
      data?.error?.code === 'account_changed' ? 'Saved work changed. Refresh and review it before trying again.' :
      'The local test service refused the request.';
    if (!response.ok) throw Object.assign(new Error(message), {
      status: response.status, code: data?.error?.code,
    });
    return data;
  };
  return {
    close: () => controller.abort(),
    me: () => read('/me'),
    usage: () => read('/usage'),
    changeCap: (cap, capVersion) => read('/usage/cap', { method: 'PUT', body: { cap, capVersion } }),
    simulate: (key, body) => read('/usage/simulate', { key, body }),
    vault: () => read('/vault'),
    writeVault: body => read('/vault', { method: 'POST', body }),
    devices: () => read('/devices'),
    revoke: id => read('/devices/' + encodeURIComponent(id), { method: 'DELETE' }),
    logout: () => read('/logout', { method: 'POST' }),
    exportPage: body => read('/export', { method: 'POST', body }),
    purge: (key, body) => read('/account', { method: 'DELETE', key, body }),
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
