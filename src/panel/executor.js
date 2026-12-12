// Only the interactive steps shared by chat and recorded routines. The caller
// reports the result once, through Pi's events or replay's existing events.
import { callPageTool, thenSettle } from './tab.js';

export async function executeAction({ tool, args, target, signal, approve, domOnly = false, callPage = callPageTool, settle = thenSettle }) {
  signal?.throwIfAborted();
  const answer = await approve({ kind: 'act', tool, params: args }, { target, signal });
  signal?.throwIfAborted();
  return settle(() => callPage(tool, args, { target, signal, binding: answer?.binding, domOnly }), target, signal);
}
