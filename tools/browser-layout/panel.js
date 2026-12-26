import { openVideoGrid } from './grid.js';
import { planViews, tiles } from './plan.js';

const sound = {
  focus: 'Sound follows the view you select.',
  mute: 'All views start muted.',
  mix: 'All views can play sound.',
};

export default async function (args, { approve, signal, incognito, windowId, manageViews }) {
  const plan = planViews(args);
  const { addresses, layout, audio } = plan;
  if (layout === 'video_grid') {
    if (incognito) throw new Error('Video Grid needs a regular Chrome tab. You can use tiled windows in Incognito.');
    const count = plan.copies ?? addresses.length;
    const subject = plan.copies ? count + ' copies of this video' : count + ' videos';
    const providers = [...new Set(plan.sources.map(s => s.provider))];
    const controls = providers.includes('Instagram') ? 'Use Instagram’s own controls for its posts.' : '';
    const shared = providers.filter(p => p !== 'Instagram');
    const timing = plan.delay_seconds ? 'Starts are ' + plan.delay_seconds + ' s apart.' : '';
    const volume = plan.copies && audio === 'focus' ? 'Only the first copy starts with sound.' : sound[audio];
    const playback = shared.length ? [`Use Play all for ${shared.join(' and ')}.`, timing, volume].filter(Boolean).join(' ') : '';
    await approve(`Open ${subject} in one Video Grid tab?`, {
      addresses,
      detail: [`This loads embedded players from ${providers.join(', ')}.`, playback, controls].filter(Boolean).join(' '),
    });
    await openVideoGrid(plan, windowId, signal);
    return {
      summary: `Opened Video Grid with ${subject}`,
      result: ['Opened one Video Grid tab.', playback, controls, 'Player availability and playback are unverified.'].filter(Boolean).join(' '),
    };
  }
  const arrangement = layout === 'grid' ? 'in a grid' : 'with the first one larger';
  await approve(`Open ${addresses.length} windows ${arrangement}?`, { addresses, detail: sound[audio] });

  const bounds = tiles(addresses.length, layout, screen);
  const views = new Map();
  try {
    for (const [i, url] of addresses.entries()) {
      signal?.throwIfAborted();
      // Mute before navigating so a playing page cannot briefly start at full volume.
      const win = await chrome.windows.create({ type: 'popup', url: 'about:blank', focused: true, incognito, ...bounds[i] });
      const id = win.tabs[0].id;
      try {
        if (audio === 'mute' || (audio === 'focus' && i > 0)) await chrome.tabs.update(id, { muted: true });
        signal?.throwIfAborted();
        await chrome.tabs.update(id, { url });
        views.set(id, win.id);
      } catch (error) {
        const tab = await chrome.tabs.get(id).catch(() => null);
        if (tab?.windowId === win.id && tab.url === 'about:blank' && !tab.pendingUrl) await chrome.tabs.remove(id).catch(() => {});
        throw error;
      }
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (!views.size) throw new Error('Chrome could not open the views.');
    return { summary: `Opened ${views.size} of ${addresses.length} views`, result: `Chrome opened only the first ${views.size} views. Do not retry automatically.` };
  } finally {
    if (views.size) await manageViews(views, audio, addresses);
  }
  // Bring the first tile forward after creation, leaving the source window untouched.
  await chrome.windows.update(views.values().next().value, { focused: true }).catch(() => {});
  return {
    summary: `Opened ${views.size} views`,
    result: `Opened ${views.size} windows in order (${layout}). ${sound[audio]} Show views brings them forward. Gather tabs returns them to this window. Page loads and playback are unverified.`,
  };
}
