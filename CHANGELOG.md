# Changelog

Notable changes to Harness203. Versions follow the `version` in `static/manifest.json`.

## Unreleased

**Added**

- Choose how much Chat asks, under the message box. **Ask first** works as before. **Auto** clicks, types, searches and saves pictures without asking, and still asks before buying, sending, deleting or going to an address on a new site. **Full access** asks nothing on the sites you are working with, even to buy, send or delete, until you start a new chat.
- **Always allow** on more questions: a search engine, saving pictures or screenshots, opening a website, or one button on one website. Undo each in Settings.
- `/compact` shortens a long chat so there is room to go on. Harness203 also does it by itself when a chat gets long, and says so.
- `/snap` saves a screenshot of what is showing on the page as a PNG in Downloads, at once and without using your model. With **Select area**, press **Snap** to save only the part you selected. A snap makes a shutter sound. You can also ask for a screenshot in your own words. Your model then asks before saving. The saved picture is not sent to your model.
- Type `/look` and a question in the **Select area** box to send your model a picture of only the part you selected.
- `/security-check` takes a first look at the front-end security of a site you own or may test. Start `/watch`, reload the page and run it. Fixed checks read headers, cookie protections, known library flaws, forms and the site's own scripts, and results show as cards with a severity, a fix, the proof and an OWASP rule. The code of the site's scripts is never sent, only line numbers for you to look at. It asks before sending the details to your model. The check is read-only and never submits a search. It is not a penetration test.
- Skill Builder creates downloadable SKILL.md files and can design result cards with filters and expandable details.
- Expand a folder in Skills to read its SKILL.md, scripts, references and assets without running the skill.
- Built-in skills can use bundled JavaScript helpers and load references and templates on demand. Imported SKILL.md files support YAML descriptions and metadata. Imported scripts never run.
- Run `/find-creators` with Tavily connected. The skill turns the offer into a search brief, tests likely customer markets and looks for up to 20 creators. Review their posts and audience responses, filter partners and exclusions, and export qualifying rows. When a search returns a handle without its profile link, the skill can build the link on the same platform. Public previews load automatically and can be cancelled. Searches run up to three at a time.
- The Tools view suggests Tavily web search. Set up fills in its name and address; you paste your own key and press Connect.
- Attach other open tabs to a chat from the Tabs button or `/tabs`. The model can read them and act on them (click, type, press keys, scroll, open an address, go back). Every action asks under the same rules as on the page you are on, and the question names the tab and its site. A tab that moves to another site is detached and can no longer be used.
- `/watch` starts and stops watching a tab for errors and requests from the chat. A Watching chip beside the tab name shows the error count and stops it when pressed. Stopping clears what was recorded.
- Adding a tool server is easier. Paste the setup block from the tool's instructions and the form fills itself in. Extra headers, such as an API key header, can be added. Test tries the server before you save it.
- When a tool server does not connect, the Tools view says why in a plain sentence, then shows the server's own words with your keys hidden.
- Each saved tool server shows a small mark for what it does, such as code, chat, notes or mail.
- A run strip grows in the chat while the model works, and each reply carries a small strip with its time and actions. Pressing it opens that run's trace under the reply, with a one-line summary, the timeline and the steps. Under Settings, Extras, Traces you can filter runs to failed, slow or ones that asked you something, and copy or download a single trace.

**Changed**

- **Hooks can run on a schedule.** Choose **On a schedule**, the page to open and how often. It opens the page in a background tab, runs your prompt or skill with the panel closed, and shows a number on the toolbar button when there is news. Adds the Chrome permission `alarms`, which shows no install warning.
- **Hooks** is one simple editor. Choose **When** (a page opens, the address changes or a skill finishes) and write what to **Do** like a message, or add a skill. **Test on this page** tries it before you save and shows the answer with the time, requests and tokens. Each hook shows whether it ran, was skipped or failed, and why. In Chat, `/hook` opens this page, and `/hook` with a request fills in the editor for you. Hooks start at most five times a minute across all tabs together. To save a look, change the page in Chat and choose **Keep on this site**.
- **Select area** highlights the item under the pointer. Click to select it, or drag across several. The rest of the page stays dimmed while you write, and **Less** and **More** change how much is selected. Translate, Summarize and Explain fill in a question you can edit before sending. Pressing Enter on an empty question no longer attaches the selection; press **Add to chat** instead.
- An approval now applies only to the control it described. If the page redraws and a different control, or a button with different words, is under the click after you press Allow, nothing is done and the model is told to read the page again. A button whose own words change while you decide, such as a countdown or a cart count, is refused and the model asks again.
- Finding things by their words and reading long lists is faster on deeply nested pages.
- Pressing Enter or Space on a button or link is now judged like a click on it: one that looks like buying, sending or deleting gets its warning and is always asked about.
- Pressing Enter in a field of a form is now judged by the words on the form's own button, so Enter in a "Buy now" form gets the spending warning.
- Reading a page's main text now also leaves out cookie banners, breadcrumbs, share bars and skip links. Ask for the whole page to get them.
- Getting a picture's address from a list now gives the real address of a picture that has not loaded yet, not an empty or placeholder one.

**Fixed**

- A message sent the moment the panel opens is no longer lost. It goes as soon as your settings have loaded.
- While saving pictures or using a video, Chat now says so. It used to say it was asking a tool server.
- The panel no longer stays on Thinking on pages with very large lists. It now carries on with the tab's title and address after 9 seconds.
- Real mouse and keyboard can now reach controls below the fold on pages that scroll smoothly.
- Saving pictures could name an address on another site that the picture never loaded from. It now uses only where the picture really loaded.
- A page that logs a line shaped like one of our skill markers can no longer pass it to the model through a console reading.
- A page could write our own interface's tag around its content to hide that content from the model and to leave the click-at-a-point question without the name of the control or its buying warning. Our interface is now recognised only by the element the extension itself created.
- Prices and labels read from a page could be split across spaces or run together (for example, `$19.99` read as `$ 19 .99`, or stacked labels joined into one word). Word breaks now follow how elements are laid out on the page.
- Styles and scripts inside inline charts and icons no longer appear in text read from a page.

**Checked**

- The browser tests now also run on realistic pages: a page with buttons that redraw, relabel or count down, a strict-policy page, a plain `http` address and a smooth-scrolling page.
- A local benchmark with three invented shops checks multi-tab comparisons exactly against a known catalogue.

## 0.2.1

**Fixed**

- Real mouse and keyboard, file uploads, click at a point, and watching a tab now work. In 0.2.0 Chrome dropped the debugger permission because it cannot be optional, so these features could not be turned on.

**Permissions**

- The debugger permission is now asked for at install, so Chrome's install warning mentions it. The features stay off until you turn real mouse and keyboard on for a site, or start watching a tab, and the debugger detaches when nothing uses it.

**Checked**

- The browser tests now press Allow and check the effect: a real click lands, click at a point lands, the file picker opens on the right field, and watching returns a page error.

## 0.2.0

**New**

- Works inside open Shadow DOM and inside embedded frames, including frames from other sites. A frame from another site is checked on its own: trusting the page you are on does not cover it. Advert frames are skipped.
- Saves pictures from a page straight to your Downloads folder, after asking.
- Real mouse and keyboard, off by default and turned on one site at a time in Settings. For web apps that ignore ordinary clicks. Every real click asks first, names what it will click, and checks again just before clicking that nothing has moved or covered it.
- Upload a file: opens Chrome's own file picker, so you choose the file. The model never names a file path.
- Click at a point on the screen, for things that can't be picked out by name, such as a canvas.
- Watch a tab: you start it, and the model can then read that tab's page errors and network requests, with passwords, cookies, sign-in headers and keys taken out. It stops when you press Stop, close the panel, or the tab goes to another site.
- Docs open with Getting started: how to add a provider, where to get a key, and what costs money. Each skill can show the text the model follows.

**Permissions**

- Chrome's debugger permission was meant to be optional. Chrome does not allow that and dropped it, so the features above did not work in this version (fixed in 0.2.1).

**Known limits**

- Closed Shadow DOM, and frames that block scripts, are not read or changed.
- The browser tests could not grant the debugger permission, so real clicks were not tested (fixed in 0.2.1).

## 0.1.0: first public release

The first version published as open source, under the Apache License 2.0.

**What it does**

- A chat panel beside any web page, using a model you connect: Anthropic, OpenAI, OpenRouter, or a local Ollama model.
- Reads a page, changes it (with undo), and works on an area you select.
- Extracts lists and tables, to copy, download as CSV, or send to a destination you set up.
- Routines: record a series of steps once and repeat them.
- Skills: plain-text know-how the model loads when a request matches, with versions you can go back to.
- Tool servers (MCP), history, memory notes, and run records kept on your device.
- Optional "Match the page" appearance.

**Safety**

- Anything that acts asks first; what looks like buying, sending or deleting always asks.
- "Always allow" is tied to the exact content it was given for: a changed skill or a changed tool list asks again.
- Keys stay in the panel, out of reach of web pages. No telemetry and no server of ours.

**Known limits**

- Content inside embedded frames is not read or changed.
- A long task stops if the panel closes.
- It has been tried on test pages far more than on real websites.
