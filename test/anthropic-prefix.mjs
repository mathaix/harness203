// Newer Claude models refuse a request when the instructions, tools or messages
// before their saved thinking have changed. This stand-in applies that rule to
// the real panel. Run after a build: node test/anthropic-prefix.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFakeServer } from './fake-server.mjs';

const ext = process.argv[2] ?? fileURLToPath(new URL('../extension', import.meta.url));
const bare = (value) => JSON.stringify(value, (key, v) => (key === 'cache_control' ? undefined : v));

// What a thinking block is tied to: everything sent before it, and the thinking block before it.
const sign = (body, before, previous) => createHash('sha256').update(bare([body.system, body.tools, before, previous])).digest('hex');

// The first thinking block that no longer matches what it was written after, if any.
function mismatch(body) {
  const before = [];
  let previous = '';
  for (const [i, m] of body.messages.entries()) {
    const content = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content;
    const kept = [];
    for (const [j, block] of content.entries()) {
      if (block.type !== 'thinking') { kept.push(block); continue; }
      if (block.signature !== sign(body, before, previous)) return `messages.${i}.content.${j}`;
      previous = block.signature;
    }
    before.push({ role: m.role, content: kept });
  }
  body.next = sign(body, before, previous);
}

function reply(body, blocks) {
  const event = (data) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
  const all = [{ type: 'thinking' }, ...blocks];
  return event({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    + all.map((b, index) => {
      const [start, delta] = b.type === 'thinking' ? [{ type: 'thinking', thinking: '', signature: '' }, { type: 'signature_delta', signature: body.next }]
        : b.type === 'text' ? [{ type: 'text', text: '' }, { type: 'text_delta', text: b.text }]
          : [{ type: 'tool_use', id: b.id, name: b.name, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(b.input) }];
      return event({ type: 'content_block_start', index, content_block: start }) + event({ type: 'content_block_delta', index, delta }) + event({ type: 'content_block_stop', index });
    }).join('')
    + event({ type: 'message_delta', delta: { stop_reason: blocks.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 5 } })
    + event({ type: 'message_stop' });
}

const fake = await startFakeServer();
const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext] });
try {
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const site = await ctx.newPage();
  await site.goto(fake.origin + '/fixture.html');
  const profile = { id: 'test', name: 'Test', api: 'anthropic-messages', baseUrl: 'https://api.anthropic.com', modelId: 'claude-sonnet-5-6', apiKey: 'offline-test' };
  await worker.evaluate((p) => chrome.storage.local.set({ profiles: [p], activeProfileId: p.id, settings: { termsAccepted: '2026-01-01', memory: true } }), profile);
  // A saved note joins only the question being asked, so it changes what comes before later ones.
  const note = 'The feed loads more as it scrolls.';
  const setNotes = (list) => worker.evaluate(([origin, list]) => chrome.storage.local.set({ memory: { everywhere: [], sites: { [origin]: list } } }), [fake.origin, list]);
  const notesIn = (body) => bare(body.messages).split(note).length - 1;
  await setNotes([{ id: 'n1', text: note, at: 1 }]);
  const tab = await worker.evaluate(async (origin) => (await chrome.tabs.query({ url: origin + '/*' }))[0].id, fake.origin);
  const ui = await ctx.newPage();
  ui.setDefaultTimeout(15000);
  const requests = [];
  const refused = [];
  let answers = 0;
  let step = 0;
  let timedOut;
  await ui.route('https://api.anthropic.com/v1/messages*', (r) => {
    const body = r.request().postDataJSON();
    if (!timedOut) {
      timedOut = body;
      return r.fulfill({ status: 408, headers: { 'retry-after-ms': '1' }, json: { error: { message: 'temporary timeout' } } });
    }
    requests.push(body);
    const bad = mismatch(body);
    if (bad) {
      refused.push(bad);
      return r.fulfill({ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: `${bad}: thinking block is bound to a different conversation` } } });
    }
    const call = (name, input) => [{ type: 'tool_use', id: `toolu_${requests.length}`, name, input }];
    const said = bare(body.messages.findLast((m) => m.role === 'user' && bare(m.content).includes('[Page]')));
    const blocks = (said.includes('Video Grid without the skill') ? [
      call('video_scene', { urls: ['https://youtu.be/testVideo01'], copies: 2,
        arrangement: { tracks: [{ frames: [{ at: 0 }] }] } }),
    ] : said.includes('Use Video Workspace') || said.includes('Mix two nature videos') ? [
      call('use_skill', { name: 'video-workspace' }),
      call('video_scene', { urls: ['https://youtu.be/testVideo01'], copies: 2,
        playback: { audio: 'mix', volumes: [100, 0], keyframes: [{ at: 6, volumes: [0, 100] }] } }),
    ] : said.includes('Open a test grid') ? [
      call('browser_layout', { layout: 'video_grid', urls: ['https://youtu.be/testVideo01'], copies: 3 }),
    ] : said.includes('Inspect my grid') ? [
      call('use_skill', { name: 'video-workspace' }),
      call('canvas_inspect', {}),
    ] : said.includes('Just say hello') ? [] : [
      call('read_text', { root: '#feed' }),
      call('extract', { rows: '#feed li', fields: { item: '' } }),
      call('query_data', { id: 't1', op: 'count' }),
    ])[step++] ?? [{ type: 'text', text: `Answer ${++answers}.` }];
    if (blocks[0].type === 'text') step = 0;
    return r.fulfill({ contentType: 'text/event-stream', body: reply(body, blocks) });
  });
  await ui.goto('chrome-extension://' + new URL(worker.url()).host + '/panel.html?tab=' + tab);
  await ui.waitForSelector('#chat-view');
  const ask = async (text, n) => {
    await ui.fill('#input', text);
    await ui.press('#input', 'Enter');
    await Promise.race([ui.getByText(`Answer ${n}.`, { exact: true }).waitFor(), ui.locator('#messages .error').first().waitFor()]).catch(() => {});
    assert.deepEqual(refused, [], `question ${n} was refused: ${await ui.innerText('#messages')}`);
    assert.equal(answers, n);
    await ui.waitForFunction(() => !document.querySelector('#stop:not([hidden])'));
  };
  const names = (body) => body.tools.map((t) => t.name).sort().join();

  // Nothing is read here, so no earlier look is trimmed before the next question.
  await ask('Just say hello.', 1);
  assert.deepEqual(bare(requests[0].messages), bare(timedOut.messages), 'retry the same turn after a transient 408');
  const first = names(requests[0]);
  // A video on the page brings its own tools.
  await site.evaluate(() => { const v = document.createElement('video'); v.style.cssText = 'display:block;width:400px;height:300px'; document.body.prepend(v); });
  const from = requests.length;
  await ask('What questions would a first-time customer have?', 2);
  assert.notEqual(names(requests.at(-1)), first, 'the page now offers other tools');
  console.log('ok - a question is answered after the page brings other tools');
  assert.equal(requests.length - from, 4, 'three tool calls and an answer');
  assert.equal(new Set(requests.slice(from).map((b) => bare(b.tools))).size, 1, 'the tools stay the same while one question is answered');
  console.log('ok - a question that reads the page and builds a table is answered');
  await ask('And a returning customer?', 3);
  console.log('ok - a third question is answered after earlier looks are trimmed');
  assert.ok(requests.every((b) => notesIn(b) === 1), 'every request carries the saved note once');
  await setNotes([]);
  await ask('And someone in a hurry?', 4);
  assert.equal(notesIn(requests.at(-1)), 0, 'a removed note is gone from the next request');
  console.log('ok - saved notes come and go without a refusal');

  // A signed first response can prevent adding tools after use_skill.
  // Exercise the next turn on the same chat, not an explicitly picked skill.
  await ctx.route('https://www.youtube.com/**', r => r.fulfill({ contentType: 'text/html', body: '<title>Local player</title>' }));
  assert.ok(!names(requests.at(-1)).includes('canvas_'));
  const opening = ask('Open a test grid.', 5);
  await ui.click('.approval .allow');
  await opening;
  const start = requests.length;
  const inspect = ask('Inspect my grid.', 6);
  await ui.click('.approval .allow');
  await inspect;
  assert.equal(requests.length - start, 3);
  assert.equal(new Set(requests.slice(start).map(b => bare(b.tools))).size, 1);
  for (const name of ['canvas_inspect', 'canvas_patch', 'canvas_undo']) assert.ok(names(requests[start]).includes(name));
  assert.match(bare(requests.at(-1).messages.at(-1)), /Canvas [0-9]+×[0-9]+/);
  console.log('ok - an open canvas can be inspected without changing the tools during signed reasoning');
  await ctx.pages().find(p => p.url().includes('video-grid.html')).close();
  await setNotes([{ id: 'n2', text: 'Crossfade two videos in Video Grid.', at: 2 }]);
  await ask('Just say hello.', 7);
  assert.match(bare(requests.at(-1).messages.at(-1)), /Crossfade two videos/);
  await setNotes([]);
  assert.doesNotMatch(names(requests.at(-1)), /canvas_|video_scene/);
  async function openScene(text, n) {
    const start = requests.length;
    const scene = ask(text, n);
    await ui.click('.approval .allow');
    if (names(requests[start]).includes('video_scene')) {
      await ui.waitForSelector('.approval .view-plan');
      await ui.click('.approval .allow');
    }
    await scene;
    assert.match(names(requests[start]), /video_scene/, 'the first signed request needs the scene tool');
    assert.doesNotMatch(names(requests[start]), /canvas_/);
    assert.equal(new Set(requests.slice(start).map(b => bare(b.tools))).size, 1);
    assert.match(bare(requests.at(-1).messages.at(-1)), /Opened one Video Grid/);
    return requests[start];
  }
  const mix = await openScene('Mix two nature videos side by side. Fade between the players over six seconds.', 8);
  assert.match(bare(mix.messages.at(-1)), /call use_skill with name video-workspace first/);
  console.log('ok - a plain video mixing request can load the skill and open a scene after both approvals');
  await ctx.pages().find(p => p.url().includes('video-grid.html')).close();
  await ask('Just say hello.', 9);
  assert.doesNotMatch(names(requests.at(-1)), /video_scene/);
  await openScene('Use Video Workspace to crossfade two videos.', 10);
  console.log('ok - a named workspace can open a scene with signed reasoning after skill and grid approval');
  await ask('Try Video Grid without the skill.', 11);
  assert.match(bare(requests.at(-1).messages.at(-1)), /Load the built-in video-workspace skill first/);
  assert.equal(ctx.pages().filter(p => p.url().includes('video-grid.html')).length, 1);
  console.log('ok - predeclaring the scene tool does not grant it or carry approval across turns');
} finally {
  await ctx.close();
  await fake.close();
}
