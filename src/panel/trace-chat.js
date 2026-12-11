// Live run progress and the finished trace controls that sit beside a chat reply.
import { h } from './dom.js';
import { currentTracePhase, subscribeKept, subscribeTraces } from './traces.js';
import { actionsText, duration, failedCount, hasPicture, runStrip, traceBody } from './trace-view.js';

let stopLive = null;

// Always one decimal, so the clock does not change width as it ticks.
const liveTime = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)} s`;

export function showTraceProgress(trace) {
  stopLive?.();
  const holder = document.getElementById('thinking');
  if (!holder) return;
  // The clock ticks four times a second, so it is not read aloud; only a change of phase is.
  const caption = h('div', { class: 'trace-live-caption' });
  const announce = h('span', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  let spoken = '';
  const strip = runStrip(trace, { live: true, caption });
  let inspecting = false;
  const setCaption = () => {
    if (inspecting) return;
    const phase = currentTracePhase(trace);
    const at = phase?.at ?? 0;
    const label = phase?.label || 'Working';
    caption.textContent = `${label} · ${liveTime(Date.now() - Date.parse(trace.startedAt) - at)}`;
    if (label !== spoken) announce.textContent = spoken = label;
  };
  strip.onrestorecaption = () => {
    inspecting = false;
    setCaption();
  };
  strip.addEventListener('pointerover', () => (inspecting = true));
  strip.addEventListener('focusin', () => (inspecting = true));
  holder.className = 'thinking trace-live';
  // The conversation is a live log; "off" keeps the ticking clock out of it.
  holder.removeAttribute('role');
  holder.setAttribute('aria-live', 'off');
  holder.replaceChildren(strip, caption, announce);
  setCaption();

  let timer = null;
  const chatView = document.getElementById('chat-view');
  const visible = () => !document.hidden && !chatView?.hidden;
  const tick = () => {
    strip.update(false);
    setCaption();
  };
  const resume = () => {
    if (!timer && visible()) timer = setInterval(tick, 250);
  };
  const pause = () => {
    clearInterval(timer);
    timer = null;
  };
  const visibility = () => (!visible() ? pause() : (tick(), resume()));
  const viewObserver = new MutationObserver(visibility);
  if (chatView) viewObserver.observe(chatView, { attributes: true, attributeFilter: ['hidden'] });
  const unsubscribe = subscribeTraces((changed, event) => {
    if (changed !== trace) return;
    strip.update(true);
    setCaption();
    if (event === 'end') stopLive?.();
  });
  document.addEventListener('visibilitychange', visibility);
  resume();
  stopLive = () => {
    pause();
    unsubscribe();
    viewObserver.disconnect();
    document.removeEventListener('visibilitychange', visibility);
    stopLive = null;
  };
}

export function stopTraceProgress() {
  stopLive?.();
}

export function attachTraceSummary(trace, recorded, saved) {
  if (!recorded || !hasPicture(trace)) return;
  const actions = [...document.querySelectorAll('.msg-actions')].filter((node) => node.dataset.traceId === trace.id).at(-1);
  if (!actions || actions.querySelector('.run-summary')) return;
  const failures = failedCount(trace);
  const summary = h(
    'button',
    { type: 'button', class: 'run-summary', 'aria-expanded': 'false' },
    runStrip(trace, { compact: true }),
    h('span', { class: 'sr-only', text: 'Show how this run went: ' }),
    h('span', { text: [duration(trace.ms), actionsText(trace)].filter(Boolean).join(' · ') }),
    failures ? h('span', { class: 'run-failed', text: `· ${failures} failed` }) : null,
  );
  let inline = null;
  const close = () => {
    inline?.remove();
    inline = null;
    summary.setAttribute('aria-expanded', 'false');
    summary.focus();
  };
  summary.addEventListener('click', () => {
    if (inline) return close();
    inline = h('div', { class: 'trace-inline' }, traceBody(trace, { onClose: close }));
    actions.after(inline);
    summary.setAttribute('aria-expanded', 'true');
  });
  actions.append(summary);
  // A cleared or pushed-out trace can no longer be opened, so its summary goes too.
  Promise.resolve(saved).then(() => {
    const off = subscribeKept((ids) => {
      // New chat removes the reply from the page: stop listening.
      if (!summary.isConnected) return off();
      if (ids.includes(trace.id)) return;
      off();
      inline?.remove();
      summary.remove();
    });
  });
}
