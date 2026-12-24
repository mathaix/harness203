// Preparing an action is the same for a preview and a live run. The model never gets
// the address, the headers or the response. Only the finished run can ask the worker to send.
import { deliveryTarget, destinationPrint, hookDestination } from './grants.js';
import { skillTitle } from './agentskills.js';
import { page } from './tab.js';

export function hookPayload(rule, skill, event, url, title, data) {
  const dest = hookDestination(rule.destination);
  if (!dest) throw new Error('Choose a destination again.');
  const record = { hook: skillTitle(skill.name), event, time: new Date().toISOString(), page: { url, title }, data };
  const body = JSON.stringify(dest.format === 'rows' ? [data] : record);
  if (body.length > 20_000) throw new Error('Use fewer than 20,000 characters.');
  return body;
}

export async function deliver({ rule, expected, tabId, signal, preview, run }, body) {
  try {
    await page({ type: 'ping', expected }, { tabId });
    const dest = await deliveryTarget(rule, preview);
    const print = await destinationPrint(dest);
    if (!dest || signal.aborted) return 'changed';
    const { id, sha256, destination } = rule;
    const sent = chrome.runtime.sendMessage({ type: 'hook:deliver', rule: { id, sha256, destination }, run, preview: !!preview, print, body }).catch(() => null);
    // Stop cannot take back what is on its way. The worker writes down how it ended.
    const stopped = new Promise((done) => signal.addEventListener('abort', () => done('unknown'), { once: true }));
    return await Promise.race([sent, stopped]) ?? 'unknown';
  } catch {
    return 'changed';
  }
}

export function deliveryText(status) {
  if (typeof status === 'number') return 'Delivery failed (HTTP ' + status + ').';
  return {
    sent: 'Sent to destination.',
    skipped: 'The skill chose not to send.',
    changed: 'Nothing sent. Check the page, hook and destination.',
    unknown: 'Delivery unconfirmed. Check the destination. The same data is not sent again by itself.',
    held: 'Not sent again. An earlier send of the same data was never confirmed. Check the destination.',
    full: 'Nothing sent. 100 earlier sends were never confirmed. Check the destination.',
    offline: 'No internet connection. Nothing sent.',
    invalid: 'Could not prepare the data. Nothing sent.',
  }[status] || '';
}
