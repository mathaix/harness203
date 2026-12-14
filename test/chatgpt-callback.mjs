// Exercise the loopback redirect without opening a browser or contacting OpenAI.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { listenForChatGPT } from '../scripts/bridge/chatgpt-callback.mjs';

const attempt = async (clientId) => {
  const state = randomUUID();
  const controller = new AbortController();
  const { redirect, result } = await listenForChatGPT({ state, clientId, signal: controller.signal });
  assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  return { controller, result, url: redirect + '?state=' + state, state };
};

const first = await attempt();
assert.equal((await fetch(first.url.replace('/auth/callback', '/other') + '&code=wrong')).status, 400);
assert.equal((await fetch(first.url.replace(first.state, randomUUID()) + '&error=access_denied')).status, 400);
assert.equal((await fetch(first.url + '&state=extra&code=wrong')).status, 400);
const response = await fetch(first.url + '&code=example&client_id=test_account');
assert.equal(response.status, 200);
assert.doesNotMatch(await response.text(), /example|test_account/);
assert.deepEqual(await first.result, { code: 'example', clientId: 'test_account' });
await assert.rejects(fetch(first.url));

const returning = await attempt('test_account');
await fetch(returning.url + '&code=renewed');
assert.deepEqual(await returning.result, { code: 'renewed', clientId: 'test_account' });
for (const [id, query] of [
  [null, 'error=access_denied&code=unused'],
  [null, 'code=missing_registration'],
  [null, 'code=x&client_id=dynamic_agent_client'],
  ['test_account', 'code=x&client_id=other_account'],
  ['test_account', 'code=x&code=y'],
  ['test_account', 'code=x&iss=https://wrong.invalid'],
  ['test_account', 'code=x&client_id=test_account&client_id=other'],
]) {
  const pending = await attempt(id);
  const failure = assert.rejects(pending.result, /not completed/);
  assert.equal((await fetch(pending.url + '&' + query)).status, 400);
  await failure;
}
const cancelled = await attempt();
cancelled.controller.abort();
await assert.rejects(cancelled.result, { name: 'AbortError' });
await assert.rejects(fetch(cancelled.url));
await assert.rejects(listenForChatGPT({ state: randomUUID(), signal: cancelled.controller.signal }), { name: 'AbortError' });
// The companion must keep listening as long as the panel waits for a
// passkey. Trigger the timer directly so the check does not sleep.
const timeout = AbortSignal.timeout;
const clock = new AbortController();
try {
  AbortSignal.timeout = ms => {
    assert.equal(ms, 10 * 60_000);
    return clock.signal;
  };
  const pending = await attempt();
  const failure = assert.rejects(pending.result, { name: 'TimeoutError' });
  clock.abort(new DOMException('Expired', 'TimeoutError'));
  await failure;
  await assert.rejects(fetch(pending.url));
} finally {
  AbortSignal.timeout = timeout;
}
console.log('PASS loopback callback, stale state, account isolation, denial, replay, timeout and cancellation');
