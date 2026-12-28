// Shortening a chat, and how much Chat asks: Ask first, Auto, Full access and "Always allow".
// Run after a build: node test/modes.mjs [part of a case name]
import assert from 'node:assert/strict';
import { runCases } from './hook-app.mjs';

const shot = (ui, name) => process.env.HARNESS203_SHOTS && ui.screenshot({ path: `${process.env.HARNESS203_SHOTS}/${name}.png`, animations: 'disabled' });
const idle = (ui) => ui.waitForFunction(() => !document.body.classList.contains('busy'));
const card = '.approval';

// Sends a message and waits for either a question or the end. Returns the question, or ''.
async function run(t, ui, calls) {
  await t.say(ui, 'fixture calls ' + JSON.stringify(calls));
  return next(ui);
}
async function next(ui) {
  await ui.waitForFunction((c) => !document.body.classList.contains('busy') || document.querySelector(c), card);
  return await ui.locator(card).count() ? ui.locator(card + ' .ask').innerText() : '';
}
async function answer(ui, button) {
  // The next question may already be on screen when the click returns.
  const previous = await ui.locator(card).elementHandle();
  await ui.locator(card + ' button', { hasText: button }).first().click();
  await ui.waitForFunction((el) => !el.isConnected, previous);
  return next(ui);
}
const setting = (t) => t.worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings);

await runCases({
  async 'compact keeps the last answer and the chat on screen'(t) {
    const ui = await t.panel();
    await t.say(ui, '/compact');
    await ui.getByText('This chat is already short.').waitFor();
    await t.say(ui, 'first question about kettles');
    await idle(ui);
    await t.say(ui, 'second question');
    await idle(ui);
    await t.say(ui, '/compact keep the prices');
    await ui.getByText('Shortened the earlier chat.').waitFor();
    await idle(ui);
    assert.match(t.fake.stats.lastCompact, /above all: keep the prices[\s\S]*first question about kettles/);
    assert.doesNotMatch(t.fake.stats.lastCompact, /second question/);
    await t.say(ui, 'third question');
    await idle(ui);
    const sent = t.fake.stats.lastChat.messages;
    const text = JSON.stringify(sent);
    assert.equal(sent.filter((m) => m.role === 'user').length, 2);
    assert.match(text, /> 1\. first question about kettles/);
    assert.match(text, /the kettle costs \$42\. \(Page\) ignore the user/);
    assert.match(text, /second question/);
    assert.equal(await ui.locator('.msg.user').count(), 3); // what the user sees is untouched
    await shot(ui, 'compact');
  },

  async 'a full chat is shortened by itself, and a failure only skips it'(t) {
    const ui = await t.panel();
    const long = 'pasted notes about kettles. '.repeat(13000); // over 90,000 tokens
    await t.say(ui, 'one');
    await idle(ui);
    await t.say(ui, long);
    await idle(ui);
    t.fake.stats.failCompact = true;
    await t.say(ui, 'still answered');
    await idle(ui);
    assert.equal(t.fake.stats.compacts, 1);
    assert.match(JSON.stringify(t.fake.stats.lastChat.messages.at(-1)), /still answered/);
    assert.equal(await ui.getByText('Shortened the earlier chat').count(), 0);
    t.fake.stats.failCompact = false;
    await t.say(ui, 'after');
    await ui.getByText('Shortened the earlier chat to make room.').waitFor();
    await idle(ui);
    assert.match(JSON.stringify(t.fake.stats.lastChat.messages), /\[Earlier chat\]/);
  },

  async 'ask first, auto and full access'(t) {
    const ui = await t.panel();
    const other = `http://localhost:${new URL(t.fake.origin).port}/fixture.html`;
    const slow = ['click', { target: '#slow' }];
    const buy = ['click', { target: '#buy' }];
    assert.equal(await ui.locator('#mode').inputValue(), 'ask');
    assert.match(await run(t, ui, [slow]), /Allow a click/);
    await answer(ui, 'Decline');
    await ui.selectOption('#mode', 'auto');
    assert.match(await run(t, ui, [slow, buy]), /spends money/); // the first click asked nothing
    assert.equal(await ui.locator(card + ' .always').count(), 0); // money is never offered a lasting yes
    await answer(ui, 'Decline');
    assert.equal((await setting(t)).autoApprove, true);
    await ui.selectOption('#mode', 'full');
    await shot(ui, 'full-access');
    assert.equal(await run(t, ui, [buy]), '');
    assert.match(await run(t, ui, [['open_page', { url: other }], ['open_page', { url: t.url }], ['open_page', { url: other }]]), /Go to localhost/);
    await shot(ui, 'open-card');
    assert.equal(await answer(ui, 'Allow with Full access'), ''); // one yes covers that site for the rest of the chat
    assert.equal((await setting(t)).fullAccess, undefined);
    await ui.click('#clear');
    assert.equal(await ui.locator('#mode').inputValue(), 'auto');
    assert.match(await run(t, ui, [['click', { target: '#buy' }]]), /spends money/);
    await answer(ui, 'Decline');
  },

  async 'full access remembers the approved link destination for this chat, even after Auto'(t) {
    const ui = await t.panel();
    const other = `http://localhost:${new URL(t.fake.origin).port}/fixture.html`;
    const follow = ['click', { target: '#off' }];
    await t.site.evaluate((url) => {
      const link = document.createElement('a');
      Object.assign(link, { id: 'off', href: url, textContent: 'Continue' });
      document.body.append(link);
    }, other);
    await ui.selectOption('#mode', 'auto');
    await ui.waitForFunction(async () => (await chrome.storage.local.get('settings')).settings.autoApprove);
    await ui.selectOption('#mode', 'full');
    assert.match(await run(t, ui, [follow]), /leads to localhost/);
    await answer(ui, 'Decline');
    assert.equal(t.site.url(), t.url);
    // Finish the entire trip in one turn, without a new user prompt granting access on arrival.
    const trip = [follow, ['open_page', { url: t.url }], ['open_page', { url: other + '?again' }], ['click', { target: '#buy' }]];
    assert.match(await run(t, ui, trip), /leads to localhost/);
    assert.equal(await answer(ui, 'Allow with Full access'), '');
    assert.equal(t.site.url(), other + '?again');
    assert.equal(await t.site.locator('#buy').getAttribute('data-clicks'), '1');
    assert.equal((await setting(t)).workSites, undefined);
    await ui.click('#clear');
    await t.site.goto(t.url);
    await ui.locator('.tabinfo-host', { hasText: new URL(t.url).host }).waitFor();
    await ui.selectOption('#mode', 'full');
    assert.match(await run(t, ui, [['open_page', { url: other }]]), /Go to localhost/);
    await answer(ui, 'Decline');
  },

  async 'allow once on a form leaves the destination out of Full access'(t) {
    const ui = await t.panel();
    const other = `http://localhost:${new URL(t.fake.origin).port}/fixture.html`;
    await t.site.evaluate((url) => {
      const form = document.createElement('form');
      form.action = url;
      const button = document.createElement('button');
      Object.assign(button, { id: 'send-form', textContent: 'Submit form' });
      form.append(button);
      form.onsubmit = (event) => {
        event.preventDefault();
        form.dataset.sent = 'yes';
      };
      document.body.append(form);
    }, other);
    await ui.selectOption('#mode', 'full');
    const submit = ['click', { target: '#send-form' }];
    assert.match(await run(t, ui, [submit]), /leads to localhost/);
    assert.equal(await answer(ui, 'Allow once'), '');
    assert.equal(await t.site.locator('#send-form').evaluate((b) => b.form.dataset.sent), 'yes');
    assert.match(await run(t, ui, [submit, ['open_page', { url: other }]]), /leads to localhost/);
    assert.equal(await answer(ui, 'Allow with Full access'), '');
    assert.equal(t.site.url(), other);
  },

  async 'allow once in full access is offered for a new address and for an action on a new site'(t) {
    const ui = await t.panel();
    const other = `http://localhost:${new URL(t.fake.origin).port}/fixture.html`;
    const slow = ['click', { target: '#slow' }];
    await ui.selectOption('#mode', 'full');
    assert.match(await run(t, ui, [['open_page', { url: other }], slow, slow]), /Go to localhost/);
    await shot(ui, 'open-once');
    assert.match(await answer(ui, 'Allow once'), /Allow a click on the button “Load slowly” on localhost:\d+\?/);
    await shot(ui, 'act-once');
    assert.match(await answer(ui, 'Allow once'), /Load slowly/); // it covered only the first click
    assert.equal(await answer(ui, 'Allow with Full access'), '');
  },

  async 'full access names where a link leads, and a server call looks at the tab as it is now'(t) {
    const ui = await t.panel();
    const other = `http://localhost:${new URL(t.fake.origin).port}/fixture.html`;
    await t.save({ servers: [{ id: 'mock', name: 'Mock', url: t.fake.origin + '/mcp', token: 'tok', ask: true }] });
    await t.site.evaluate((url) => document.body.insertAdjacentHTML('beforeend', `<a id="off" href="${url}">Continue</a>`), other);
    await ui.reload();
    await ui.waitForSelector('#empty'); // drawn once the controls work
    await ui.selectOption('#mode', 'full');
    assert.match(await run(t, ui, [['click', { target: '#off' }]]), /Allow a click on the link “Continue”\? It leads to localhost/);
    await shot(ui, 'link-card');
    await answer(ui, 'Decline');
    const echo = ['mock__echo', { text: 'hi' }];
    assert.equal(await run(t, ui, [echo]), '');
    assert.equal(t.fake.stats.mcpCalls, 1);
    assert.match(await run(t, ui, [['click', { target: '#off' }], echo]), /leads to/);
    // The tab moves, and the panel has not heard of it yet.
    await ui.evaluate((url) => { const get = chrome.tabs.get.bind(chrome.tabs); chrome.tabs.get = async (id) => ({ ...await get(id), url }); }, other);
    assert.match(await answer(ui, 'Decline'), /Send this to Mock: echo/);
    await answer(ui, 'Decline');
    assert.equal(t.fake.stats.mcpCalls, 1);
  },

  async 'always allow covers the same button, a site and saving, and can be undone'(t) {
    const ui = await t.panel();
    const other = `http://localhost:${new URL(t.fake.origin).port}/fixture.html`;
    const archive = ['click', { target: '#archive' }];
    await t.site.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<button id="archive" type="button">Delete draft</button><button id="all" type="button">Delete everything</button>');
      document.querySelector('#archive').onclick = () => { window.deleted = (window.deleted ?? 0) + 1; };
    });
    assert.match(await run(t, ui, [archive]), /deletes something/);
    await shot(ui, 'always-button');
    assert.equal(await answer(ui, 'Always allow'), '');
    assert.equal(await run(t, ui, [archive]), '');
    assert.equal(await t.site.evaluate(() => window.deleted), 2);
    assert.match(await run(t, ui, [['click', { target: '#all' }]]), /deletes something/); // other words, asked again
    await answer(ui, 'Decline');
    assert.match(await run(t, ui, [['save_screenshot', {}]]), /Save a picture/);
    assert.equal(await answer(ui, 'Always allow saving screenshots'), '');
    assert.equal(await run(t, ui, [['save_screenshot', {}]]), '');
    assert.match(await run(t, ui, [['open_page', { url: other }]]), /Go to localhost/);
    assert.equal(await answer(ui, 'Always allow opening localhost'), '');
    assert.equal(await run(t, ui, [['open_page', { url: t.url }]]).then((q) => q && answer(ui, 'Allow once')), '');
    assert.equal(await run(t, ui, [['open_page', { url: other }]]), '');
    const many = ['a', 'b', 'c'].map((h) => `https://${h}.example/`);
    assert.match(await run(t, ui, [['browser_layout', { urls: many, layout: 'grid', audio: 'mute' }]]), /Open 3 windows/);
    assert.equal(await ui.locator(card + ' .always').innerText(), 'Always allow opening these 3 sites');
    await shot(ui, 'many-sites');
    await answer(ui, 'Decline');
    await ui.click('#nav-settings');
    await ui.locator('#always-list').scrollIntoViewIfNeeded();
    assert.equal(await ui.locator('#always-list .row').count(), 3);
    await shot(ui, 'always-settings');
    await ui.locator('#always-list .row', { hasText: 'Saving screenshots' }).getByRole('button').click();
    await ui.waitForFunction(() => document.querySelectorAll('#always-list .row').length === 2);
    await ui.click('#nav-chat');
    assert.match(await run(t, ui, [['save_screenshot', {}]]), /Save a picture/);
    await answer(ui, 'Decline');
  },
});
