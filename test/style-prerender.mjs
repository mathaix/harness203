// Run separately from e2e.mjs. A DevTools session attached by Playwright can
// block prerendering, so launch Chromium directly after seeding a fresh profile.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { stylePrint } from '../src/panel/grants.js';

const profile = mkdtempSync(join(tmpdir(), 'harness203-prerender-'));
const extension = resolve('extension');
const args = [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`];
const ready = Promise.withResolvers();
const result = Promise.withResolvers();
const server = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  if (req.url === '/start') {
    res.end(`<!doctype html>
      <script type="speculationrules">{"prerender":[{"source":"list","urls":["/article"],"eagerness":"immediate"}]}</script>
      <a href="/article">Read</a>
      <script>fetch('/ready').then(() => document.querySelector('a').click())</script>`);
  } else if (req.url === '/ready') {
    await ready.promise;
    res.end();
  } else if (req.url === '/article') {
    res.end(`<!doctype html><body>Article<script>
      const preloaded = document.prerendering;
      function report() {
        const start = performance.now();
        const interval = setInterval(() => {
          const styled = getComputedStyle(document.body).backgroundColor === 'rgb(1, 2, 3)';
          if (!styled && performance.now() - start < 3000) return;
          clearInterval(interval);
          const activated = performance.getEntriesByType('navigation')[0].activationStart > 0;
          fetch('/result?' + new URLSearchParams({ preloaded, activated, styled }));
        }, 50);
      }
      if (preloaded) {
        document.addEventListener('prerenderingchange', report, { once: true });
        addEventListener('load', () => setTimeout(() => fetch('/loaded'), 250));
      } else report();
    </script>`);
  } else {
    if (req.url === '/loaded') ready.resolve();
    if (req.url.startsWith('/result?')) result.resolve(new URL(req.url, 'http://localhost').searchParams);
    res.end();
  }
});

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const hook = { id: 'reader', name: 'Reader', type: 'style', version: 1, events: ['page:load', 'page:navigate'],
    origin, path: '/article', enabled: true, css: 'body { background: rgb(1, 2, 3) !important }' };
  hook.sha256 = await stylePrint(hook);
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, args });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    await worker.evaluate((rule) => chrome.storage.local.set({ styleHooks: [rule] }), hook);
  } finally {
    await context.close();
  }

  const browser = spawn(chromium.executablePath(), ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--user-data-dir=' + profile, ...args, origin + '/start'], { stdio: 'ignore' });
  const exit = once(browser, 'exit');
  const timeout = setTimeout(() => result.reject(new Error('Chromium did not activate a prerendered page in 15 seconds.')), 15000);
  try {
    const report = await result.promise;
    assert.equal(report.get('preloaded'), 'true', 'Chromium must actually prerender the article');
    assert.equal(report.get('activated'), 'true', 'The link must activate that document');
    assert.equal(report.get('styled'), 'true', 'The saved style must apply after activation');
    console.log('PASS  a prerendered article gets its style on activation with no panel open');
  } finally {
    clearTimeout(timeout);
    browser.kill();
    await exit;
  }
} finally {
  server.close();
  server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
