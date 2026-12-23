// Preparing an action is the same for a preview and a live run. The model never gets
// the address, the headers or the response. Only the finished run can dispatch a post.
import { postHook } from './destinations.js';
import { deliveryTarget, hookDestination } from './grants.js';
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

export async function deliver({ rule, expected, tabId, signal, preview }, body) {
  try {
    await page({ type: 'ping', expected }, { tabId });
    const dest = await deliveryTarget(rule, preview);
    if (!dest || signal.aborted) return 'changed';
    const status = await postHook(dest, body, signal).catch(() => null);
    if (!status) return 'unknown';
    return status >= 200 && status < 300 ? 'sent' : status;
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
    unknown: 'Delivery unconfirmed. Check the destination before sending again.',
    invalid: 'Could not prepare the data. Nothing sent.',
  }[status] || '';
}
