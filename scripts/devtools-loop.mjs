// Exercise only the disposable local build, never the profile used for staging.
import { execFileSync } from 'node:child_process';
import { watch, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { devtools } from './devtools-session.mjs';

const started = performance.now();
const folder = resolve('dist/chrome/cloud-local');
const output = resolve('dist/devtools');
const watching = process.argv.includes('--watch');
const pointer = process.argv.includes('--pointer');
const focus = process.argv.find(arg => arg.startsWith('--screen='))?.slice(9);
if (focus && !['terms', 'model', 'account', 'preview'].includes(focus)) throw new Error('Unknown --screen');
const width = Number(process.argv.find(arg => arg.startsWith('--width='))?.slice(8) ?? 380);
if (!Number.isInteger(width) || width < 280 || width > 1280) throw new Error('Choose a width between 280 and 1280');
const colorScheme = process.argv.includes('--dark') ? 'dark' : 'light';
const build = () => execFileSync(process.execPath, ['build.mjs', '--cloud-local'], { stdio: 'inherit' });
mkdirSync(output, { recursive: true });
build();

await devtools(folder, async call => {
  const installed = await call('install_extension', { path: folder });
  const id = installed.text.match(/\b[a-p]{32}\b/)?.[0];
  if (!id) throw new Error('DevTools did not return the installed extension ID');
  const url = 'chrome-extension://' + id + '/panel.html';
  let previous;
  async function capture(since, reload = false) {
    if (previous) {
      await call('close_page', { pageId: previous });
      previous = null;
    }
    if (reload) await call('reload_extension', { id });
    const pages = (await call('new_page', { url })).text.split('\n');
    const pageId = Number(pages.find(line => line.includes(url))?.match(/^(\d+):/)?.[1]);
    if (!pageId) throw new Error('DevTools could not open the extension panel');
    previous = pageId;
    const panel = (name, args) => call(name, { pageId, ...args });
    await panel('emulate', { viewport: width + 'x800x1', colorScheme });
    const wait = async (...text) => (await panel('wait_for', { text, timeout: 6000 })).text;
    const captureScreen = async name => {
      if (focus && focus !== name) return;
      await panel('evaluate_script', {
        waitForStableDom: false,
        function: `async () => {
          await document.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          if (document.documentElement.scrollWidth > innerWidth) throw new Error('Panel overflows horizontally');
        }`,
      });
      const { image } = await panel('take_screenshot', { format: 'png' });
      if (image?.mimeType !== 'image/png') throw new Error('No PNG for ' + name);
      const png = Buffer.from(image.data, 'base64');
      if (png.readUInt32BE(16) !== width) throw new Error('Chrome did not apply the requested panel width');
      writeFileSync(resolve(output, name + '.png'), png);
    };
    async function click(snapshot, label) {
      const row = snapshot.split('\n').find(line => line.includes('button "' + label + '"'));
      const uid = row?.match(/uid=(\S+)/)?.[1];
      if (!uid) throw new Error('Missing panel button: ' + label);
      if (pointer) return panel('click', { uid });
      // These local controls never navigate. Wait for the exact next screen
      // below instead of waiting for the whole browser to settle on every click.
      await panel('evaluate_script', {
        args: [uid], waitForStableDom: false,
        function: `button => {
          if (location.protocol !== 'chrome-extension:' || location.pathname !== '/panel.html' ||
              !['terms-accept', 'nav-account', 'cloud-preview'].includes(button.id) ||
              !button.checkVisibility() || button.disabled) throw new Error('Unexpected panel control');
          button.click();
        }`,
      });
    }
    const errors = [];
    try {
      let snapshot = await wait('Welcome to Harness203', 'Connect with OpenRouter');
      if (snapshot.includes('button "I agree & continue"')) {
        await captureScreen('terms');
        if (focus !== 'terms') {
          await click(snapshot, 'I agree & continue');
          snapshot = await wait('Connect with OpenRouter');
        }
      }
      if (focus !== 'terms') await captureScreen('model');
      if (!focus || focus === 'account' || focus === 'preview') {
        await click(snapshot, 'Account');
        snapshot = await wait('Continue with Google');
        await captureScreen('account');
      }
      if (!focus || focus === 'preview') {
        await click(snapshot, 'Preview your workspace');
        await wait('Kyoto stays');
        await captureScreen('preview');
      }
    } finally {
      const worker = pages.findLast(line => line.includes(id + '/background.js'))?.match(/^sw-\d+/)?.[0];
      if (!worker) throw new Error('No extension service worker found');
      for (const target of [{}, { serviceWorkerId: worker }]) {
        const { text } = await panel('list_console_messages', { types: ['error'], ...target });
        // Report locations and error classes, never console payloads.
        for (const line of text.split('\n').filter(row => row.includes('[error]'))) {
          const type = line.match(/\b\w*Error\b/)?.[0] ?? 'console.error';
          errors.push((target.serviceWorkerId ? 'worker' : 'panel') + ': ' + type);
        }
      }
      writeFileSync(resolve(output, 'errors.json'), JSON.stringify(errors, null, 2));
      if (errors.length) throw new Error(errors.join('\n'));
    }
    console.log('DevTools checked Cloud local in ' + Math.round(performance.now() - since) + ' ms. Results in ' + output);
  }

  await capture(started);
  if (!watching) return;
  // Batch rapid saves and reload only when the entire build has succeeded.
  let timer, running = false, dirty = false;
  async function rebuild() {
    if (running) { dirty = true; return; }
    running = true;
    do {
      dirty = false;
      try { const since = performance.now(); build(); await capture(since, true); }
      catch (error) { console.error(error.message); }
    } while (dirty);
    running = false;
  }
  const watchers = ['src', 'tools', 'skills', 'static', 'build.mjs'].map(path =>
    watch(path, { recursive: path !== 'build.mjs' }, (_, file) => {
      if (path === 'src' && /^generated[\\/]/.test(file ?? '')) return;
      clearTimeout(timer);
      timer = setTimeout(rebuild, 300);
    }));
  await new Promise(done => {
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  clearTimeout(timer);
  for (const watcher of watchers) watcher.close();
});
