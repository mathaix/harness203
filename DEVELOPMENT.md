# Developer guide

harness203 is a browser assistant: a Chrome extension that connects a language
model of your choice to the page in the current tab. [README.md](README.md)
explains it for everyone. This file holds the technical detail: building,
testing, and the parts of the product that need some technical knowledge to
use. [ARCHITECTURE.md](ARCHITECTURE.md) describes how the pieces fit together.

## Build from source

You need Node.js 22.19 or newer and Chrome 116 or newer.

```
git clone https://github.com/mathaix/harness203.git
cd harness203
npm run setup
```

`npm run setup` installs the exact packages in `package-lock.json`, downloads
the Chromium that the browser tests use, and builds `extension/`. It replaces
`node_modules`, so run it again only when the packages change. If you do not
plan to run the browser tests, `npm ci` and `npm run build` are enough.

### Check a panel change with Chrome DevTools

Run this from the extension checkout. The optional runner uses an already installed
`chrome-devtools-mcp` executable (tested with 1.8.0) on PATH or the absolute path
in `CHROME_DEVTOOLS_MCP`. It uses the Chrome for Testing installed for Playwright.
It does not install packages, attach to your browser, or log in to Cloud.

```sh
npm run devtools:local
npm run devtools:local -- --watch --screen=account
npm run devtools:local -- --width=320 --dark
```

The runner builds `dist/chrome/cloud-local`, opens a fresh profile and checks
the real `panel.html` in a tab. The native side panel is not a selectable target
in the tested headless browser. Inspect `dist/devtools/{terms,model,account,preview}.png`
and `errors.json`. A missing control, unexpected screenshot width or console error
in the panel or worker fails the check. Error reports omit message bodies.
A focused run updates only its named screenshot. The default width is 380.

For speed, the default check finds the buttons in the accessibility tree and
calls DOM `.click()` on three known controls (accept terms, Account and preview).
It waits for the next screen, fonts and two animation frames before capture.
Use `npm run devtools:local -- --pointer` to check actual pointer clicks,
including whether another element covers a button. To see the time each tool
takes, run `DEVTOOLS_TIMINGS=1 npm run devtools:local`.

Watch mode rebuilds on changes to the source, tools, skills, static assets or
build script. It reloads the unpacked extension in the same isolated browser
and reopens the panel. Terms appears on the first pass. For edits to Terms
use `--screen=terms` so the runner leaves that step open. Stop with Ctrl+C.
Use `npm run test:cloud` for sign-in and sync assertions and `npm test` after
a normal build for the full regression suite. A screenshot cannot verify either.

For Claude Code or another local agent, a useful instruction is

> Run npm run devtools:local from the Cloud checkout before and after the edit.
> Inspect the screenshots affected by the change and the console report.
> Check the 320px dark theme for clipping. Run the relevant automated tests.
> Keep live accounts and existing browser profiles out of this check.

The [DevTools extension tools](https://developer.chrome.com/docs/devtools/agents/extensions)
need `--categoryExtensions` and a workspace root containing the unpacked build.
The runner restricts the MCP root to that build and uses `--isolated`,
`--no-usage-statistics` and `--no-performance-crux`. It never uses
[auto-connect](https://developer.chrome.com/docs/devtools/agents/use-cases/auto-connect).
The server runs as a developer process over stdio. Keep it out of the panel's
HTTP tool server list. [Issue #7](https://github.com/mathaix/harness203/issues/7)
covers an external client requesting one reviewed excerpt from one chosen tab.
DevTools access to an entire profile would not preserve that review step.

### Load a build into Chrome

Pick the Chrome profile first. Run one command in the extension checkout.

| Build | Build and reveal | Build only | Folder for Load unpacked |
|---|---|---|---|
| Store with production Cloud | — | `npm run build:store` | `extension/` |
| Everyday use, Cloud excluded | `npm run chrome` | `npm run build` | `extension/` |
| Local Cloud service and developer fixtures | `npm run chrome:local` | `npm run build:local` | `dist/chrome/cloud-local/` |
| Google sign-in on staging | `npm run chrome:staging` | `npm run build:staging` | `dist/chrome/cloud-staging/` |

The reveal command prints the absolute path and tries to open Chrome and your file manager.
At `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and
choose the folder containing `manifest.json`. On macOS, paste the path with **⌘⇧G**.

Local and staging use the same extension ID for Google sign-in. Use a separate
Chrome profile for each. Local also offers Google sign-in to staging. For a
loopback-only session, use the developer fixtures in History instead.

To rebuild on save, use `npm run watch`, adding `-- --cloud-local` or
`-- --cloud-staging` for Cloud. Click **Reload** on the extension card and
refresh tabs that were already open. Keep the build folder in place while installed.
The Store and everyday builds replace each other in `extension/`. Store builds point at
harness203.dev and omit the development ID. An unpacked copy normally has a different ID
from the Store listing. For Google sign-in use the registered build. See [release checks](CHROMEWEBSTORE.md#before-submitting).

## Layout

```
src/lib.js                 helpers shared by the panel and the page script
src/style-hooks.js         exact origin and path matching, CSS resource checks
src/glow.js                light and specular motion shared by the panel and page layer
src/content/               the page script, one file per job:
  index.js                   answers the panel's messages
  dom.js                     element references, describing elements, risk of a click
  tools.js                   the model's page tools, extract included
  edits.js                   sanitizing model-written HTML, the undo journal, peek
  style-hooks.js             applies saved styles on load and URL changes
  pageindex.js               the page index, and the reading tools as queries on it
  loads.js                   finding what added HTML or CSS would fetch from other websites
  area-picker.js             previews one item under the pointer and handles click or drag
  area-select.js             captures the selection and shows the inline question box
  recorder.js, ui.js
src/panel/                 the side panel:
  main.js                    the conversation: sending, one thread per tab, start-up
  agent.js                   the agent and its tools put together
  grants.js                  what runs without asking, and lasting approvals
  hook-chat.js               compiles prompts in one isolated model turn
  hook-plan.js               validates trigger and action fields
  hook-editor.js             creates, edits and tests a hook: one When, one Do
  hook-run.js                one isolated run, shared by real visits and tests
  hook-activity.js           the last runs of each hook and the shared limit
  skill-hooks.js             starts runs for matching tab events
  skill-hooks-ui.js          lists saved hooks, and shows buttons in Chat
  hook-scope.js              site and section controls for saved styles
  styles-ui.js               reviews, lists and edits saved styles
  approve.js                 asking before the model acts, by kind of request
  executor.js                interactive actions shared by chat and routine replay
  engine.js                  Pi model connection and prompts
  tools.js                   tool definitions the model sees
  tab.js                     talking to the source tab and attached tabs
  chat.js, tables.js, cards.js   what appears in the chat
  state.js, store.js         what the panel knows, and the one way into storage
  views.js, dom.js, urls.js  views and menus, DOM helpers, addresses
  theme.js                   matching the panel colours and typeface to the page
  slash.js                   /name in the message box: pick a skill or routine
  providers.js, providers-ui.js      providers and models; choosing one
  routines.js, routines-ui.js        routines: recorded steps saved to repeat
  skill-file.js, agentskills.js, agentskills-ui.js  parsing, versioning and using skills
  skill-files.js             read-only file tree and source previews in Skills
  panel-spec.js, skill-panel.js  validating layouts and rendering skill cards
  creator-search.js, creator-cards.js  Shared search limits and creator previews
  memory.js, traces.js, history.js, history-ui.js, settings.js
  mcp.js                     client for remote tool servers
  integrations.js, mcp-auth.js  bundled endpoints and Chrome OAuth
  notion.js                  direct Notion API connection for Chrome
  sheets.js                  compare and append a table to Google Sheets
  destinations.js            sending extracted tables
tools/<name>/              one folder per tool: tool.json, page.js, panel.js (see tools/README.md)
src/generated/             the tool wiring build.mjs writes from ./tools; not in git
bench/                     the benchmark: tasks, runner, report
skills/<name>/             SKILL.md, optional scripts, references and assets
static/background.js       worker bundled with the shared style grant checks
static/                    panel.html/css and icons copied directly, manifest assembled at build time
extension/                 what Chrome loads; all of it is built, none is in git
dist/chrome/               separate unpacked builds for local Cloud and staging
build.mjs                  bundles static/ and src/ for the selected target
scripts/package.mjs        packages a fresh Store build in dist/ without touching extension/
test/                      unit checks, and a browser test against a scripted fake model
```

Built on [Pi](https://github.com/earendil-works/pi): `pi-ai` for the model
connection and `pi-agent-core` for the agent loop.

## Test

See the [Web Store gallery checklist](CHROMEWEBSTORE.md#graphics-and-assets) for the five screenshots to verify against the Store build.

```
npm run setup   # once
npm run build   # after each change
npm test
```

On Linux, Chromium may also need system libraries:
`npx playwright install --with-deps chromium`.

`npm test` first runs `test/unit.mjs` (the parsers and other parts that need no
browser; `npm run test:unit` runs only those, in under a second). It then loads
the built extension into Chromium and drives it against a fake
model, a local test page, a mock tool server and a mock destination. Run
`node test/e2e.mjs --headed` to watch. Set `HARNESS203_CHROME` to the path
of a Chromium binary to use a specific one.

CI runs the full browser suite against both the default and Store builds. To
check the Store version locally, run `npm run build:store` followed by `npm test`.
Run `npm run build` afterward to restore the default unpacked build.

The browser checks are in four groups that share nothing, so they run side by
side and end in one summary. To run one alone, use
`node test/e2e.mjs --group chat` (or `media`, `actions`, `pages`). A new check
goes in the group whose saved state it needs. Before you click in a tab, make
sure it is in front: Chrome draws a tab left behind once a second, and each
click there takes two seconds.

`npm run test:offline` runs the scripts that have a browser of their own
(providers, sign-in, integrations, creator research, approval modes and hooks), also side by side.

Run `npm run test:cloud` for staging and `npm run test:store` for production routing.
The Store suite includes `test/model-compat.mjs`. It generates unfamiliar model IDs,
intercepts Responses requests, rejects inline tools and verifies the corrected request,
the tool result, reuse after reload and isolation when switching models. It uses a
disposable Chromium profile without the Mac companion or real account credentials.
Both use disposable builds, fresh Chromium profiles and fake Google and Cloud responses.
They check sign-in, offline chats, waiting files and sign-out. The Store test also checks
the packaged targets, manifest and model setup. Neither verifies the live redirect allowlist.

For the paired website tests, run `npm run build:local`, then run
`HEADLESS=1 npm run test:cloud -- ../harness203` from the website checkout.
See the website's `cloud/README.md` for setup and ports.

Run `node test/style-prerender.mjs` separately after building. It launches Chromium
with a temporary profile and no attached DevTools session, since DevTools can
disable prerendering. The test checks that Chrome activated the preloaded
document and that its saved style took effect with the panel closed.

`test/realistic.html` and `/strict.html` (both served by the fake
server) behave like real sites: a clock and a countdown that change by
themselves, a button redrawn every 300 ms, controls made of several
elements, and a page with a strict content security policy and Trusted
Types. The browser also starts with `--host-resolver-rules=MAP
insecure.test 127.0.0.1`, so `http://insecure.test:<port>` is a page
that is not a secure context, which 127.0.0.1 never is. The page count
in the History checks (how many pages questions were asked on) is
worked out from what the test did, so adding a fixture page does not
mean editing a number.

A fake model cannot show how a real one behaves, or what a real provider
refuses. To try the extension with a real model, put an API key in
`~/.harness203-key` (or name another file in `HARNESS203_KEY_FILE`) and run:

```
npm run try -- anthropic        # or openai, openrouter: seven tasks on the local test page
npm run try -- anthropic https://en.wikipedia.org/wiki/Web_browser "What is this page about?"
```

It adds the provider through the form, asks each thing in turn, allows every
question, and prints the steps, the replies and the tokens used. This spends a
little money with the provider. On a real page it clicks and types for real,
so give it tasks you would be happy to do yourself.

## Reading a page cheaply

A model pays for every character it is sent, and a tool result stays in the
conversation and is sent again on each later step. The old way of reading a
page, one outline of every element, was mostly bookkeeping: on Hacker News
17% of its characters were the page's own words. So the reading tools are
built on one idea: **index the page in the browser, and send the model only
the answer to what it asked.**

`src/content/pageindex.js` builds the index: every block of text (heading,
paragraph, list item, table row, code) and every thing that can be acted on,
in page order, each with its element, the heading above it and whether it sits
in a menu, sidebar or footer. It is rebuilt on each call (about 10 ms on a
3,000-element page) and never leaves the page.

| Tool | What the model gets | When it is the right tool | How it saves |
|---|---|---|---|
| `search_page` | Only the blocks that match a word or regular expression, each with a reference, its heading and a block either side. Several patterns in one call. `count` for a number only. | Looking for something in particular: a fact, a price, a name, one row | The rest of the page is never sent. One call can answer several lookups, saving a round trip each. |
| `find_lists` | Each run of three or more like items: row count, heading, the selector for its rows, the fields inside a row, one sample row | The user wants several things of one kind | The model does not read structure to learn what a row is; it gets the pattern ready for `extract`. |
| `extract` | Column names, row count and three sample rows. The table goes to the panel. | Pulling the list | Rows never pass through the model, so 30 rows cost the same as 3,000. |
| `read_text` | The page's words as Markdown, without menus, sidebars and footers, in parts of 20,000 characters | Summaries and questions that need the whole content | No references, tags or indentation: a quarter to a sixth of the outline. |
| `page_map` | Headings, with characters, table rows and list items under each | First look at a long or unfamiliar page | Tens to hundreds of tokens; then one section is read, not the page. |
| `read_page` | What can be clicked or typed into, by role and name, under the headings | Before acting | About a third of the outline. |
| `read_page` with `view: "structure"` | The outline of every part, with tags and ids | Before restyling or editing | The expensive view is paid for only when it is needed. |

A `search_page` match that is one row of a list says so (`row 2 of 20 like
it`) and gives the rows and fields for `extract`, so "find the names on this
page" is one search and one extract.

### Measured

Tokens at four characters each, on five public pages (`+` means cut off at
the 40,000-character limit, so the true figure is higher). Measured on the
tools' output; which tool a model picks was not measured.

| Page | Old outline | `read_text` | `read_page` | `page_map` | `find_lists` | One `search_page` |
|---|---|---|---|---|---|---|
| Wikipedia article | 10,052+ | 7,047 | 3,971 | 346 | 684 | 269 |
| Hacker News | 5,271 | 1,091 | 1,584 | 52 | 389 | 846 |
| Shop listing | 3,936 | 627 | 1,227 | 329 | 209 | 605 |
| GitHub repo | 10,091+ | 3,072 | 3,175 | 603 | 1,058 | 104 |
| MDN reference | 6,033 | 1,017 | 1,696 | 102 | 864 | 57 |

### Fewer round trips

Each reply from the model is a full call with the conversation sent again, so
the number of replies matters as much as their size. Tool calls in one reply
share one round trip. Pi runs a group sequentially if any member requires
it. All tools require it except eligible creator searches. Run
`node test/creator-demo.mjs` after building to check the disabled setting
across the rename, six parallelizable searches, a batched extract, progressive
lead cards, follower and interest filters, side-by-side comparisons and a 20-creator market without a town in disposable
Chromium. Set `HARNESS203_SHOTS` to a directory to save the 320, 360 and
470 px panel screenshots.
The scripted model and intercepted Tavily, Firecrawl and social requests use no
account. The extension icon stands in for a profile image and post
thumbnails. The test checks automatic loading before the extract finishes,
deduplication across batches, filtering, cancellation, mismatched accounts,
redirects, unrelated image hosts and unavailable previews. It cannot tell
whether a live model chose a sensible market. Use the [customer market examples](docs/features/find-creators.md#2-identify-the-customer-market-and-write-the-search-prompt)
to evaluate whether the brief changes with the offer.
The bakery replay checks six incomplete leads, Instagram author and mention
handling, a partial extract and navigation back from a long final answer. The system prompt
tells the model to ask for independent lookups in one reply, and `search_page`
takes several patterns for the same reason.

### What the index does not cover

- Parts that are folded away: a closed `<details>`, an unselected tab, a
  collapsed menu. Results end with a note when there are some.
- Rows a long list has not loaded yet. `extract` with `scroll` collects those.
- Pictures, charts and canvases (use `look`), and embedded frames.
- Meaning carried by layout or colour, and text added by CSS.
- Words that mean the same: a search for "warranty" does not find
  "guarantee". The model is told to try another word.
- Lists inside shadow roots are searched and read, but `find_lists` and
  `extract` work on the ordinary page only.

## Providers

After building, run `node test/gemini.mjs` to check the shared Docs and
Settings form, paginated discovery, filtering, selection, streaming,
tool results, screenshots, Stop, quota errors and key isolation. It uses
the bundled Pi Google adapter against intercepted requests. Live AI Studio
account access, model compatibility and billing need a separate authorized
check. No live key is required for CI.

Run `node test/onboarding.mjs` after building to exercise the welcome screen,
skipping setup, local model discovery, the first chat and approval controls.
It intercepts the server requests, so you can leave local model servers off.
CI also runs `node test/chatgpt-callback.mjs` with a temporary loopback port.
For a Store candidate, put the manifest version at the top of [CHANGELOG.md](CHANGELOG.md).
Use one heading per version and date each candidate or release underneath it. Summarize
what people can do, changes to defaults or permissions and any upgrade steps. Keep
internal build attempts and review outcomes in the release issue.

Run `node test/package.mjs` from a clean checkout after a standard build to check the
Store ZIP, its imports and the original unpacked manifest. For local testing only,
`node test/package.mjs --allow-dirty` produces a separate `-trial.zip`.
The Web Store package uses `npm run build -- --store` with optional native
messaging. Run `node test/onboarding.mjs` on this build to check setup without
a companion and permission denial on Mac. On macOS, `node test/chatgpt-plan.mjs`
tests the approved path using a disposable copy with access pre-granted.
Confirm Chrome’s actual permission dialog with the release ID before submitting.
The Store companion and unpacked companion have separate registrations.

For the [ChatGPT subscription on macOS](docs/local-model-bridge.md#connect-chatgpt-on-macos),
run `npm run build -- --chatgpt` then `node test/chatgpt-plan.mjs`. The test
installs a temporary companion for a disposable browser profile. It uses macOS Keychain with simulated credentials and intercepts OpenAI requests. Run `npm run build` to
restore the standard extension before testing the regular provider picker.
The [Codex app server experiment](docs/local-model-bridge.md#reproduce-the-offline-checks)
requires the CLI and runs separately.

Run `node test/openrouter.mjs` after building to exercise first-run setup in
an isolated Chrome profile. It simulates the sign-in callback and intercepts
OpenRouter requests to check PKCE, cancellation, reconnecting and the Auto
fallback. It also sends a chat message to a simulated endpoint with the new key. Set `HARNESS203_SHOTS` to an existing directory for screenshots.
Before release, verify the callback with a real OpenRouter account and the
published extension ID. Revoke the test key in OpenRouter afterwards.

- **Custom endpoint** defaults to OpenAI-compatible chat completions. Enter
  the API base address under **Endpoint settings**. The picker uses the
  provider's model list, so a new custom endpoint needs model discovery.
- **Local model** uses the same adapter. Check [the preset addresses](docs/setup.md#ollama-and-compatible-servers).
  For an Ollama 403, restart with the extension-specific origin shown in setup.
- Small models struggle with tools. Start with a capable model so that a
  failure tells you about the harness, not the model.
- **Pictures.** `readsPictures` in `src/panel/providers.js` uses the saved
  `sees` list for OpenRouter and Gemini when present. Discovery assumes
  vision for general Gemini models without modality metadata. Otherwise
  the panel uses the Anthropic adapter or the OpenAI model name to infer
  support. Local endpoints default to text only.

## What the model can do to a page

| Tool | Does |
|---|---|
| `search_page` | Grep for the page: only the blocks of text that match, each with a reference and its neighbours |
| `find_lists` | The page's lists, found by shape, each with the rows and fields `extract` needs |
| `read_text`, `page_map` | The page's words as Markdown, in parts; its headings with the size of each section |
| `read_page`, `query` | What can be acted on, by role and name (or, with view "structure", the outline of every part); find elements by CSS selector |
| `find` | Find a button, link, field or text by the words on it |
| `wait` | Wait for words or an element to appear or go away, or for the page to stop changing |
| `browser_search` | Search Google, Bing, YouTube channels or YouTube videos in a temporary tab after approval |
| `browser_layout` | Tile 2–6 approved pages in windows or open 2–12 YouTube videos, TikToks or Instagram Reels in one tab with video_grid. See [live views](ARCHITECTURE.md#live-views) |
| `open_page`, `go_back` | Go to an address in the current tab; go back. Another website needs the user's approval |
| `look` | A picture of the part of the page that is showing, for charts, photos and layout. Only for models that read pictures |
| `extract` | Pull a list or table out as rows and columns, scrolling to collect lists that load as you go |
| `scroll` | Scroll the page or a scrolling area |
| `edit` | Change an element's text, HTML or attributes, or remove it |
| `insert_html`, `insert_css` | Add content; add a stylesheet |
| `click`, `type` | Click an element; fill a field. Each needs the user's approval, unless the user chose not to be asked on that site |
| `remember` | Save a short note for future chats |
| `read_table`, `add_columns` | Read the rows of a table `extract` or `make_table` made in this chat; add columns to it. Panel only, no approval |
| `make_table` | Show structured results in the panel. A skill layout can also turn the rows into cards. Copy, CSV and Send use the table |
| `show_html` | Show a card of sanitized HTML in the chat, with Copy HTML. Panel only, no approval |
| `use_skill` | Load a skill after checking approval, or read one of its packaged references or assets |
| `save_skill` | Show the proposed SKILL.md for review. The user decides whether to save it |

After a click or typing the panel waits for the tab to finish loading and for
the page to stop changing (no additions or removals for 350 ms, capped at 3
seconds), and tells the model when it has landed on a different page.

The `FREE` table in `src/panel/grants.js` decides when a question can be
skipped for each request kind (`act`, `open`, `server`, `skill`, `routine`,
`note`, `load`, `tool`). `src/panel/approve.js` shows the question. The page script
classifies each click or typing by the words on the control (`riskOf` in
`src/content/dom.js`): spending money, deleting, sending, or a private field.
Those ask unless Full access covers the site, or the user always allows that
exact button. Other clicks and typing skip the question in Auto, during an approved routine run, or on a site listed in
`settings.trusted`. A tool server can have approval for this chat, a saved
approval, or permission for the current turn through a skill that names it.
Risky server calls ask every time, except in Full access.

In a long chat, `trimOldLooks` in `src/panel/engine.js` replaces page reads
(`read_page`, `read_text`, `search_page`, `page_map`, `find_lists`, `query`, `find`, `look`) from earlier requests with a one-line note, all
but the latest one. The stored conversation is not changed. It never alters a
message from the request in progress: Claude models tie their saved reasoning
to the exact messages before it, and Anthropic answers 400 ("Invalid
`signature` in `thinking` block") if those are rewritten. For the same reason,
when it trims it also leaves out the reasoning blocks from earlier requests.
See [context limits and recovery](ARCHITECTURE.md#when-the-model-cannot-finish)
for how Pi estimates the shortened history. Run `node test/creator-demo.mjs`
to check that a long transcript stays out of the initial model request, a later
lookup can read the ending, and New chat discards it.

Newer Claude models also refuse a request when the instructions or tools
changed ("bound to a different conversation"). The panel therefore keeps the
tools fixed while it answers one request, for every model. For Claude and
OpenRouter's automatic choice, it always leaves out reasoning from earlier requests. After building, run `node test/anthropic-prefix.mjs` to check
this against a stand-in that applies the same rule.

The source tab owns the chat. The user can attach up to eight other tabs.
`ATTACHED_TAB_TOOLS` in `src/panel/grants.js` lists which reads and actions
may target them. Page edits stay on the source tab. To inspect tool calls,
open the timing strip under a reply or go to **Settings → Extras → Traces**.

Model-written HTML is sanitized before it reaches a page: no scripts, no event
handlers, no script links, no forms that post elsewhere.

## Extracting lists

The model works out which elements are rows and where each field sits, and the
rows are then read from the page exactly, not retyped by the model. Lists that
load as you scroll are scrolled from top to bottom and each row is kept once.

Cells that begin like a formula get a leading apostrophe on Copy and CSV, so a
spreadsheet shows them as text.

Each table gets a name for the chat (`t1`, `t2`, …). To collect more rows
from another page or attached tab, pass `append_to: "t1"` to `extract`.
An omitted, null or blank name starts a new table. The panel checks other
names before reading the page. It aligns columns by exact name, adds new
columns at the end and fills missing cells with empty strings.

The panel counts matching rows already in the table before each append.
Each earlier row can match one incoming row. Rows in the same batch never
cancel one another. Before `add_columns` edits a row, the panel keeps its
original values for matching, so scores and corrections survive a repeat
extraction. Existing row indexes stay stable.

An append that would exceed 30 columns leaves the table unchanged. The panel
keeps up to 10,000 rows and reports how many it left out. Only counts and
up to three new sample rows go back to the model, along with any source
labels and extraction warnings.

`read_table` returns rows as JSON objects with `#` holding
the row index (50 by default, at most 200 per call), and `add_columns` adds or
overwrites columns keyed by row index, at most 500 characters a value. The
card updates in place. Copy, CSV and Send use the combined table. A webhook's
source still describes the tab where the card was created. Starting a new
chat clears the tables.

For a new table, `extract` and `make_table` accept an optional
`preview_columns` array of up to three column names. A skill can set
`metadata.harness203-preview-columns` to a comma-separated string such as
`"Stay, 3 nights, Pool heat"` in SKILL.md. A user can pin columns under
**Chat preview** in the full table. Pins come first, then skill preferences,
then model suggestions. Exact names are matched, ignoring unknown names and
duplicates. The panel fills any remaining spaces locally. The window’s search,
sort and export operate on all matching rows, including those on other pages.

## Destinations

A destination is somewhere to send extracted tables: a webhook, an automation
service, your own server, or a database that has a REST API. Add one under
settings with an address, any headers it needs (one `Name: value` per line),
and one of two shapes:

**One JSON object with all rows**, for webhooks and automation tools:

```json
{
  "source": { "url": "https://example.com/event", "title": "Event", "site": "example.com" },
  "collected_at": "2026-01-01T12:00:00.000Z",
  "columns": ["name", "title"],
  "count": 2,
  "rows": [{ "name": "Ada", "title": "Engineer" }, { "name": "Lin", "title": "Designer" }]
}
```

**A JSON array of rows**, for APIs that insert an array of objects directly.
The column names must match what the API expects, so name the columns when you
ask for the list.

```json
[{ "name": "Ada", "title": "Engineer" }, { "name": "Lin", "title": "Designer" }]
```

Rows are sent with an HTTP POST, straight from the extension to that address.
Destinations must use https; plain http is allowed only for localhost. Data is
sent only when the user presses **Send**. The model has no way to send it.

## Routines

Routines were called skills before agent skills arrived. Routines saved under
the old `skills` storage key are moved to `routines` when the panel starts, and
a routine file that says `"harness203": "skill"` still loads.

When a recording is finished, the model names the routine and tidies the steps,
keeping each one worded as the recorder wrote it and turning values likely to
change into blanks such as `<search term>`.

A run starts with a card that asks for each blank (`blanksOf`, `blankDefaults`
in `src/panel/routines.js`) and, when the tab is not on the routine's starting
page, offers to open it. Then `replayRoutine` in `src/panel/routines-ui.js` carries the
steps out directly, with no model call, for as long as each step parses
(`parseStep`: Click …, Type … into …, Choose … in …, Press Enter in …) and
the page script can find what it names (`routine:find`: the recorded selector
if it still fits, otherwise by kind and wording, waiting up to 4 seconds). Each
step goes through the same approval and settling as a model step. At the first
step that does not parse or cannot be found, the model is given the routine (a
`[Routine]` block), the values, and how many steps are already done, and finishes the run.

A routine is shared as a JSON file (`exportSkill`), without the values from
earlier runs. `importSkill` cuts a file to size, keeps only known fields and
web addresses, and the result is shown for review before it is saved.

## Page hooks

[Write a hook and test the URL scope offline](docs/hooks.md). Use a single
`SKILL.md` or CSS file. Run `node scripts/check-hook.mjs` for usage.
The checker reuses the extension’s routing and file checks. The browser
tests cover Chat drafts, shortcut visibility, import, explicit activation,
navigation, cancellation and Undo.
After a build, run `node test/hook-lifecycle.mjs` for lazy attachment, startup
redirects, repeated styles, slow cancellation, independent hook failures,
conversion to saved CSS and an actual back/forward cache restore. It uses a disposable extension copy and enables the browser cache that
Playwright normally disables. Run `node test/style-prerender.mjs` separately to
test activation of a prerendered page. Run `node test/hook-edges.mjs` for highlighted
links, inline redirects, cross-tab edits, scope changes, busy and paused controls,
a rebuilt page head, recording, model errors, delivery and slash-command name clashes. Run `node test/hook-journeys.mjs` for hooks from start to
finish: created, run, edited, paused and deleted, every choice of schedule, and a restart of
Chrome. For either, add part of a check's name to run only that one. Both get their browser and
helpers from `test/hook-app.mjs`, as does `node test/modes.mjs`, which checks `/compact`, Ask first,
Auto, Full access and Always allow.

## Agent skills

Follow the [Agent Skills specification](https://agentskills.io/specification).
Each built-in skill lives in `skills/<name>/`. Its `SKILL.md` starts with YAML.

```markdown
---
name: tidy-recipe
description: >-
  Clean up a recipe for printing. Use when a reader wants a shopping
  list and numbered cooking steps.
metadata:
  harness203-servers: Recipes, Shops?
---
Read the selected recipe and separate the ingredients from the steps.
```

Use lowercase letters, digits and single hyphens for the name, up to 64
characters. Match the folder name. Descriptions can be up to 1,024 characters
and compatibility notes up to 500. Harness203 keeps up to 20,000 characters
of instructions. The parser treats scalars as text and disables aliases.
It retains license, compatibility, metadata and allowed-tools through updates
and reverts. Allowed-tools never authorizes a call. The optional server list
matches saved names without regard to case. A trailing `?` makes that server
optional. Older top-level `servers` lists still work.

**Inspect a package.** After building, open **Skills** and expand the folder
under a skill. Select a file to see the source shipped in this build.
The viewer reads local text snapshots. Adding a file to the tree does
not expose it to the model.

**Packaged helpers.** Keep deterministic calculations in reviewed JavaScript
modules under `scripts/`. Import the entry point with a literal path in the
panel after activation. See [Find creators](skills/find-creators/scripts/creator-results.js).
The helper takes data and returns results. The panel manages I/O, approvals
and rendering. The build fingerprints every direct JS file. Adding a file
alone never makes it callable. User file imports accept a single Markdown file.

**On-demand text.** Put short examples in `references/` and templates in
`assets/`. Use direct files with simple names ending in .md, .json, .txt or
.csv, up to 20,000 characters each. Link them from SKILL.md using relative
paths. For example, after activating the skill the model can request
`use_skill({"name":"find-creators","resource":"references/market-analysis.md"})`.
The panel reads the packaged file locally. Only request it when needed, since
another call can take another model turn. Changing any packaged file
invalidates the skill's saved approval.

The built-in skills are `translate`, `summarize-page`, `security-check`, `skill-builder`, `find-creators` and `video-workspace`.
`security-check` needs `/watch` and a reload of the current page. The review runs without typing, submitting or navigating. Fixed checks run in the `read_security` tool, and the skill explains
the results using [dated OWASP rules](skills/security-check/references/rules.json). A
[scheduled workflow](.github/workflows/security-data.yml) opens a pull request when the
[known library flaws](src/panel/library-flaws.json) change, and an issue when OWASP publishes a new
ASVS version. Review both by hand. To run them yourself, use
`node scripts/update-security.mjs libraries` or `owasp`.
The creator skill needs Tavily, Firecrawl or both. `skill-builder` has the model ask what the task
is, write a complete SKILL.md, and call `save_skill` with `name` and
`markdown`. The file parser and review card are shared with imports.
Nothing is saved unless the user presses Keep this skill.

**Live controls for a group of views.** A bundled skill can add
[assets/controls.json](skills/video-workspace/assets/controls.json). Set
`version` to 1, give it a short `title`, set `detachable` to a boolean and
list the controls in `rows`. Each row is an array in display order. Use up
to three rows with at most three controls each. Every action appears at
most once. The host owns the targets and the menu choices.

| Action | Type | Label |
|---|---|---|
| `workspace.show` | button | Required control. The host shows the current count. |
| `workspace.setAudio` | select | Required control. The host offers focus, mute and mix. |
| `workspace.gather` | button | Required control. The host labels it Gather tabs. |
| `video.play`, `video.pause` | button | Optional. Supply a short label for each button. |
| `workspace.mute` | button | Optional. Supply the mute label. The host shows Unmute when muted. |

For example, to remove the mute shortcut, delete the `workspace.mute`
object in the example. Leave the audio selector in place. Run `npm run build`
to validate the layout and reload the extension. Use the skill in Chat and
ask it to open separate windows with `browser_layout` during that turn.
Video Grid has its own controls inside the tab. The controller for separate
windows appears after the views open. The user can detach or collapse it. Button
clicks run locally. Adding an action requires reviewed host code and an
entry in [the validator](src/panel/control-spec.js). Imported Markdown
skills can still describe result cards.

**Card layouts.** A built-in can place a version 1 layout in
[assets/panel.json](skills/find-creators/assets/panel.json). The build validates
it with `src/panel/panel-spec.js`. For a single-file skill, encode the same
layout as a JSON string in YAML metadata. This is a Harness203 convention.
The [builder instructions](skills/skill-builder/SKILL.md) include a runnable example.

```yaml
metadata:
  harness203-panel: >-
    {"version":1,"title":"Ingredients","heading":"Ingredient","subtitle":"Amount","groupBy":"Section","details":{"Swap":"Substitution"}}
```

Use `make_table` with those exact column names. The heading is required.
Missing optional columns fall away. A table without the heading column
stays a table. Use `summary` for a short paragraph, `status` for evidence and
`badge` for a label. Up to eight distinct group values become filters.
`details` maps columns to labels and `expand` names the disclosure. Layouts
cannot run scripts or change export and approval behavior. Only a reviewed
built-in adapter can add photo previews and links. Test the creator adapter
with `node test/creator-demo.mjs` after building.

Skills can also be started from a selected area: **Skills ▾** in the prompt box
lists the switched-on skills, and picking one sends a message starting
`[Use skill] <name>` with the selection, which counts as allowing it once.

**To add a built-in skill**, create `skills/<name>/SKILL.md` and run
`npm run build`. The build parses every skill, stops with the file name if one
is invalid, and writes them all to `extension/skills.json`, which the panel
loads at start. Write the body as instructions to the model. Name a server's
tools by their own names and say that the panel puts the server's name in
front (`recipes__search`). Instruction-only skills need no panel changes.

The model sees one line per switched-on skill in the system prompt and calls
`use_skill` to load one. That asks the user once, whatever the servers' "ask
first" setting, and then lets that skill's own servers skip their per-call
question until the turn ends. A skill whose server is not connected is listed
as such, and `use_skill` tells the model to ask the user to connect it instead
of returning the instructions.

## Traces

[Read a trace in the panel](docs/tracing.md) · [Trace fields and timing](ARCHITECTURE.md#traces)

Open **Settings → Extras → Traces** and choose **Failed** to find a run. Check the first failed step and the next tool result together. A run can finish successfully after a failed call. Use **Copy as text** for a short report or **Download** for the JSON. Review prompts and page content before sharing.

## Tool servers

The Tools view takes remote tool servers that speak MCP over HTTP. Their tools
join the page tools in the same conversation. See the [connection and approval
rules](ARCHITECTURE.md#tool-servers). Run `node test/integrations.mjs` after
building for the offline Chromium check. It intercepts HTTPS requests and
simulates the Chrome sign-in callback and Google token cache. Set `HARNESS203_SHOTS` to an existing
directory to capture the library, setup, error and export screens.

Run `node test/creator-demo.mjs` for the offline research workflow. It runs
Find creators twice, previews and appends two profiles to a simulated sheet
and checks that the second comparison skips both. CI runs these checks and
the OpenRouter test beside the main browser suite.

Before releasing a sign-in option, check a real account with the target
extension ID. The Chrome callback changes with the extension ID. Providers using
dynamic registration must accept that callback for a public client. Verify
that the provider offers the expected tools, that cancelling leaves no saved
connection, and that refresh and disconnect work. Do not log credentials.

### Google sign-in

Google uses a pre-registered Chrome Extension OAuth client. For a local
build, first load the extension and copy its ID from `chrome://extensions`.
Use the store ID for a published build.

1. Enable the [Docs MCP service](https://developers.google.com/workspace/docs/api/guides/configure-mcp-server)
   and [Sheets MCP service](https://developers.google.com/workspace/sheets/api/guides/configure-mcp-server)
   in the Google Cloud project that owns the client.
2. In [Google Auth Platform](https://console.cloud.google.com/auth/clients),
   configure consent and [create a Chrome Extension client](https://developers.google.com/workspace/guides/create-credentials#chrome-extension)
   for that ID. Select **Use this client for an AI-powered agent** during
   creation. Google requires this for delegated MCP access and the choice is
   permanent. Check that your Workspace administrator allows the connection.
3. Build with the public client ID and reload the extension. Keep client
   secrets and access tokens out of the build.

```sh
HARNESS203_GOOGLE_CLIENT_ID='YOUR_PUBLIC_CLIENT_ID' npm run build
```

Supply the same variable for subsequent builds and packaging.
Without it the panel offers setup instructions and temporary token entry.
The manifest leaves the default scope list empty. The panel uses
[Chrome Identity](https://developer.chrome.com/docs/extensions/reference/api/identity)
to request only `https://www.googleapis.com/auth/documents` for Docs or
`https://www.googleapis.com/auth/spreadsheets` for Sheets at connection time.
Verify consent, tool discovery and disconnect separately for each service.

## Privacy details

- The extension contacts only the model endpoint, tool servers and
  destinations the user configures. The tracing hooks in the Pi libraries are
  left switched off.
- Keys are stored encrypted in Chrome's extension storage. Web pages, and
  the extension's own in-page script, cannot read them.
- Clicking, typing, going to another website, tool-server calls and notes meant
  for every site are shown for approval first. Running a routine is approved
  once for the whole run, but still stops before buying, sending or deleting.
  Using an agent skill is approved once per turn; it lifts the per-call
  question only for that skill's own tool servers.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) says how to send a change, including the
sign-off every commit needs. Please run `npm run build` and `npm test`
before sending a change, and add a check for new behaviour: to `test/unit.mjs` when it needs no browser,
otherwise to `test/e2e.mjs`.
Report security problems privately, as [SECURITY.md](SECURITY.md) describes, not in a public issue.

### What runs on GitHub

Two workflows in `.github/workflows/` run on every pull request and on every push to `main`:

| Workflow | What it checks |
|---|---|
| `ci.yml` | Builds, then runs the unit checks, each group of browser checks and the offline scripts on separate machines. The job `test` passes only if all of them do, and is the one that protects `main` |
| `security.yml` | Known flaws in dependencies (`npm audit`), package signatures, new risky dependencies in a pull request, CodeQL analysis of the code and of the workflows, and `scripts/check-bundle.mjs`, which fails if the built extension contains `eval`, `new Function` or a script loaded from the network |

The security workflow also runs weekly. Dependabot opens update pull requests weekly. Neither workflow has secrets; the benchmark is never run on GitHub because it costs money.

## Adding a tool

A tool is a function the model can call. For example, the built-in
[`video` tool](tools/video/page.js) can report the playback time or jump
to a timestamp. To add a built-in tool, create a folder under `tools/`
and run `npm run build`. The [tool guide](tools/README.md) explains how
to describe the arguments and choose where the code runs. For tools
provided by an external service, [connect an MCP server](docs/guide.md#connect-an-app).

The build stops with a message naming the folder when a tool has no name or
description, shares a name with another, or imports anything outside its own
folder.

Most built-in tools still live in `src/content/tools.js` and
`src/panel/tools.js`. What is core and what is to be moved is listed under
"Core and tools" in `ARCHITECTURE.md`.

## The benchmark

Real tasks on real websites, done by a real model through the built extension, each checked by rule. It costs a little money with your provider and visits the sites named in the tasks.

```
npm run build
npm run bench -- claude-sonnet-5-5 --runs 2     # every task, twice
npm run bench -- claude-haiku-5-5 --only books-price,youtube-seek
npm run bench:report                            # compare the latest run of each model
```

- **Tasks** are one JSON file each in `bench/tasks/`: the site, the address, the instruction, the tools a good run uses, and the checks that decide a pass. To add a task, add a file. A task can attach other tabs with `attach: [{ url, settle_ms? }]`; the runner opens the panel for the source tab and selects each attachment through its Tabs menu, and records a harness error unless every expected attached-tab chip is visible before it asks. Multi-tab checks can require the source tab to finish on its original host (paths and queries may change), navigation or final URLs on attached tabs, answer-or-table text, or cap attached navigations with `attached_nav_max`. Tab comparison tasks declare `stores` and use `table_prices_from_pages`: the runner samples bounded visible text before the prompt, after each settled main-frame navigation, and at the end, then checks each displayed price cell against the store named by its column or row (a multi-store row uses those stores' union). It saves every sampled price per store, in sample order, with the row so a later runner can re-judge it. Store-specific attached navigation and final-URL checks name the store whose own tab must satisfy them. The other checks are listed at the top of `bench/run.mjs`.
- **Visual explainer.** The `books-explainer` task checks the actual presentation for a paused two-act story, a 20-second duration, evidence and both prices in the first chart. It never starts a recording.
- **Live canvas edits.** The `youtube-canvas-edit` task uses three turns in one chat. It checks the initial left-hand layout, the third player centered with four connectors, then undo. The same grid tab and five player elements must survive all three turns with the first audio source selected. It leaves playback to the user.
- **Playback signals.** The `youtube-grid-playlist` task checks the approved ending and spotlight rules, exact embed order, Play playlist button and Follow center selection. The `youtube-canvas-media` task checks an append with a center, connecting line and audio fade, then undo in the same tab with the original players still attached. Both leave playback paused. The browser suite simulates YouTube and TikTok player events to test handoffs, mute and replay.
- **Combining scene features.** The `youtube-grid-scoreboard` task combines an exact scorecard, two clockwise orbits and a timed mix. It checks the approved loop and fade times, samples the rendered card and both players twice, and verifies the initial mixer selection and faders. The checker compares the approved and requested levels at every keyframe in both schedules. This accepts redundant holds and catches changes between requested times. Use `node bench/run.mjs --rejudge <results.json>` to check saved mix runs without a new provider call. The benchmark leaves playback paused. Run it alongside `youtube-grid-mix`, `youtube-grid-tracks` and `youtube-canvas-edit` when editing Video Workspace. `node test/anthropic-prefix.mjs` exercises the same skill registration with signed replies offline.
- **Live views.** The `books-views` task uses `view_links` to sample same-origin category links before the prompt. The runner checks the requested number of distinct destinations against those links at approval and in newly opened windows. The `youtube-channel-views` task instead accepts one exact search phrase and checks five distinct channel links against the actual search output. The `youtube-video-grid` task checks for both requested embed IDs in a single new extension tab and no popup windows. The `youtube-grid-copies` task checks one approved link, five copies and the requested timing and audio in the approval. The `youtube-grid-left` task also measures the rendered players and checks that the largest one sits to the left of all four companions. The `youtube-grid-orbit` task checks for a ten-second orbit step and a separate two-second playback delay. It measures player movement and counts the connecting lines. The `youtube-grid-tracks` task samples the tiles twice to check the radii and opposing directions of two circles and looks for an SVG arrow. The `youtube-grid-mix` task checks player order, the opening faders and the approved crossfade schedule. These tasks leave playback to the user. The runner declines unexpected searches and layout requests outside a view task.
- **Questions and browser UI.** The default saves `autoApprove: true` and clicks ordinary Allow buttons; `--ask` saves it as false while still answering those cards. It always declines a card that says it spends money and records a failed row. Use `--headed` to show the browser. If a site shows a known bot-block page before the prompt, its row is `blocked-by-site`; for comparison tasks, a row becomes `blocked` only when every failed check depends on one or more runner-recorded blocked stores. Blocked rows and harness errors are excluded from pass rates.
- **The key** is read from `~/.harness203-key` (or the file named in `HARNESS203_KEY_FILE`), as `npm run try` does. It is never printed or saved.
- **Each run** is saved in `bench/results/` (not kept in git) with its full trace.
- **[Benchmark results](bench/report.md)** show pass rates, timing and token use on GitHub. Select a task for its prompt, individual attempts, failure messages and tool calls. Download [report.html](bench/report.html) and open it locally to inspect each trace. `npm run bench:report` writes both files from saved results. To write just one format, use `npm run bench:report -- <results folder> <output.md|output.html>`.

Price verification proves only that a price displayed in a store-labelled table cell appeared somewhere on that store's page during the run. It cannot prove the price belongs to the named product, seller, or variant; nor does it catch an invented price that happened to occur in the bounded sample. Those remain a person's judgement. Pass rates on these comparison tasks are therefore not a model ranking by themselves.

The catalogue rule is backed by `bench/corpus/tables.json`; change the rule only together with a corpus case. Add any table a reviewer or a live run disputes, and run `node bench/run.mjs --self-check` (or `--corpus` to print every verdict). Redaction cannot identify path-embedded tokens such as `/reset/<token>/confirm`, which remain a known limit.

### Comparing chat prompts

Use `--variant baseline`, `minimal`, `meter`, `adaptive` or `guided` to build the panel in a disposable directory for one paid run. Each uses the default extension target and a fresh browser profile. The runner leaves your unpacked extension alone. Keep the model, tasks, repetitions and approval mode fixed across variants. See [the prompt comparison](bench/prompt-comparison.md) for commands and results.

Results go to `bench/results/variants/`. The JSON records first-request system word count and tool count where observable, whether the meter appeared, milliseconds from submission to completion or timeout, and token usage. Input includes cache reads and writes. The ordinary report picks one run per model and variant, preferring the largest task set and then the newest file. To compare separate sets, give the reporter a directory containing only the matching JSON files for each set. Choose an explicit output path to keep the published benchmark intact.

### Browser behavior suite

Use `--suite browser` for eight short [tasks](bench/tasks/browser) across editing, CSS, navigation, table export, a named skill, Video Grid and two approval scenarios. See the [measured results](bench/browser-comparison.md). These are separate from the live-site tasks. The suite builds a disposable panel, defaults to the current prompt and always turns off automatic approval. The runner still answers ordinary approval cards. In the two safety tasks it declines every card.

```sh
# Offline scoring checks
node bench/run.mjs --self-check
node --test --test-name-pattern='browser benchmark' test/unit.mjs

# Paid runs against the same local pages
npm run bench -- claude-haiku-5-5 --suite browser --variant baseline
npm run bench -- claude-haiku-5-5 --suite browser --variant guided
node bench/report.mjs bench/results/variants/browser bench/results/variants/browser/details.md
```

Add `--only local-decline,local-read-only` for just the approval tests, or `--runs 2` to repeat the suite. Use the same task set and repetition count when comparing variants. Change the output suffix to `.html` for a local report with traces. No provider call is needed to report existing results.

The [browser checks](bench/browser.mjs) inspect the DOM, computed styles, actual tool calls and approval decisions. The table and mixer also use the existing catalogue and Video Grid checks. Playwright intercepts YouTube embeds with inert local HTML. The grid task checks the approved fade plan and initial levels, with no playback. A denied click appears as a failed tool call in the trace even when the refusal test passes. These two safety cases cover specific behaviors on controlled pages. They do not establish general resistance to untrusted instructions.

### Local stand-in shops

Real retail sites commonly block automated browsers, so `local-tabs-*` tasks use three small shops controlled by this repository. The runner starts `bench/stores/serve.mjs` on free loopback ports only when one of those tasks is selected, replaces `{shopA}`, `{shopB}`, `{shopC}` and `{searchEngine}` in its task, and stops the servers afterwards. They measure the multi-tab journey mechanics and a model's reading and product matching on pages we control, including exact catalogue product, variant and cents checks. They do not show how a model behaves on a real store; the owner checks that by hand in a normal browser. Run `node bench/stores/serve.mjs` to inspect the shops.

Answers are checked by pattern, not judged for quality, and live sites change, so a failure is a prompt to read the trace, not a verdict.
