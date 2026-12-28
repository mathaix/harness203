// Small stdio client for an already installed Chrome DevTools MCP. Only this
// process starts the disposable browser. No discovery of running browsers.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

export async function devtools(folder, run) {
  const child = spawn(process.env.CHROME_DEVTOOLS_MCP || 'chrome-devtools-mcp', [
    '--isolated', '--headless', '--categoryExtensions', '--no-usage-statistics', '--no-performance-crux',
    '--executablePath', chromium.executablePath(), '--viewport=380x800',
    '--chromeArg=--disable-background-networking', '--chromeArg=--disable-sync',
  ], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS: '1', CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: '1' } });
  const send = body => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...body }) + '\n');
  const pending = new Map();
  let serial = 0, failure;
  function stop(error) {
    failure = error;
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }
  child.once('error', stop);
  child.stdin.on('error', stop);
  child.once('exit', () => stop(new Error('DevTools MCP exited')));
  createInterface({ input: child.stdout }).on('line', line => {
    let response;
    try { response = JSON.parse(line); } catch { return; }
    const { method, id, result, error } = response;
    if (method === 'roots/list') {
      send({ id, result: { roots: [{ uri: pathToFileURL(folder).href, name: 'Cloud local' }] } });
      return;
    }
    const task = pending.get(id);
    if (!task) return;
    if (error) task.reject(new Error(error.message));
    else task.resolve(result);
  });
  async function request(method, params) {
    if (failure) throw failure;
    const id = ++serial, task = Promise.withResolvers();
    pending.set(id, task);
    const timeout = setTimeout(() => task.reject(new Error('DevTools timed out: ' + (params.name ?? method))), 30000);
    send({ id, method, params });
    try { return await task.promise; }
    finally { clearTimeout(timeout); pending.delete(id); }
  }
  async function call(name, args = {}) {
    const start = performance.now();
    const { content, isError } = await request('tools/call', { name, arguments: args });
    if (process.env.DEVTOOLS_TIMINGS) console.log(name, Math.round(performance.now() - start), 'ms');
    const text = content.filter(block => block.type === 'text').map(block => block.text).join('\n');
    if (isError) throw new Error(name + ': ' + text.slice(0, 300));
    return { text, image: content.find(block => block.type === 'image') };
  }
  try {
    await request('initialize', { protocolVersion: '2025-06-18', capabilities: { roots: {} },
      clientInfo: { name: 'harness203-local-check', version: '1' } });
    send({ method: 'notifications/initialized' });
    return await run(call);
  } finally {
    child.stdin.end();
    if (child.exitCode === null) setTimeout(() => child.kill(), 3500).unref();
  }
}
