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
npm install
npm run build
```

Then open `chrome://extensions`, switch on **Developer mode**, choose **Load
unpacked** and pick the `extension` folder.

After changing source files, run `npm run build` and press the reload arrow on
the extension's card. `npm run watch` rebuilds on every save. Tabs that were
already open keep the old page script until refreshed.

## Layout

```
src/lib.js                 helpers shared by the panel and the page script
src/glow.js                light and specular motion shared by the panel and page layer
src/content/               the page script, one file per job:
  index.js                   answers the panel's messages
  dom.js                     element references, describing elements, risk of a click
  tools.js                   the model's page tools, extract included
  edits.js                   sanitizing model-written HTML, the undo journal, peek
  pageindex.js               the page index, and the reading tools as queries on it
  loads.js                   finding what added HTML or CSS would fetch from other websites
  area-select.js             selecting an area: the box, the words and elements inside it
  recorder.js, ui.js
src/panel/                 the side panel:
  main.js                    the conversation: sending, one thread per tab, start-up
  agent.js                   the agent and its tools put together
  grants.js                  what runs without asking, and lasting approvals
  approve.js                 asking before the model acts, by kind of request
  engine.js                  Pi model connection and prompts
  tools.js                   tool definitions the model sees
  tab.js                     talking to the page in the current tab
  chat.js, tables.js, cards.js   what appears in the chat
  state.js, store.js         what the panel knows, and the one way into storage
  views.js, dom.js, urls.js  views and menus, DOM helpers, addresses
  theme.js                   matching the panel colours and typeface to the page
  slash.js                   /name in the message box: pick a skill or routine
  providers.js, providers-ui.js      providers and models; choosing one
  routines.js, routines-ui.js        routines: recorded steps saved to repeat
  agentskills.js, agentskills-ui.js  agent skills: reading SKILL.md, using one
  memory.js, traces.js, history.js, history-ui.js, settings.js
  mcp.js                     client for remote tool servers
  destinations.js            sending extracted tables
tools/<name>/              one folder per tool: tool.json, page.js, panel.js (see tools/README.md)
src/generated/             the tool wiring build.mjs writes from ./tools; not in git
bench/                     the benchmark: tasks, runner, report
skills/<name>/SKILL.md     built-in agent skills, bundled into extension/skills.json
static/                    copied as it is: manifest, background.js, panel.html/css, icons
extension/                 what Chrome loads; all of it is built, none is in git
build.mjs                  builds static/ and src/ into extension/
scripts/package.mjs        builds the Chrome Web Store zip into dist/
test/                      unit checks, and a browser test against a scripted fake model
```

Built on [Pi](https://github.com/earendil-works/pi): `pi-ai` for the model
connection and `pi-agent-core` for the agent loop.

## Test

```
npm run build
npx playwright install chromium   # once
npm test
```

`npm test` first runs `test/unit.mjs` (the parsers and other parts that need no
browser; `npm run test:unit` runs only those, in under a second). It then loads
the built extension into Chromium and drives it against a fake
model, a local test page, a mock tool server and a mock destination. Run
`node test/e2e.mjs --headed` to watch. Set `HARNESS203_CHROME` to the path
of a Chromium binary to use a specific one.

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
`node test/creator-demo.mjs` after building to exercise six searches,
a batched extract, progressive lead cards, filters and export in disposable
Chromium. Set `HARNESS203_SHOTS` to a directory to save the 320, 360 and
470 px panel screenshots.
The scripted model and intercepted Tavily and social requests use no
account. The extension icon stands in for a profile image and post
thumbnails. The test checks automatic loading before the extract finishes,
deduplication across batches, filtering, cancellation, mismatched accounts,
redirects, unrelated image hosts and unavailable previews.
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

- **Something else** covers any OpenAI-compatible endpoint, such as LM Studio.
  Its address goes under **Advanced**.
- **Ollama** refuses requests from browser extensions by default. Quit it and
  start it with `OLLAMA_ORIGINS="chrome-extension://*"` set.
- Small models struggle with tools. Start with a capable model so that a
  failure tells you about the harness, not the model.
- **Pictures.** `readsPictures` in `src/panel/providers.js` decides whether a
  model is sent pictures: what the provider's model list says where it says
  (OpenRouter does, saved as `sees` on the provider), yes for Anthropic, by
  model name for OpenAI, and no for anything else, including Ollama.

## What the model can do to a page

| Tool | Does |
|---|---|
| `search_page` | Grep for the page: only the blocks of text that match, each with a reference and its neighbours |
| `find_lists` | The page's lists, found by shape, each with the rows and fields `extract` needs |
| `read_text`, `page_map` | The page's words as Markdown, in parts; its headings with the size of each section |
| `read_page`, `query` | What can be acted on, by role and name (or, with view "structure", the outline of every part); find elements by CSS selector |
| `find` | Find a button, link, field or text by the words on it |
| `wait` | Wait for words or an element to appear or go away, or for the page to stop changing |
| `open_page`, `go_back` | Go to an address in the current tab; go back. Another website needs the user's approval |
| `look` | A picture of the part of the page that is showing, for charts, photos and layout. Only for models that read pictures |
| `extract` | Pull a list or table out as rows and columns, scrolling to collect lists that load as you go |
| `scroll` | Scroll the page or a scrolling area |
| `edit` | Change an element's text, HTML or attributes, or remove it |
| `insert_html`, `insert_css` | Add content; add a stylesheet |
| `click`, `type` | Click an element; fill a field. Each needs the user's approval, unless the user chose not to be asked on that site |
| `remember` | Save a short note for future chats |
| `read_table`, `add_columns` | Read the rows of a table `extract` or `make_table` made in this chat; add columns to it. Panel only, no approval |
| `make_table` | Show a table of the model's own results, with Copy, CSV and Send. Panel only, no approval |
| `show_html` | Show a card of sanitized HTML in the chat, with Copy HTML. Panel only, no approval |
| `use_skill` | Load an agent skill's instructions. Asks the user once |

After a click or typing the panel waits for the tab to finish loading and for
the page to stop changing (no additions or removals for 350 ms, capped at 3
seconds), and tells the model when it has landed on a different page.

Approval is decided in `src/panel/approve.js`. Every request names its kind
(`act`, `open`, `server`, `skill`, `routine`, `note`, `load`, `tool`), and the `FREE` table there
holds one rule per kind for when the question is skipped. The page script
classifies each click or typing by the words on the control (`riskOf` in
`src/content/dom.js`): spending money, deleting, sending, or a private field.
Those always ask. Other clicks and typing skip the question when asking is
switched off, during an approved routine run, or on a site listed in
`settings.trusted`. Tool-server calls skip their question only when the server
has "ask first" off, or for the rest of a turn in which the user allowed a
skill that names that server.

In a long chat, `trimOldLooks` in `src/panel/engine.js` replaces page reads
(`read_page`, `read_text`, `search_page`, `page_map`, `find_lists`, `query`, `find`, `look`) from earlier requests with a one-line note, all
but the latest one. The stored conversation is not changed. It never alters a
message from the request in progress: Claude models tie their saved reasoning
to the exact messages before it, and Anthropic answers 400 ("Invalid
`signature` in `thinking` block") if those are rewritten. For the same reason,
when it trims it also leaves out the reasoning blocks from earlier requests.

It works on the top-level page of the current tab. Switch on **Show technical
details in the chat** in settings to open a step and see exactly what was sent
and returned.

Model-written HTML is sanitized before it reaches a page: no scripts, no event
handlers, no script links, no forms that post elsewhere.

## Extracting lists

The model works out which elements are rows and where each field sits, and the
rows are then read from the page exactly, not retyped by the model. Lists that
load as you scroll are scrolled from top to bottom and each row is kept once.

Cells that begin like a formula get a leading apostrophe on Copy and CSV, so a
spreadsheet shows them as text.

Each table gets a name for the chat (`t1`, `t2`, …), given to the model in
`extract`'s result. `read_table` returns rows as JSON objects with `#` holding
the row index (50 by default, at most 200 per call), and `add_columns` adds or
overwrites columns keyed by row index, at most 500 characters a value. The
table in the chat is drawn again in place, and Copy, CSV and Send use the new
columns. Tables live in panel memory with the conversation for that website,
and go when the chat is cleared.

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

## Agent skills

An agent skill is a folder with a `SKILL.md`: a header between `---` lines,
then Markdown instructions for the model.

```
---
name: tidy-recipe
description: One sentence: what it does and when to use it.
servers: Recipes
---
Instructions…
```

`name` is lowercase letters, digits and hyphens (at most 64), `description` at
most 300 characters, and the body at most 20,000. `servers` is an optional
comma-separated list of tool-server names, matched without regard to case
against the servers saved under Tools. A name ending in `?` is optional: the
skill loads without it, and is told which optional servers are connected. Other header keys are ignored, so
skills written for other tools load unchanged. `parseSkill` in
`src/panel/agentskills.js` reads it.

The built-in skills are `skill-builder` and `find-local-creators`. Only the
creator skill needs Tavily. `skill-builder` has the model ask what the task
is, write a skill, and call `save_skill`. That tool (`saveSkill` in
`src/panel/agentskills-ui.js`) runs the text through `parseSkill`, refuses a
name already in use, and shows the same review card as a file, in the chat.
Nothing is saved unless the user presses Keep this skill.

Skills can also be started from a selected area: **Skills ▾** in the prompt box
lists the switched-on skills, and picking one sends a message starting
`[Use skill] <name>` with the selection, which counts as allowing it once.

**To add a built-in skill**, create `skills/<name>/SKILL.md` and run
`npm run build`. The build parses every skill, stops with the file name if one
is invalid, and writes them all to `extension/skills.json`, which the panel
loads at start. Write the body as instructions to the model. Name a server's
tools by their own names and say that the panel puts the server's name in
front (`recipes__search`). No code change is needed.

The model sees one line per switched-on skill in the system prompt and calls
`use_skill` to load one. That asks the user once, whatever the servers' "ask
first" setting, and then lets that skill's own servers skip their per-call
question until the turn ends. A skill whose server is not connected is listed
as such, and `use_skill` tells the model to ask the user to connect it instead
of returning the instructions.

## Traces

Every run is recorded: what was asked, the page, the model, each step with
what was sent and what came back, approvals, errors, timing and token usage.
The last 50 are kept. Under settings, in
**Extras**, you can see the recent ones, download them all as one JSON file,
clear them, or switch recording off.

Traces exist so that failures can be studied: a step that failed, a selector
that matched nothing, a model that gave up. They stay on the device unless
downloaded. They contain text from the pages worked on, and never keys, so
read one before sharing it.

## Tool servers

The Tools view takes remote tool servers that speak MCP over HTTP. Their tools
join the page tools in the same conversation. Each call to a server is shown
for approval unless "ask first" is switched off for it.

## Privacy details

- The extension contacts only the model endpoint, tool servers and
  destinations the user configures. The tracing hooks in the Pi libraries are
  left switched off.
- Keys are stored in Chrome's extension storage, unencrypted. Web pages, and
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
| `ci.yml` | Builds, then runs the unit checks and the browser checks |
| `security.yml` | Known flaws in dependencies (`npm audit`), package signatures, new risky dependencies in a pull request, CodeQL analysis of the code and of the workflows, and `scripts/check-bundle.mjs`, which fails if the built extension contains `eval`, `new Function` or a script loaded from the network |

The security workflow also runs weekly. Dependabot opens update pull requests weekly. Neither workflow has secrets; the benchmark is never run on GitHub because it costs money.

## Adding a tool

A tool is a folder in `tools/`. Add the folder, run `npm run build`, and it is
wired in: the model's tool list, the page script, the manifest's permissions.
No other file changes. `tools/README.md` has the layout, every field of
`tool.json`, what `page.js` and `panel.js` are handed, and the rules. Copy
`tools/save-images` for a tool with both halves, or `tools/video` for the
smallest one.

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
- **Questions and browser UI.** The default saves `autoApprove: true` and clicks ordinary Allow buttons; `--ask` saves it as false while still answering those cards. It always declines a card that says it spends money and records a failed row. Use `--headed` to show the browser. If a site shows a known bot-block page before the prompt, its row is `blocked-by-site`; for comparison tasks, a row becomes `blocked` only when every failed check depends on one or more runner-recorded blocked stores. Blocked rows and harness errors are excluded from pass rates.
- **The key** is read from `~/.harness203-key` (or the file named in `HARNESS203_KEY_FILE`), as `npm run try` does. It is never printed or saved.
- **Each run** is saved in `bench/results/` (not kept in git) with its full trace.
- **The report** is `bench/report.html`: for each model, tasks passed, time for each run, model calls, tokens, tool calls that failed, and expected tools that were never called; then every trace, step by step.

Price verification proves only that a price displayed in a store-labelled table cell appeared somewhere on that store's page during the run. It cannot prove the price belongs to the named product, seller, or variant; nor does it catch an invented price that happened to occur in the bounded sample. Those remain a person's judgement. Pass rates on these comparison tasks are therefore not a model ranking by themselves.

The catalogue rule is backed by `bench/corpus/tables.json`; change the rule only together with a corpus case. Add any table a reviewer or a live run disputes, and run `node bench/run.mjs --self-check` (or `--corpus` to print every verdict). Redaction cannot identify path-embedded tokens such as `/reset/<token>/confirm`, which remain a known limit.

### Local stand-in shops

Real retail sites commonly block automated browsers, so `local-tabs-*` tasks use three small shops controlled by this repository. The runner starts `bench/stores/serve.mjs` on free loopback ports only when one of those tasks is selected, replaces `{shopA}`, `{shopB}`, `{shopC}` and `{searchEngine}` in its task, and stops the servers afterwards. They measure the multi-tab journey mechanics and a model's reading and product matching on pages we control, including exact catalogue product, variant and cents checks. They do not show how a model behaves on a real store; the owner checks that by hand in a normal browser. Run `node bench/stores/serve.mjs` to inspect the shops.

Answers are checked by pattern, not judged for quality, and live sites change, so a failure is a prompt to read the trace, not a verdict.
