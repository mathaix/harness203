// One sync coordinator for each account in a browser profile. Every open panel shares the same saved queue,
// so only one of them needs to poll the service and send it. The panel holding the Web Lock leads; the others
// ask it to sync and hear what happened. When the leading panel closes, the browser hands the lock to the
// next one, which catches up straight away.
// It carries no keys or content: the messages are 'sync' and a short outcome.
const WAIT = 5000;

export function syncCoordinator(accountId, { run, heard }) {
  const name = 'harness203-cloud-sync:' + accountId;
  const channel = new BroadcastChannel(name);
  const stop = new AbortController();
  let leader = false, fallback;
  navigator.locks.request(name, { signal: stop.signal }, () => {
    leader = true;
    clearTimeout(fallback);
    run();
    return new Promise(resolve => stop.signal.addEventListener('abort', resolve));
  }).catch(() => {});
  channel.onmessage = ({ data }) => {
    if (data === 'sync') { if (leader) run(); return; }
    if (leader || data?.type !== 'done') return;
    clearTimeout(fallback);
    heard(data);
  };
  return {
    leads: () => leader,
    // Asked by a panel that does not lead. If the leader says nothing in time (it may be suspended), this
    // panel syncs by itself once; the queue's own lock keeps two rounds from overlapping.
    request() {
      if (leader) return run();
      channel.postMessage('sync');
      clearTimeout(fallback);
      fallback = setTimeout(run, WAIT);
    },
    // Told by the leader after each round, so the other panels show the same state.
    tell: outcome => { if (leader) channel.postMessage({ type: 'done', ...outcome }); },
    close() {
      clearTimeout(fallback);
      stop.abort();
      channel.close();
    },
  };
}
