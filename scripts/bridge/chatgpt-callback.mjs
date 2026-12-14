// Experimental desktop half of #38. The caller owns PKCE, nonce, token
// exchange and identity checks. This process only receives a one-use code.
import { createServer } from 'node:http';
import { once } from 'node:events';

export async function listenForChatGPT({ state, clientId, signal }) {
  if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(state) ||
      (clientId != null && (typeof clientId !== 'string' || !clientId || clientId === 'dynamic_agent_client'))) {
    throw new Error('Invalid sign-in attempt.');
  }
  // A passkey on a second device can take several minutes to complete.
  const timeout = AbortSignal.timeout(10 * 60_000);
  const lifetime = signal ? AbortSignal.any([signal, timeout]) : timeout;
  lifetime.throwIfAborted();
  const server = createServer();
  server.setTimeout(5000);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const redirect = origin + '/auth/callback';
  const result = new Promise((resolve, reject) => {
    let closed = false;
    function close() {
      closed = true;
      lifetime.removeEventListener('abort', cancel);
      server.close();
    }
    function cancel() {
      close();
      server.closeAllConnections();
      reject(lifetime.reason);
    }
    if (lifetime.aborted) return cancel();
    lifetime.addEventListener('abort', cancel, { once: true });
    server.on('request', (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Connection', 'close');
      const invalid = () => res.writeHead(400).end('Invalid sign-in callback.');
      if (closed || req.method !== 'GET' || 'http://' + req.headers.host !== origin ||
          !req.url.startsWith('/auth/callback?')) return invalid();
      const params = new URL(req.url, origin).searchParams;
      const one = (key) => params.getAll(key).length === 1 && params.get(key);
      // A stale callback must not cancel another account's pending sign-in.
      if (one('state') !== state) return invalid();
      const code = one('code');
      const issued = params.has('client_id') ? one('client_id') : clientId;
      close();
      if (params.has('error') || (params.has('iss') && one('iss') !== 'https://auth.openai.com') ||
          !code || !issued || issued === 'dynamic_agent_client' ||
          (clientId && issued !== clientId)) {
        res.writeHead(400).end('Sign-in was not completed.');
        reject(new Error('Sign-in was not completed.'));
        return;
      }
      res.end('Return to Harness203 to finish signing in.');
      resolve({ code, clientId: issued });
    });
  });
  return { redirect, result };
}
