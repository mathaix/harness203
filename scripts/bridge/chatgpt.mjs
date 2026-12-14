// Chrome starts one host per port. Accept one framed message, then exit.
// Only login needs two replies, so the panel can open the authorization window
// after the loopback listener is ready. The callback handler never sees tokens.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listenForChatGPT } from './chatgpt-callback.mjs';

const origin = readFileSync(new URL('origin', import.meta.url), 'utf8');
if (!/^chrome-extension:\/\/[a-p]{32}\/$/.test(origin) || process.argv[2] !== origin) process.exit(1);

const attempt = new AbortController();
process.stdin.on('end', () => attempt.abort());
process.stdout.on('error', () => process.exit(1));
const send = (value) => {
  const body = Buffer.from(JSON.stringify(value));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([header, body]));
};

async function handle(message) {
  const { op, state, clientId } = message;
  if (op === 'login') {
    const callback = await listenForChatGPT({ state, clientId, signal: attempt.signal });
    send({ redirect: callback.redirect });
    send(await callback.result);
    return;
  }
  if (!['put', 'get', 'delete'].includes(op)) throw new Error();
  const helper = fileURLToPath(new URL('keychain', import.meta.url));
  const result = spawnSync(helper, [], {
    input: JSON.stringify(message), timeout: 15000, maxBuffer: 65536, stdio: ['pipe', 'pipe', 'ignore'],
  });
  if (result.status !== 0) throw new Error();
  send({ value: JSON.parse(result.stdout) });
}

let frame = Buffer.alloc(0);
process.stdin.on('data', function receive(chunk) {
  frame = Buffer.concat([frame, chunk]);
  if (frame.length < 4) return;
  const size = frame.readUInt32LE();
  if (!size || size > 65536 || frame.length > size + 4) process.exit(1);
  if (frame.length < size + 4) return;
  process.stdin.off('data', receive);
  Promise.resolve().then(() => handle(JSON.parse(frame.subarray(4))))
    .catch(error => send({ error: error.name === 'TimeoutError' ? 'timeout' : true }))
    .finally(() => process.stdin.unref());
});
