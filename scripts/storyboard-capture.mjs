// Takes the storyboard's pictures from the built extension playing the real
// films in a visible Chromium. Each picture is saved only after the grid is
// in the state its scene describes. Run `npm run build` first, then
// `node scripts/storyboard-capture.mjs` on a machine with a display.
import { chromium } from 'playwright';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planViews } from '../tools/browser-layout/plan.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = path.join(root, 'docs/showcase/video-grid-story');
const story = JSON.parse(readFileSync(path.join(home, 'story.json'), 'utf8'));
const record = path.join(home, 'shots', 'captured.json');
// Name visits on the command line to retake only those. The others keep their pictures.
const wanted = process.argv.slice(2);
const captured = wanted.length && existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {};

// One short visit to the grid. Some networks stop embedded playback after
// about forty seconds, so a visit that runs long fails instead of saving
// pictures of stopped players.
async function visit(name, steps) {
  if (wanted.length && !wanted.includes(name)) return;
  const ext = path.join(root, 'extension');
  const context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'story-')), {
    headless: false, channel: 'chromium', viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--window-size=1440,990'],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    // The grid tab takes its plan from the page that opened it. In the
    // product that page is Chat, after the person presses Allow.
    const opener = await context.newPage();
    await opener.goto(`chrome-extension://${id}/table.html`).catch(() => {});
    const plan = planViews({ layout: 'video_grid', urls: story.films.map(film => 'https://www.youtube.com/watch?v=' + film.id),
      labels: story.films.map(film => film.name) });
    const opened = opener.evaluate(plan => new Promise((resolve, reject) => {
      const channel = new BroadcastChannel('videos-story');
      setTimeout(() => reject(new Error('The grid did not open.')), 20000);
      channel.onmessage = ({ data }) => {
        if (data === 'ready') channel.postMessage(plan);
        else if (data?.opened) resolve();
        else if (data === 'failed') reject(new Error('The grid refused the plan.'));
      };
    }), plan);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/video-grid.html#story`);
    await opened;
    await page.bringToFront();
    const tile = n => `main > article:nth-child(${n})`;
    const number = name => story.films.findIndex(film => film.name === name) + 1;
    const press = async selector => {
      const box = await page.locator(selector).first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
      await page.mouse.down();
      await page.mouse.up();
    };
    const settle = () => page.waitForFunction(() =>
      !document.querySelector('main').getAnimations({ subtree: true }).some(glide => glide.id === 'glide'));
    let began;
    const grid = {
      page, press, settle,
      aside: () => page.mouse.move(330, 30, { steps: 5 }),
      // A player shows its own controls for about three seconds after the pointer leaves it.
      rest: () => page.waitForTimeout(3300),
      preset: name => press(`#presets button:text-is("${name}")`),
      // A film's own YouTube frame, for the controls the player itself draws.
      player: async name => (await page.locator(tile(number(name)) + ' iframe').elementHandle()).contentFrame(),
      async pressAt(box, across = .5) {
        await page.mouse.move(box.x + box.width * across, box.y + box.height / 2, { steps: 4 });
        await page.mouse.down();
        await page.mouse.up();
      },
      // Rest the pointer on a film's title bar, where its star appears.
      async reach(name) {
        const box = await page.locator(tile(number(name))).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
        const bar = await page.locator(tile(number(name)) + ' footer').boundingBox();
        await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2, { steps: 5 });
        await page.waitForTimeout(350);
      },
      async star(name) {
        await grid.reach(name);
        await press(tile(number(name)) + ' .feature');
        await settle();
      },
      async shot(name, expected) {
        // What the grid itself says, and what each player says from inside its own frame.
        const seen = await page.evaluate(() => ({
          layout: document.querySelector('#presets [aria-pressed=true]')?.textContent ?? '',
          featured: [...document.querySelectorAll('.feature')].findIndex(star => star.getAttribute('aria-pressed') === 'true') + 1,
          sound: document.querySelector('#audio').selectedOptions[0]?.textContent,
          status: document.querySelector('#status').textContent,
          arrange: !document.querySelector('#stage').hidden, mixer: !document.querySelector('#mixer').hidden,
          cinema: document.body.classList.contains('cinema'), toolbar: !document.querySelector('header').hidden,
          // The one-based tile whose player fills the screen by its own full-screen button.
          alone: [...document.querySelectorAll('main > article')].indexOf(document.fullscreenElement?.closest('article')) + 1,
        }));
        seen.alone = seen.alone ? story.films[seen.alone - 1].name : '';
        seen.featured = seen.featured ? story.films[seen.featured - 1].name : '';
        seen.heard = [];
        let playing = 0;
        for (const [i, handle] of (await page.locator('main > article iframe').elementHandles()).entries()) {
          const video = await (await handle.contentFrame()).evaluate(() => {
            const video = document.querySelector('video');
            return { playing: !!video && !video.paused && video.readyState >= 3, muted: video?.muted, at: Math.round(video?.currentTime ?? -1) };
          });
          if (story.films[i].name === seen.alone) seen.at = video.at;
          playing += video.playing;
          if (!video.muted) seen.heard.push(story.films[i].name);
        }
        seen.seconds = Math.round((Date.now() - began) / 1000);
        const want = { status: '5 of 5 playing', ...expected };
        for (const [key, value] of Object.entries(want)) {
          if (JSON.stringify(seen[key]) !== JSON.stringify(value)) throw new Error(`${name}: ${key} is ${JSON.stringify(seen[key])}, not ${JSON.stringify(value)}`);
        }
        if (playing !== story.films.length) throw new Error(`${name}: only ${playing} players are showing moving pictures`);
        if (seen.seconds > 32) throw new Error(`${name}: the visit ran ${seen.seconds} s, too long to trust playback`);
        await page.screenshot({ path: path.join(home, 'shots', name + '.jpg'), type: 'jpeg', quality: 86 });
        captured[name] = seen;
        console.log(name, JSON.stringify(seen));
      },
    };
    await page.waitForFunction(() => ![...document.querySelectorAll('main > article .state')].some(state => state.textContent.includes('Loading')), null, { timeout: 30000 });
    await press('#play');
    began = Date.now();
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('5 of 5 playing'), null, { timeout: 30000 });
    await page.waitForTimeout(3000);
    await steps(grid);
  } finally {
    await context.close();
  }
}

// Scenes one to five: from five equal tiles to the wrong turn and back.
await visit('choosing', async grid => {
  await grid.aside();
  await grid.shot('01-five-films', { layout: 'Grid', arrange: false, featured: '', sound: 'Big Buck Bunny', heard: ['Big Buck Bunny'] });
  await grid.press('#stage-toggle');
  await grid.reach('Sprite Fright');
  await grid.shot('02-arrange-and-star', { layout: 'Grid', arrange: true, featured: '', sound: 'Big Buck Bunny' });
  await grid.star('Sprite Fright');
  await grid.aside();
  await grid.rest();
  await grid.shot('03-sprite-fright-featured', { layout: 'Center', featured: 'Sprite Fright', sound: 'Sprite Fright', heard: ['Sprite Fright'] });
  await grid.star('Coffee Run');
  await grid.aside();
  await grid.rest();
  await grid.shot('04-coffee-run-featured', { layout: 'Center', featured: 'Coffee Run', sound: 'Coffee Run', heard: ['Coffee Run'] });
  await grid.preset('Scatter');
  await grid.settle();
  await grid.aside();
  await grid.rest();
  await grid.shot('05-scatter', { layout: 'Scatter', featured: '', sound: 'Coffee Run' });
  await grid.press('#undo-layout');
  await grid.settle();
  await grid.aside();
  await grid.page.waitForTimeout(900);
  await grid.shot('05-undo', { layout: 'Center', featured: 'Coffee Run', sound: 'Coffee Run', heard: ['Coffee Run'] });
});

// Scenes six to eight: the sound test, the decision and the clean screen.
await visit('deciding', async grid => {
  await grid.press('#stage-toggle');
  await grid.star('Coffee Run');
  await grid.press('#mixer-toggle');
  await grid.press('#channels .channel:nth-child(2) button:text-is("Solo")');
  await grid.aside();
  await grid.rest();
  await grid.shot('06-mixer-solo', { layout: 'Center', featured: 'Coffee Run', mixer: true, sound: 'Sprite Fright', heard: ['Sprite Fright'] });
  await grid.press('#mixer-toggle');
  await grid.star('Sprite Fright');
  await grid.preset('Orbit');
  await grid.settle();
  await grid.aside();
  await grid.page.waitForTimeout(3600);
  await grid.shot('07-orbit', { layout: 'Orbit', featured: 'Sprite Fright', mixer: false, sound: 'Sprite Fright', heard: ['Sprite Fright'] });
  await grid.press('#stage-toggle');
  await grid.press('#cinema');
  // Go round the edge so the pointer never crosses a player.
  await grid.page.mouse.move(4, 40, { steps: 8 });
  await grid.page.mouse.move(4, 896, { steps: 8 });
  await grid.page.waitForTimeout(3600);
  await grid.shot('08-cinema', { layout: 'Orbit', featured: 'Sprite Fright', cinema: true, toolbar: false, arrange: false, sound: 'Sprite Fright', heard: ['Sprite Fright'] });
});

// Scene nine: from the holding view to the chosen film alone.
await visit('screening', async grid => {
  const { page } = grid;
  await grid.press('#stage-toggle');
  await grid.star('Sprite Fright');
  await grid.preset('Orbit');
  await grid.settle();
  await grid.press('#stage-toggle');
  await grid.press('#cinema');
  // The featured film holds still in the middle. Its player shows its controls under the pointer.
  const middle = await page.locator('main > article:nth-child(2) iframe').boundingBox();
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2, { steps: 6 });
  await page.waitForTimeout(700);
  const player = await grid.player('Sprite Fright');
  await grid.pressAt(await player.locator('button[aria-label="Enter full screen"]').boundingBox());
  await page.waitForFunction(() => document.fullscreenElement?.tagName === 'IFRAME');
  await page.waitForTimeout(500);
  await grid.pressAt(await player.locator('[role=slider]').first().boundingBox(), .001);
  await page.mouse.move(720, 450, { steps: 4 });
  // The film fades in from black, so wait for its first picture.
  await page.waitForTimeout(8500);
  await grid.shot('09-sprite-fright-alone', { layout: 'Orbit', featured: 'Sprite Fright', cinema: true, alone: 'Sprite Fright', sound: 'Sprite Fright', heard: ['Sprite Fright'] });
  if (!(captured['09-sprite-fright-alone'].at <= 12)) throw new Error('The film did not go back to its start.');
  // The same button brings the grid back.
  await page.mouse.move(720, 460, { steps: 3 });
  await page.waitForTimeout(500);
  await grid.pressAt(await player.locator('button[aria-label="Exit full screen"]').boundingBox());
  await page.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
  console.log('The full-screen button pressed again returned to the grid.');
});

writeFileSync(record, JSON.stringify(captured, null, 2) + '\n');
console.log('Saved ' + Object.keys(captured).length + ' pictures to ' + path.join(home, 'shots'));
