# Architecture

harness203 is a browser assistant, built as one unpacked Manifest V3 extension
in plain JavaScript, with no UI framework. It has three pieces that run in
three different places and talk only by messages. This document describes the
extension as built; `README.md` covers how to use it, and `DEVELOPMENT.md` how
to build and test it.

## The three pieces

| Piece | Source | Runs in | Owns |
|---|---|---|---|
| **Side panel** | `static/panel.html`, `static/panel.css`, `src/panel/*.js` | An extension page in Chrome's side panel | Chat, docs and settings UI, the agent loop, the model connection, tool-server connections, approvals, sending tables to destinations, memory, routines, agent skills, history, traces |
| **Page script** | `src/content/*.js` | The top frame of every web page (and injected lazily on demand into visible cross-origin frames when asked), in the extension's isolated script world | DOM tools (including open Shadow DOM & same-origin iframes), element references, sanitizing, the undo journal, area selection, the step recorder |
| **Background worker** | `static/background.js` | The extension's service worker | Opening the panel and locking storage away from pages |

```
                       Chrome extension storage
             (providers, servers, settings, memory, routines, skills, history, traces)
                         ^
          reads, writes  |
                         |
  model endpoint <--> SIDE PANEL        BACKGROUND WORKER
  tool servers   <--> agent loop        (opens per-tab panel,
                         |    ^          locks storage)
       tool calls, select |    | selection,
       start, peek, undo |    | rec steps
                         v    |
                       PAGE SCRIPT
                         |
                         v
                    the web page
```

Two placement decisions shape everything else:

- **The agent loop lives in the panel, not the worker.** Chrome stops idle
  service workers, which would cut off a long model reply. The worker is kept
  stateless so that being stopped costs nothing.
- **The page script is always present.** It is declared in the manifest, so it
  loads with every page. If a tab was open before the extension was loaded,
  the panel injects the script on first use.

The page script cannot read extension storage. The worker sets the storage
area to trusted contexts only, which keeps API keys out of reach of anything
running inside a web page.

## Messages

Every message is an object with a `type` field. Every reply is
`{ ok: true, ... }` or `{ ok: false, error }`.

**Panel to page script** (sent to the top frame of the current tab)

| `type` | Effect |
|---|---|
| `ping` | Returns the page's URL and title, plus `brief`, `offer` and `has` when asked |
| `theme` | Reads computed colours and typeface from the page for "Match the page" |
| `settle` | Waits until page mutations quiet down after a click or typing |
| `tool` | Runs one DOM tool with the model's arguments. Returns its text result for the model, and one plain sentence about what it did for the chat |
| `describe` | Says what an element is in plain words, for an approval question |
| `point` | Outlines the element an open approval question would act on, or clears it. A tool's outline (click_at, upload_file) does not scroll the page |
| `routine:find` | Finds a recorded routine step's element by kind, label and selector hint |
| `areaSelect:start`, `areaSelect:clear` | Starts the drag-a-box mode; removes selection outlines |
| `peek` | Shows the original page while held, then the edited page again |
| `reset` | Undoes every chat edit and empties the journal |
| `rec:start`, `rec:stop` | Starts and stops recording the user's own steps |
| `status` | Returns the edit count, recording state and peek state |

**Page script to panel** (the worker ignores these)

| `type` | Effect |
|---|---|
| `areaSelect:done` | Delivers a finished selection, with the prompt typed at the rectangle |
| `rec:step` | Reports one step the user took while recording |

## A chat turn

1. The panel asks the page script for the page's title and URL and puts them at
   the top of the message, followed by saved notes (see Memory) and any
   selected areas.
2. The panel hands the message to Pi's `Agent` (`pi-agent-core`), which streams
   the conversation to the provider of the model in use through `pi-ai`.
3. When the model calls a page tool, the panel sends a `tool` message to the
   page script, which runs it and returns a text result. Tools run one at a
   time.
4. Chat and routine replay call `executeAction()` for `click`, `type` and
   `press_key`. It calls `approve()`, which consults `grants.js` and waits for
   a card when required. It passes the same target and any element binding to
   `tab.js` for dispatch and waits for the page to settle. Pi emits the tool
   events for chat. The executor returns the result or throws an error.
   Even when a card is skipped, a successful inspection binds the action to
   the observed element. When the card names an element, its approval is bound to that exact
   live element and description; a redraw makes the call stop without acting.
   An identical control redrawn as a new element is accepted only when the call
   named it by a selector that matches exactly one element and what the card
   described (kind, label, destination, risk) is unchanged; this cannot see a
   changed click handler behind the same label.
   An untargeted key approval is bound to the focused control (or to having no
   focused control), without adding that detail to the card's wording.
   A declined call is returned to the model as an error.
5. Steps 2 to 4 repeat until the model stops calling tools.

**Validating a target.** `bindTarget()` captures the pinned tab or an explicit
attachment, its frame, the content script’s random per-document ID and the
full URL. Detaching and adding a tab again creates a different attachment.
The content script checks the ID and URL before handling bound messages,
including after a reload or a route change on the same site. The panel checks
again before accepting a read. A lost reply to a bound action never triggers
automatic reinjection and a second attempt.

Stop cancels the run, including a pending approval. A tab closing, navigating
or being detached also dismisses its pending card. Cleanup removes the outline
and listeners. A late answer cannot grant permission or start the action.
Stop cannot undo an action already sent to the page.

Navigation uses the tab and landing checks in `tab.js`. For a blank or restricted
source where Chrome cannot run a content script, navigation checks the tab ID
and URL alone. Edits ask about external loads after the content script
inspects the change. Packaged tools still ask
their own questions through the SDK. These paths share target checks and
cancellable approvals without going through `executeAction()`.

The conversation is held in memory in the panel and is not saved. Switching
model mid-conversation keeps the messages and continues on the new model.

**What the user sees.** Each tool call is one line in the chat. While it runs
the line is generic ("Changing the page"). When it finishes, the page script
supplies the exact sentence ("Changed the text of the heading “Welcome”"),
built from what the element is and what it says. Element references, selectors
and tool names are for the model only; they appear in the chat only when
"Show technical details" is switched on.

## Panel navigation

`src/panel/views.js` keeps a short, in-memory list of sections and scroll positions.
Back closes a single open editor through its Cancel action, then returns to the
previous section. Reopening a section already in the list trims the path. Chat
clears it. The Tools form restores its search, list position and focus when
cancelled. Leaving Tools or Settings cancels pending sign-in so a late callback
cannot connect an account after navigation.

## Conversations

Each tab has a side panel of its own, and each panel holds one conversation.

`static/background.js` opens a panel for the tab the toolbar button is pressed
on, at `panel.html?tab=<id>`, and switches the window-wide panel off. Chrome
keeps one panel page per tab and shows the right one as tabs change. A panel
pinned this way (`fixedTab` in `src/panel/tab.js`) only ever talks to its own
tab, so a run carries on in its tab while another tab is in front, and two tabs
on the same website do not share a chat. Pages send `areaSelect:done` and
`rec:step` to every panel; each panel answers only for its own tab. A panel
whose tab is in the background does not take a picture of it (`look`), since
that would pull the tab forward.

The conversation stays with the tab from page to page and site to site, until
New chat or until the panel closes. What the user allowed "for this chat" (a
skill, a tool server) is narrower: it ends when the tab moves to another
website. Settings, memory, history, traces and routines are in storage and
shared by every panel; history and traces are written under a lock
(`navigator.locks`) so that two panels saving at once lose nothing.

**Attaching other open tabs.** From the bottom-bar tab button (`+ Tabs`) or
`/tabs`, the user can attach up to 8 other open web tabs in the current window
as reference chips (`src/panel/tabs-ui.js`). The list of open tabs is
shown only to the user and never sent to the model. Attached tabs live in panel
memory only (`state.attachedTabs`) and stay across turns until detached via
their chip, closed, moved to another site (origin-pinned auto-detach with a
quiet note in chat), or cleared by **New chat** or closing the panel. When no
extra tab is attached, no extra tab queries run and the tool schemas and prompt
are identical to single-tab mode. When at least one tab is attached, the 8
read tools plus `click`, `type`, `press_key`, `hover`, `scroll`, `wait`,
`open_page`, and `go_back` accept an optional `tab: "t<id>"` parameter.
`content.js` is injected lazily only into tabs the model actually uses, and
every result is cleaned with `MARKER_SPOOF` (`src/panel/tame.js`) and wrapped
with an untrusted-content banner naming the tab and its origin. Edits, file and
coordinate tools, console and network diagnostics, and folder tools stay
locked to the active pinned tab. Actions use the destination site's ordinary approval rules.
After an approved cross-site `open_page`, an attached tab is re-pinned only if
it lands on the exact approved site; any other redirect detaches it. A
click or `go_back` that crosses sites also detaches, and its result does not
reveal the unapproved landing's title or address. A
routine's approval covers an attached tab only while that tab is on one of the
routine's own sites.

## Providers and models

A provider is `{ id, name, api, baseUrl, apiKey, models }`: one account or app
and every model it offers. The model in use is `{ providerId, modelId }`,
picked from the menu in the message box, which has a search box once there
are many. If that choice no longer exists, the first model of the first
provider is used.

The provider picker, saved accounts and model menu share one set of icons
bundled under `static/icons/providers/`. The panel matches a provider's API
and address to a preset. A custom endpoint keeps the plug icon even if the
user gives it a familiar provider name.

After accepting the terms without a configured model, the user sees a focused
version of the provider form in Settings. **Skip for now** cancels the draft
and returns to Chat. The empty chat can reopen the same form. There is no
separate completion flag. A saved provider with an active model gets the
user straight to Chat on the next open.

The panel offers [OpenRouter sign-in](https://openrouter.ai/docs/guides/overview/auth/oauth)
alongside manual setup. Only a click starts sign-in. OpenRouter and hosted MCP
connections share `src/panel/pkce.js`, which generates a fresh verifier and state,
opens Chrome's sign-in window and checks the callback against that attempt.
Switching providers or leaving Settings cancels the pending OpenRouter attempt.

`providers.js` exchanges the code and verifier directly at OpenRouter's
`/api/v1/auth/keys`. The panel stores the resulting API key with the provider
and marks it with `auth: 'openrouter'`. The editor keeps this key out of form
fields and fixes the endpoint to OpenRouter. Model discovery can fail without
blocking setup because Auto is known in advance. Connecting sends no chat prompt.
Reconnecting replaces the local key only after success. The user can revoke
old keys separately on OpenRouter.

`src/panel/providers.js` holds the presets and asks a provider for its model
list: `GET <address>/models` for OpenAI-compatible endpoints, `GET /v1/models`
for Anthropic, following `has_more` and `last_id` when the list comes in
pages. The provider form loads the list when a key or address is entered.
**Local model** lists Ollama, LM Studio and llama.cpp. The picker never scans
ports. Selecting a server in the dropdown or pressing **Find models** loads
its catalog. A local endpoint with a key can use **Custom endpoint**. These
servers share the OpenAI Chat Completions adapter and the usual Pi tool loop.
**Test connection** sends a fixed prompt without page context. The
[ChatGPT callback and Codex experiments](docs/local-model-bridge.md) are
outside the extension bundle. Both setup and the chat menu show the
whole catalog in a scrollable list. Filtering only changes the visible choices.
Changing the endpoint invalidates previous results, and a refresh keeps the
selected model if the provider still offers it.
`pickStart` chooses the model a new provider starts on: `openrouter/auto`
(shown as "Auto") for OpenRouter, the newest known Claude model for
Anthropic, otherwise the first listed model that is meant for chat. Earlier versions stored one "profile" per
model; these are regrouped into providers the first time the panel loads.

`src/panel/engine.js` turns a provider and one model into a Pi model. It
supports two connection types: OpenAI-compatible chat completions, and
Anthropic messages.
The panel is built with code splitting, because Pi loads each connection
type's code on first use and a single-file bundle leaves part of it
uninitialised.

## Page tools

Defined for the model in `src/panel/tools.js`, carried out in `src/content/tools.js`.

| Tool | Does | Needs approval |
|---|---|---|
| `read_page` | Lists what can be acted on, by role and name, under the page's headings. With view "structure", returns the indented outline of every part, for editing | No |
| `search_page` | Returns only the blocks of text that match a pattern, each with a reference, its heading and its neighbours | No |
| `read_text` | Returns the page's words as Markdown, without menus, sidebars, footers, cookie banners, breadcrumbs, share bars and skip links, in parts | No |
| `find_lists` | Returns each run of like items with its row selector, fields and a sample row | No |
| `page_map` | Returns the headings with how much text, how many rows and items sit under each | No |
| `query` | Finds elements by CSS selector | No |
| `extract` | Reads a list or table as rows and columns, optionally scrolling to collect it all | No |
| `scroll` | Scrolls the page or a scrolling area | No |
| `look` | Sends the model a picture of the part of the page that is showing. Offered only while “Let the model look at the page” is on in Settings; `/look` asks for one | No |
| `video` | Says where the page's video is, or moves it. Offered only when a video is showing. In `tools/video` | No |
| `save_images` | Saves pictures from the page to the Downloads folder, optionally resized or converted. In `tools/save-images` | Always |
| `upload_file` | Opens Chrome's native file picker for an `<input type="file">` so the user chooses the file directly (model never names a path). Offered only on sites with real mouse & keyboard enabled. In `tools/upload-file` | Always |
| `click_at` | Sends a real mouse click at viewport `(x, y)` coordinates. Offered only on sites with real mouse & keyboard enabled. A point on our own interface (such as the area box) is refused before any question, and again if it turns up there after Allow; outline marks ignore the pointer, so they never cause this. In `tools/click-at` | Always |
| `read_console` | Reads redacted console messages recorded while watching this tab. Offered only while watching. In `tools/console` | Always |
| `read_network` | Reads redacted network request metadata recorded while watching this tab (no cookies, auth headers, or bodies). Offered only while watching. In `tools/network` | Always |
| `edit` | Sets text, HTML or an attribute on one element, or removes it | No |
| `insert_html` | Adds HTML before, after or inside an element | No |
| `insert_css` | Adds a stylesheet; rejected if it parses to no rules | No |
| `click` | Clicks an element | Yes |
| `type` | Fills a field, optionally pressing Enter | Yes |

**Element references & embedded frames.** Each element a tool returns gets a short reference
such as `e12`. References are kept in memory in the page script, never written
into the page, and are lost when the page reloads. Tools accept a reference or
a CSS selector (including `>>>` shadow/frame-piercing selectors). Open Shadow DOM
and visible same-origin iframes are traversed directly inside the top frame's page
script (skipping hidden, tiny, and known ad-network frames). Visible cross-origin
iframes are discovered on demand only when the top page reports having them,
injected lazily via `chrome.scripting.executeScript` (so ad frames never load the
page script), listed in the page brief and `read_page`/`page_map`, addressed via
`frame: "f<id>"` or `f<id>:eN` references, and always returned with explicit
origin and untrusted-content attribution. Frame lists and edited-frame sets are
tracked per tab so tab switches never leak frame IDs and Undo reaches every edited
frame.

**Opt-in real mouse & keyboard control and tab watching (CDP).** Off by default: real
input is turned on one site at a time, and watching is started by the user. Chrome does
not allow `debugger` as an optional permission (it silently drops it), so the tools that
need it declare `"permission": "debugger"` and the extension holds it from install.
Managed solely in `src/panel/cdp.js`.
- **Per-site real input (`settings.realInputSites`):** Turned on per site in Settings →
  Permissions. On enabled sites, `click` and `type` verify nothing covers the target
  element (`hitCheck`), resolve exact nested-frame offsets via Chrome's live frame tree
  (`Page.getFrameTree` + `DOM.getFrameOwner` + `DOM.getBoxModel`), and dispatch real
  mouse/keyboard events directly (no blind double-click retry; typing never clears a
  field before attach succeeds and restores the previous value on error). Also unlocks
  `click_at` and `upload_file` (which opens Chrome's native file picker so the user
  chooses the file and the model never supplies a filesystem path). Detaches at the end
  of each turn unless the user is watching the tab.
- **Per-tab error & network watching:** Started explicitly by the user under Settings →
  Extras or with `/watch` before reproducing an issue. The Settings control, slash command,
  and Watching chip beside the tab name share one per-tab state; the chip shows the recorded
  error count and stops watching when pressed. Watching also stops automatically when the user
  presses Stop, closes the panel, or navigates the tab to a different site (wiping recorded
  buffers immediately so activity from another site is never mixed in). When no site
  uses real input and no tab is being watched, the debugger is detached from every tab
  (`detachIfUnused`), so Chrome's "debugging this browser" banner does not linger. Captures bounded, redacted
  console messages and network metadata (stripping cookies, sign-in headers, tokens,
  JWTs, API keys, and marker-spoofing brackets) and exposes `read_console` and
  `read_network` (each always asking approval before sending to the model).
- If Chrome DevTools is already open on the tab, `attach` fails cleanly and tells the
  user to close DevTools first.

**Sanitizing.** HTML the model writes is untrusted, because the model may have
been steered by the page it read. It goes through DOMPurify, with forms that
post elsewhere, frames and redirects also removed. This is done in two passes:
the model's HTML is first reduced to a clean string, and the nodes that reach
the page are parsed from that string. A single pass is not safe here. Chrome
registers an inline event handler when HTML is parsed, and removing the
attribute afterwards from the isolated world does not unregister it.

**Extracting lists.** The model supplies a pattern: a selector for the rows,
and for each column a selector inside the row, optionally with `@attribute`.
The page script reads every matching row itself, so a long list is exact and
costs no model output. With `scroll` set, it finds the nearest scrolling
ancestor of the first row, walks it from top to bottom, keeps each distinct
row once, waits at the end for more to load, and puts the scroll position back.
It stops at the row limit (2,000 by default, 10,000 at most) or after 45
seconds. The model receives only a count and the first three rows; the full
table travels in the tool result's details to the panel, which shows it with
Copy and Download CSV. Cell values are untrusted text, so those that begin like
a formula are prefixed with an apostrophe on export.

**Table tools.** The panel keeps each extracted table for the chat under a
name (`t1`, `t2`, …), unique within that website's conversation, and
`extract`'s result tells the model the name. Two panel tools work on it:

- `read_table({ table, offset, limit })` returns rows as JSON objects keyed by
  column, with `#` holding the row index; 50 rows by default, 200 at most.
- `add_columns({ table, columns: { name: { rowIndex: value } } })` adds or
  overwrites columns, values cut to 500 characters. The table card in the chat
  is drawn again in place, and Copy, CSV and Send read the table when pressed,
  so they include the new columns.

`make_table({ columns, rows })` makes a table from the model's own results (at
most 200 rows and 30 columns, cells cut to 500 characters). It gets a name in
the same series and is shown, copied, sent and extended exactly like an
extracted table.

None of these asks for approval: they change only the panel's copy, never the
page or anything outside. Values from the model are treated like scraped cells:
rendered as text and guarded on export. Tables live in panel memory with the
conversation; when there are none, the tools say so and ask for a new extract.

**Undo and peek.** Each change records an undo and a redo step in a journal
held in the page script. "Undo changes" plays the journal backwards and empties
it. "Hold to peek" plays it backwards while held and forwards on release.

**Cards.** `show_html({ html, title })` shows model-written HTML as a card in
the chat, with a Copy HTML button. It is cleaned as described under Trust
boundaries and drawn in a shadow root with its height capped. No approval: it
is shown in the panel only.

## Selecting an area

1. The panel sends `areaSelect:start`. The page script dims the page and tracks a
   dragged rectangle. Its own UI lives in a closed shadow root on one plain
   `<div>` on `<html>`, so page styles cannot reach it and page scripts cannot
   reach into it: only the content script holds the root. It is a `div`
   because a page can define a custom element under any hyphenated name, and
   its constructor would run when we made one. The content script knows that
   element by the object it made (`claimHost` in `src/content/dom.js`), claimed
   only once its closed root is attached, never by a tag name: a page can
   write `<harness203-ui>` (the old tag) or any other, and what it writes is
   read, named and asked about like the rest of the page. Only the host and what is inside its shadow root
   count as ours; anything a page puts into the host element itself does not.
   If a page takes the host away, the content script empties it and ends any
   selection in progress before making a new one, so an old host the page puts
   back is an empty shell: the element is page content, and nothing that was in
   its shadow root is read, named or clicked. The area box acts only while it
   sits in the live host. Every property of the host is set with
   `!important` from inside its shadow root (`all: initial !important`, then
   its position and `pointer-events: none`), so a page's styles cannot move,
   scale, fade or hide it, or make it catch the pointer. The host belongs
   directly on `<html>`, where no element of the page's can carry it along
   with its own transform or opacity: each time anything of ours is shown or
   an outline is placed again, a host the page moved goes back there first,
   and while an outline, the veil, the box or the recording badge is showing,
   the document is watched so a moved host goes back by the next frame. A
   page that keeps moving it away gets no fight: after 5 put-backs in 2
   seconds we stop and take the outline, veil and box away. A transform on
   `<html>` itself carries our host too, so each outline is placed in the
   host's own coordinates; if it still does not sit on its target (rotated,
   skewed or in perspective), it is hidden rather than shown beside it.
2. On release it takes two things from the rectangle. The **words inside it**,
   read from the page's text line by line (`wordsIn`): a piece of text counts
   when most of its lines sit in the box. And the **elements** that sit at
   least 60% inside it, at most 40, which are outlined and give the model
   references to act on.
3. A prompt box opens beside the rectangle with these actions:
   - **Ask** sends `areaSelect:done` to the panel, which submits the prompt as a chat
     message scoped to those elements.
   - **Skills ▾** lists the switched-on agent skills. The page script cannot
     read storage, so the panel sends `[{ name, title, servers }]` with
     `areaSelect:start`; with none, the button is not shown. The menu works with Tab
     and the arrow keys, and Escape closes it. Picking one sends `areaSelect:done`
     with `action: 'skill'`; the panel submits a message scoped to the
     selection whose first line is `[Use skill] <name>`, followed by any typed
     text or "Run it on the selection." The pick counts as allowing that
     skill once for that turn.

The model is told the words inside the box first, as what the user means, and
the elements second. Elements are whole parts of the page and often reach
beyond the box; a box drawn over half of a long block would otherwise hand the
model the whole block. The selection is still not the box's pixels: a picture
taken with `look` shows the whole visible page.

## Matching the page

With “Match the page” on in Settings (off by default), the panel takes its colours and typeface from the page in view. The content script answers `theme` with what the browser computed for the page: its background, the text colour and font of its first real paragraph (then a heading, then the body), and candidates for the site's own colour in this order: the `theme-color` it declares, the fill of a button, the fill of its header, a link. `src/panel/theme.js` turns those into the panel's CSS variables, and does it again whenever the tab or its page changes. The site's colour becomes the accent and tints the panel's header.

The page does not get to write into the panel's stylesheet. Colours are parsed to three numbers and rebuilt, and the font name is cut down to letters, spaces, commas and quotes. Readability is enforced in the panel: text that would have a contrast under 4.5 on the page's background is replaced by black or white, and the accent is moved towards the text colour until its contrast reaches 3. So a page cannot make an approval question unreadable. Colours given as anything other than `rgb()` are not understood; when the background is one of those the panel keeps its own look. A page's web fonts are not loaded in the panel, so only fonts already on the computer show.

## The border light

An electric amber light travels round the panel, the message box, each approval card, and the ask box that appears on the page after an area is selected. `src/glow.js` is shared by the panel and the page layer. The perimeter light moves like a small weight pushed against drag (`move()`), accelerating, brightening and stretching a tail when a turn runs and coasting back down when it stops, placed evenly by distance (`along()`). The same loop runs a damped spring (`spring()`) that angles the metallic specular reflection across the Zap mark and casts a subtle edge sheen onto hovered interactive cards and the composer. One animation loop drives everything and pauses when hidden or when reduced motion is preferred.

## Tool servers

`src/panel/mcp.js` is a small client for remote tool servers that speak the
Model Context Protocol over HTTP. On connect it initializes a session and
lists the server's tools. The panel wraps each one as an agent tool named
`<server>__<tool>` and adds it beside the page tools. Calls go straight from
the panel to the server, with a bearer token and any extra headers that are
saved. Each call shows an approval card unless "ask first" is switched off for
that server, or an agent skill the user allowed in this turn names it (see
Agent skills).

Setting one up is helped by `src/panel/mcp-setup.js`, pure functions with no
page, `chrome.*` or network, and `src/panel/servers-ui.js`, the Tools view.

- **Library.** `src/panel/integrations.js` groups apps by task and binds setup
  to a bundled endpoint. The library and its SVG symbols work offline. Opening
  Tools does not contact suggested apps. Configured servers still reconnect
  when the panel starts. Each connection starts with **Ask first**.
- **Hosted sign-in.** For providers supporting dynamic registration,
  `src/panel/mcp-auth.js` registers a public client
  for the chosen provider and this installation's Chrome callback. Chrome
  opens the provider's sign-in window. The panel checks the callback, random
  state and any issuer, then exchanges the code using PKCE S256. The resource
  and endpoints come from the bundled entry. There is no client secret.
  Cancel discards late results. The panel refreshes expiring access under a
  per-connection Web Lock. A request that fails is never automatically replayed.
  Disconnect removes local credentials. Revoking access at the provider is separate.
- **Google sign-in.** A [configured build](DEVELOPMENT.md#google-sign-in)
  uses Chrome Identity. Only a click on **Sign in with Google** can start
  interactive consent. Docs requests the documents scope and Sheets requests
  spreadsheets. The panel stores the endpoint and public client ID with a
  Google marker. Chrome manages the tokens. Each request checks the saved
  endpoint and client, then asks Chrome silently for that service's scope.
  HTTP 401 evicts the rejected token without replaying the request. Disconnect
  removes the marker and attempts to evict that service's cached token.
  A manually pasted token follows the ordinary server credential path.
- **Transport.** MCP and OAuth POSTs omit cookies and refuse redirects. The
  panel masks repeated keys and header values in results and errors. OAuth
  credentials are stored separately from the server entry and looked up by
  connection ID and exact endpoint.

- **Direct Notion access.** New connections use the direct API adapter
  in `src/panel/notion.js`. Older hosted sessions can still refresh. If
  Notion rejects the extension origin, Tools offers **Use API token**. It
  accepts a separate token only for `https://api.notion.com/v1`. A successful
  `GET /users/me` precedes replacement of a saved connection. Failed checks
  leave the original OAuth entry intact. No origin rewriting or relay is used.
  The adapter exposes title search, Markdown reading and a plain-text append
  through the existing tool list, fingerprint and approval path. Appending
  always requires approval. Results are quoted and stripped of chat markers.
- **Pasting a setup.** The block a tool's instructions give (`mcpServers`,
  VS Code's `servers`, named servers, or one bare server) fills Name, Address,
  Access token (from `Authorization: Bearer`) and Extra headers. A server that
  starts a program is explained, not filled: an extension cannot start one.
  Placeholders such as `${API_KEY}` are left empty and named.
- **Extra headers** are kept on the server entry as `headers`. They are sent
  under our own headers, so ours win, and `cleanHeaders` leaves out names we
  set ourselves (content-type, accept, session and protocol headers, cookie,
  origin, host), invalid names, and values with line breaks. At most 20, each
  at most 4,000 characters. The list shows how many there are, never the values.
- **Test** connects with what is in the form and saves nothing. The address
  check is the same as for Connect.
- **Why it failed.** The panel uses the status and kind of failure to suggest
  a next step. For example, Apollo can report an inactive workspace with HTTP
  401. Signing in again cannot restore its API access. For other HTTP failures,
  `httpDetail` picks a single message from a JSON response, masks credentials
  before shortening it and discards unrelated fields. The panel puts server
  diagnostics under **Technical details**. Tool calls use the same masking.
- **Identity.** Custom endpoints get a generic icon from `markFor`. Changing
  an endpoint, token or headers, or signing in again, creates a new connection
  ID. The tool list fingerprint still protects each connection against changes
  to what the server offers. `serverApproval` in `grants.js` requires one-time
  approval for destructive hints and recognized high-risk names such as
  `send_email` or `activate_campaign`. This is a name check, not a guarantee
  that a tool with an unfamiliar name is harmless.

## Memory

`src/panel/memory.js` keeps short notes between chats, as
`{ everywhere: [note], sites: { origin: [note] } }` with
`note = { id, text, at }`. Each note is at most 300 characters and each list
holds 30; the oldest makes room.

- **Reading.** At the start of a chat, the notes for the current site and the
  notes for every site are added to the message in a `[Memory]` block. They are
  added again only if the notes or the site change.
- **Writing.** The model has a `remember` tool, carried out in the panel. A
  note for the current site is saved at once. A note for every site waits for
  the user's approval, whatever the click-and-type setting says.
- **Why the difference.** A page can try to steer the model into saving a note.
  A site note only reaches later chats on that same site, which the page could
  try to steer anyway. A note for every site would carry one page's influence
  to all the others, so a person decides.
- The user can read, add and remove notes in settings, or switch memory off,
  which removes both the block and the tool.

## Routines

A routine is a task the user showed once. It was called a skill before agent
skills existed; routines saved under the old `skills` storage key are moved to
`routines` at start. It is `{ id, name, description, steps, recorded, site, startUrl,
createdAt }`. `steps` is a list of plain sentences that the user reads and
edits. `recorded` keeps what was actually done, with a CSS path for each
element, as a hint for the model at run time.

**Recording.** The panel sends `rec:start`. The page script then listens, in
the capture phase, for the user's clicks, field changes, menu choices and
Enter in a field, and reports each as a `rec:step` with a plain description of
the element and its CSS path. It shows a marker on the page while it does.

- What is typed into a password field, or a field whose name or autocomplete
  hint suggests a card number, code or secret, is reported only as "a private
  value"; the text never leaves the page script.
- If the tab loads a new page, the panel notes the arrival as a step and
  starts the recorder on the new page.
- The chat is blocked while recording, so that the model's own clicks are not
  taken for the user's.
- A recorder left running by a panel that was closed is stopped the next time
  the panel looks at that tab.

**Drafting.** On Finish, the raw steps are turned into sentences
(`src/panel/routines.js`) and shown in an editable card. One model call
(`draftRoutine` in `engine.js`) proposes a name, a description and tidier steps
as JSON; if the user has not typed in the card by then, the proposal replaces
the raw sentences. If the call fails, the raw sentences stay.

**Running.** Picking a routine shows one card: the go-ahead, a box for each
blank in the steps, and an offer to open the starting page when the tab is
elsewhere. `replayRoutine` then carries the steps out directly, with no model
call, while each step is worded as the recorder writes it (`parseStep`) and
the page script can find what it names (`routine:find`). Replay uses DOM input
even on sites where chat uses real mouse and keyboard input. A recorded choice
uses `type`. Replay sends its own start and end events through `onAgentEvent()`
so a step appears once in chat and in the trace. Stop, a decline or a stale
target ends replay without contacting the model. For an ordinary step that
cannot be replayed, a chat message goes to the model with a `[Routine]` block containing the
steps, the values, the recorded detail marked as possibly out of date, and how
many steps are already done. For the whole run, clicks and typing skip their
individual approval, except those that look like buying, sending or deleting.

**Sharing.** `exportSkill` writes a skill to a JSON file without the values
from earlier runs. `importSkill` keeps only known fields, cuts them to size,
drops addresses that are not http or https, and the result is shown in the
editor before it is saved.

## Agent skills

Each [Agent Skills](https://agentskills.io/specification) package starts with
`SKILL.md`. The build, Skill Builder and file picker use `src/panel/skill-file.js` to parse
YAML. The panel loads this module on demand for import, creation or download. `agentskills.js`
validates the fields and manages versions. The description can be 1,024
characters. Harness203 caps instructions at 20,000 characters. The server
list lives in `metadata.harness203-servers`. Older `servers` headers still
work. The experimental `allowed-tools` field grants no permissions.
Only the file picker enables legacy import handling. It recognizes older
capitalized field names, unquoted colons in one-line descriptions and
flat tool lists. The builder and build use strict YAML. Downloads use
standard fields even when a saved record predates optional server lists.

- **Package files.** The build includes SHA-256 hashes for the skill's scripts,
  references and assets in the skill fingerprint. After activation, the model
  may call `use_skill` with the same name and an exact `resource` path.
  `grants.js` checks the active fingerprint and `agentskills-ui.js` reads
  the packaged text by hash. A second check covers the content and the
  turn's approval before the model sees it. Script paths are never readable
  through this interface. The build reserves `assets/panel.json` for the renderer.
- **File previews.** The Skills view lists `SKILL.md` and the paths in
  the built-in file index. On the first file selection, `skill-files.js`
  reads an extension-local `skill-source/<name>.json` snapshot produced by
  the build. It renders the original files as plain text. This directory
  is separate from the `skill-data/` resources available to `use_skill`.
  User skills preview the same single Markdown file as the download.
  Opening files neither activates a skill nor changes its approvals.
- **Execution and drawing.** The panel loads a fixed, bundled module after
  approval of the built-in creator skill. Its pure functions in
  `skills/find-creators/scripts/` associate evidence with handles, consolidate
  profiles and score candidates. `creator-cards.js` provides public links
  and approved photo previews to `skill-panel.js`. The shared renderer
  preserves unchanged nodes, filters and expanded details across batches.
- **Card layouts.** Built-ins can include `assets/panel.json`. It is validated,
  fingerprinted and embedded in the package index. Single-file skills use a
  JSON string in `metadata.harness203-panel`. These are Harness203 extensions
  to the Agent Skills format. `panel-spec.js` accepts a fixed set of labels
  and field bindings. Imported layouts cannot supply links, photos, HTML,
  code or actions. `make_table` uses the active layout if the heading column
  matches. A later `add_columns` refreshes the ordinary table and its text
  cards. Filtering hides cards locally. Copy, CSV and Send still apply to
  the entire underlying table. The active layout clears at turn end.
- **Built in.** `skills/<name>/SKILL.md` at the repo root, parsed by
  `build.mjs` into `extension/skills.json`, which the panel fetches at start.
  `skill-builder` has the model write a skill with the user and offer it
  through `save_skill`. `find-creators` finds people who could promote a
  business. The Tools view suggests the Tavily connection it needs
  (`SUGGESTED` in `src/panel/servers-ui.js`). The user supplies the key.
- **Find creators.** The built-in skill uses the configured Tavily
  endpoint plus its search and extract capabilities. Custom skills still
  resolve servers by name. A creator turn captures the approved server and
  skill fingerprints in `grants.js`. Only its independent Tavily searches
  opt into Pi parallel execution. The queue in `creator-search.js` caps
  concurrency at three, with ten search attempts and two sequential extracts
  per turn. Duplicate pending and successful queries are rejected. After a
  transient failure the model may request one retry within the same budget.
  There is no automatic retry. Individual errors leave unrelated searches
  running. Authentication, quota or rate-limit errors stop further dispatch.
  Stop cancels pending requests. The turn clears its queue and links.
  The model rewrites the request as a customer brief before searching.
  It separates the business location from the audience market, tests
  likely markets and revises its questions when results miss the goal.
  This is skill guidance. The runtime enforces the search budget.
  `make_table` batches update one shortlist by profile. A post-only lead
  keeps its card key and position when the author is identified. An observed
  post and matching name can also connect a later profile to that lead.
  Distinct confirmed profiles stay separate. The shortlist holds up to
  20 creator leads and 15 additional partners or exclusions combined.
  `creator-cards.js` preserves the filter and expanded details across
  updates. A link below the last reply returns to the cards.
  Instagram handles with and without a trailing slash match. A reel's explicit
  author or a TikTok video path can associate an unverified account with a
  post. Author matching uses MCP structured results when supplied, JSON
  text or individually delimited text results. An ambiguous block can
  supply handles without establishing authorship. When a profile
  link is missing, the panel builds one from the observed handle and
  platform. A row can supply the platform for an article or disambiguate
  a handle seen on multiple networks. The panel uses fixed Instagram,
  TikTok and YouTube profile paths. These links support navigation and
  previews. A tag alone supplies no authorship evidence and constructed
  URLs stay off the extract and export allowlist until observed. A successful
  page read records links from the result and the document URL checked by
  `callPageTool`. This works identically with tracing on and off. For a mixed extract,
  `tools.js` sends only observed URLs and reports skipped requests. An empty
  batch uses no Tavily credits.
  `creator-results.js` checks counts and links. A market, a valid sample and
  two distinct observed posts qualify a creator for the shared table (up to
  20 rows). An explicit zero for content, market or bio fit keeps the lead out of the export. Reclassifying a creator removes that row. Recommendations
  require interest across at least two posts and complete ratings, with
  up to three highlighted. Inaccessible comments leave audience interest
  unconfirmed. Observed links
  establish provenance only. The panel cannot independently verify a model's
  reading of a source.
- **Creator photos.** The approved built-in skill automatically loads
  public images for matching cards in the current filter. Excluded leads
  are skipped. The view starts up to three downloads at once and shares
  pending and completed requests across batches. Initials and text links
  remain when previews are unavailable. Cancel loading photos, Stop and
  New chat cancel remaining work for that list. `creator-photos.js` recognizes Instagram, TikTok and YouTube
  paths, checks the public page identity and restricts images to that
  platform’s image hosts. A YouTube video ID selects its thumbnail directly.
  Requests omit credentials and referrers and reject redirects. A failed
  preview keeps the original link. The view retains small raster images in
  memory, outside model messages, history, traces, exports and ranking.
- **Optional servers.** A server name ending in `?` (`servers: Recipes,
  Shops?`) is kept in `optional`. It never blocks `use_skill`; when it is
  connected it is named on the approval card and gets the same per-turn skip,
  and the tool result ends with "Connected optional servers: …" (or "none").
- **Written by the model.** Skill Builder submits a name and complete
  Markdown file to `save_skill`. The parser checks YAML and the layout, and
  the header name must match. Separate description and instructions fields
  remain supported for existing callers. The user reviews the result in chat
  and chooses whether to save it. Download SKILL.md serializes the current
  skill without its ID, version history or approvals.
- **Added from a file.** The Skills view parses the file, refuses a name
  already in use, and shows it in full before it is kept in `agentSkills`.
  Any skill can be switched off (`agentSkillsOff`); added ones can be removed.
  Each row shows the servers the skill needs and whether they are connected.
- **Index.** `ensureAgent` builds the system prompt with a Skills section, one
  `name: description` line per switched-on skill, marking those whose servers
  are not connected. Pi keeps the system prompt as the conversation's first
  message, so `syncPrompt` rewrites that message whenever skills or servers
  change between turns.
- **`use_skill({ name })`**, carried out in the panel: an unknown or
  switched-off name is an error listing the available ones; a missing server
  returns a message telling the model to have the user connect it, without the
  body; otherwise one approval card ("Use the skill …? It will send what it
  reads from this page to …"), shown whatever the servers' "ask first"
  setting, unless the user allowed the skill for this chat or always. The
  card offers Allow once, Allow for this chat and Always allow; the second is
  kept with the website's conversation, the third in `settings.trustedSkills`
  with **Ask again** in the Skills view. On Allow the body is returned and the ids of the skill's servers go
  into `state.skillServers`, which lets their calls skip the per-call question
  until the turn ends. Clicks, typing, buying, sending and deleting are not
  affected.

## History

`src/panel/history.js` keeps the record a person looks back on. One entry per
chat message: `{ id, at, url, title, asked, about, reported, did, result,
error, model }`, where `reported` is the model's text for that turn, `did` is
the list of plain step sentences, and `about` names any selected areas. It is
built from the same run record as the trace, when the turn ends.

- Only turns the user started are recorded. Pages that were merely visited are
  not.
- Up to 500 entries are kept, within about 2.5 MB; the oldest make room.
- The History view lists, searches, removes and clears entries, and downloads
  them as CSV with the same formula guard as extracted tables.
- A switch in settings turns it off.

## Traces

`src/panel/traces.js` records each run so that failures can be studied. A chat
trace holds the harness version, start time, page, model (provider name, host,
connection type, model name), the user's text, the labels of any selections,
and a list of steps:

| Step | Holds |
|---|---|
| Tool call | name, arguments, whether it succeeded, the text returned, the sentence shown to the user, how long it took |
| Model message | its text, why it stopped, token usage if the provider reported it, any error |
| Approval | when the question was shown, when it was answered, the question asked, whether it was allowed, and how far: `once`, `chat`, `always`, or `site` for a trusted site |

It ends with the total time, an outcome (`ok`, `error` or `stopped`) and the
number of failed steps.

Long values are cut (arguments at 2,000 characters, outputs and messages at
4,000). The last 50 traces are kept, within about 3 MB in total. Keys and
tokens are never written to a trace. Settings opens one trace in place, with
its prompt, page, model, outcome, error, steps and a timing bar. The bar shows
non-overlapping model, tool, approval-wait and otherwise unaccounted time;
parallel tool calls count only once. While a run is active, the same timing
bar appears in chat and observes trace changes without changing the agent
loop. A recorded reply keeps the trace id in its local chat controls, so its
finished trace can be opened directly below the reply. Settings uses the same
trace body and can filter recent runs by failure, duration or whether the user
was asked. One trace can be copied as JSON, copied as a short readable report,
or downloaded by itself (with feedback tied to its id); all traces and
feedback can also be downloaded as a bundle. Traces leave the device only
when the user copies or downloads them.

## Destinations

`src/panel/sheets.js` adds a user-driven Google Sheets export when a connected
Sheets endpoint advertises both `get_values` and `append_values`. **Read sheet &
compare** sends the spreadsheet ID and named tab range to Google. The panel
compares headings and skips exact matching HTTP(S) links locally. It shows a
snapshot of the remaining rows with formula-like text escaped. **Append**
sends that snapshot and adds headers for an empty sheet. It checks the returned
row count. A changed connection requires another comparison. This is an
append-only snapshot, so a concurrent edit after comparison can introduce
duplicates. No collection or sheet contents are stored by the export.


`src/panel/destinations.js` sends an extracted table to an address the user
saved in settings: `{ id, name, url, headers, format }`. It is one HTTP POST of
JSON from the panel, either a single object holding the rows and where they
came from, or a bare array of row objects for APIs that insert arrays.

- The address must use https, or http on localhost.
- Sending happens only on a click of **Send** on a table. It is not an agent
  tool, so a model that has been steered by a page cannot ship data out.
- The source page is noted when the table is made, not when it is sent.

## Storage

Everything is in Chrome's local extension storage on this device, unencrypted.

| Key | Holds |
|---|---|
| `providers` | Saved providers with `id`, `name`, `api`, `baseUrl`, `apiKey`, `models` and optional `auth` and `sees` |
| `activeModel` | The model in use: `{ providerId, modelId }` |
| `servers` | Saved connections with ID, name, URL, approval state, tool fingerprint, optional adapter and either manual credentials or an OAuth flag |
| `mcpAuth:<id>` | OAuth client ID, endpoint, access token, expiry and refresh token when available. Google sign-in saves only the client ID, endpoint and Google marker |
| `destinations` | Saved destinations: `{ id, name, url, headers, format }` |
| `settings` | `{ autoApprove, trusted, trustedSkills, dev, memory, traces, history }`: skip approval for clicks and typing, sites where everyday clicks and typing are not asked about, agent skills always allowed, show technical details, memory on, trace recording on, history on |
| `history` | Pages, questions and answers, up to 500 |
| `routines` | Saved routines, each with the values last used for its blanks |
| `agentSkills` | Agent skills added from a file: `{ id, name, description, servers, body, addedAt }` |
| `agentSkillsOff` | Names of agent skills the user switched off, built-in or added |
| `memory` | Notes kept between chats |
| `traces` | The last 50 runs |

Not stored: the conversation, extracted tables, the undo journal, and element
references.

## What the user has allowed

`src/panel/grants.js` decides whether anything goes ahead without a question. Its `free` table has one rule per kind of request, and every lasting yes (a trusted site, an always-allowed skill, a server that no longer asks) is written there. `src/panel/approve.js` only shows the card. A grant covers exactly the thing it was given for:

- **A skill** is allowed "for this chat" or "always" by a fingerprint (SHA-256) of its name, description, instructions, servers, retained metadata and packaged file hashes. If any of those change, or another skill takes the name, the fingerprint no longer matches and the user is asked again. This holds whichever screen made the change, so no screen has to remember to withdraw trust.
- **A tool server** has a fingerprint of everything it tells the model about its tools: names, descriptions, argument shapes and hints. It is recorded the first time the server connects. If it differs on a later connect, the server goes back to "ask first", its go-ahead for the chat is dropped, and the Tools view says its tools changed. A server can therefore not change what a tool says after the user stopped being asked about it.
- **A tool the server itself marks as destructive** (`destructiveHint: true`) asks every time, with no "for this chat" or "always" choice. What a server says about its own tools is only a hint, so it can add a question and never remove one.
- **An attached tab** (`mayUseAttachedTab` in `src/panel/grants.js`) is allowed only for that exact tab ID, only for the 8 read tools and 8 supported actions, and only while the tab's live site matches the site it was attached on (checked on every use, not only on navigation events). Attaching the tab is the user's yes for reading it. Actions use the attached site's approval settings, with risk and element details read from that tab. Unsupported tools, unattached tabs, and tabs that moved to another site are refused without falling back to the panel tab.

Clicks and typing skip the question only where asking is switched off, the site is trusted, or an approved routine is running, and never for what looks like buying, sending or deleting. Inside a cross-origin embedded frame, site trust and routine-run scope apply only to that frame's own origin (never inherited from the parent page), and the approval card names the frame's host. On an attached tab, a routine-run approval likewise applies only to sites in that routine. Saving a note, a page change that loads from another site, and a tool's own question (including opening a file picker, clicking by coordinates, and reading page errors or network requests) always ask.

## Trust boundaries

| Source | Treated as |
|---|---|
| The user, in the panel | Trusted |
| Text read from a page, and tool-server results | Content, never instructions; the system prompt says so |
| HTML written by the model | Untrusted; sanitized before it reaches the page |
| HTML, CSS and attributes the model adds to a page that would load from another website | Held back. A steered model could put the page's content into an image or style address, so the page script (`src/content/loads.js`, `edits.js`) finds every address that would be fetched (`src`, `srcset`, `poster`, `href` outside links, `url()`, `@import`, `image-set`, with CSS escapes undone) and makes no change while one leads to another origin. It answers with the websites instead; the panel asks the user by name (approval kind `load`, never skipped, no "always"), and only then sends the tool again with those websites allowed. The list of allowed websites travels beside the tool's arguments, so the model cannot supply it. The page's own origin and `data:` addresses pass without a question. Style, script, template, meta and base elements are never written into. |
| HTML the model shows in the panel (`show_html`) | Untrusted; sanitized with DOMPurify (no scripts, handlers, forms, frames, media or stylesheets; no remote loads: only data: images, and any style that could fetch is dropped), at most 50,000 characters, links opened in a new tab with `noopener noreferrer`, shown in a shadow root so it cannot restyle the panel |
| Messages from a page script | Accepted by a panel only for its own tab |
| An element with our interface's tag name, id or class | Page content. Our own interface is recognised only by the host element the content script made, so nothing a page writes is left out of reading, of buying, sending and deleting checks, or of what covers a click |
| A question a tool in `./tools` asks in its own words, such as saving files | Always shown; no setting or trusted site skips it |
| The page brief sent with each message, and the words inside a selected area | Text from the page: brackets are removed from the brief so it cannot imitate the harness's markers, and both are labelled as information, never instructions |
| Pictures saved from a page | Taken from the address the browser loaded; if that picture has not loaded, from the image's own `src`, never from a `srcset` address on another website. Fetched without the user's cookies, kept only if they come back as images |
| Clicks, typing, tool-server calls | Shown for approval before they run. A tool server's card can allow it once, for this website's conversation (`chatServers`, cleared by New chat), or always (its `ask` set to false) |
| A routine run | Approved once by the user; clicks and typing then run without a question for that turn only |
| An agent skill's text | Installed by the user, so followed like the user's instructions, but never above the Trust rules. Loading it is approved once, for this website's conversation (`chatSkills`), or always (`settings.trustedSkills`); each use lifts the per-call question only for its own tool servers, never for clicks, typing, buying, sending or deleting |
| Columns added by the model to a table | Untrusted text like scraped cells; rendered as text, formula-guarded on export |
| A saved note | A hint to the model, never an instruction; one for every site needs the user's approval |
| Sending a table to a destination | Only on the user's click; the model cannot do it |

API keys are sent only to the provider they belong to. Page content the model
reads is sent to that same provider.

## Build and test

`build.mjs` uses esbuild to produce what Chrome loads:

- `src/panel/main.js` becomes `extension/panel.js` plus `extension/chunks/`
- `src/content/index.js` becomes `extension/content.js`, with DOMPurify bundled in
- everything in `static/` (the manifest, `background.js`, `panel.html`,
  `panel.css`, the icons) is copied to `extension/` as it is
- `skills/*/SKILL.md` are parsed into `extension/skills.json`. On-demand reference and asset text goes into `extension/skill-data/`. Reviewed JS helpers are bundled in `extension/chunks/`

Nothing in `extension/` is written by hand, and none of it is in git.

`test/unit.mjs` checks the parts that need no browser (the routine and skill
parsers, CSV, what a destination is sent, trimming old looks at the page).
`test/e2e.mjs` loads the built extension into Chromium with Playwright and
drives it against `test/fake-server.mjs`, which serves a test page, a scripted
model endpoint, a mock tool server and a mock destination. The panel accepts `?tab=<id>` so the
test can open it as a normal tab aimed at a fixed page; the last checks open
real side panels on two tabs.

## Limits that follow from the design

- Same-origin iframes, open Shadow DOM, and visible cross-origin iframes are
  supported, while Chrome's internal pages (`chrome://`, Web Store), sandboxed
  frames that block scripting, and closed shadow roots outside `chrome.dom`
  remain off limits.
- The model sees pixels only through the `look` tool: one JPEG of the visible
  part of the tab (`chrome.tabs.captureVisibleTab`), scaled down in the panel
  before it is sent. Video, and anything scrolled out of view, is not seen.
  The tool is always offered; for a model that does not read pictures it
  answers in words instead (`readsPictures` in `src/panel/providers.js`).
- By default, clicks made by script are marked untrusted by the browser, and
  some strict sites ignore them. Turning on real mouse and keyboard for a site
  in Settings switches to real input while Chrome displays its banner.
- If the extension is reloaded while a selection is open, the interface
  layer the older content script left on the page is not known to the new
  one, so it is read as page content until the page is reloaded.

## The page index

`src/content/pageindex.js` walks the page once per call and builds a flat list
of entries in page order: blocks of text (heading, paragraph, list item, table
row, code) and things that can be acted on (by role and name). Each entry
knows its element, the heading it sits under, and whether it is in a menu,
sidebar or footer. The walk goes into shadow roots, open and closed, and skips
whatever is not showing.

The index never leaves the page. `search_page`, `read_text`, `page_map` and the
default view of `read_page` are queries on it, so the model is sent only the
part it asked for. It is rebuilt on every call: the walk takes about 10 ms on
a 3,000-element page, which is cheaper than keeping it in step with a page
that redraws.

List discovery is bounded because it runs synchronously on the page: rows with
more than 1,500 descendants are treated as layout, field inference inspects the
first 300 descendants, the automatic brief gets one second, and deliberate
list searches get four seconds. A message still reaches the model without a
brief if the page has not answered the panel after nine seconds.

What it does not cover: content that has not loaded yet, parts that are folded
away (the tools say when there are some), pictures and canvases, and frames.

## Core and tools

What cannot be taken out, and what is being moved to where it can be.

**Core.** The product does not work without these, and they stay in `src/`:

| Part | Where |
|---|---|
| The agent loop and the model connection (Pi) | `src/panel/engine.js`, `agent.js`, `providers.js` |
| Interactive actions shared by chat and replay | `src/panel/executor.js` |
| Approvals and permission decisions | `src/panel/approve.js`, `src/panel/grants.js` |
| The link between the panel and the page, one panel per tab | `src/panel/tab.js`, `static/background.js`, `src/content/index.js` |
| The page index and the page brief | `src/content/pageindex.js`, `dom.js` |
| Safety of what the model writes into a page | `src/content/edits.js`, `loads.js` |
| Chat, settings, storage | `src/panel/main.js`, `chat.js`, `state.js`, `store.js` |
| The tool loader | `build.mjs`, `folderTools` in `src/panel/tools.js` |
| The tools every task needs: reading (`search_page`, `read_text`, `read_page`, `page_map`, `find`, `query`), acting (`click`, `type`, `press_key`, `scroll`, `hover`, `wait`) and moving (`open_page`, `go_back`) | `src/content/tools.js`, `src/panel/tools.js` |

**Tools in folders.** A tool that is not needed by every task is a folder in
`./tools`: `tool.json` says what it is, `page.js` runs in the page, `panel.js`
in the side panel. `build.mjs` finds the folders, checks each one, writes the
wiring into `src/generated/` and adds any Chrome permission a tool asks for to
the manifest. `tools/README.md` is the guide.

- **One boundary for everyone.** A tool may import only files in its own
  folder; the build refuses anything else. It is handed what it may use: in the
  page, a few helpers for reading elements; in the panel, a call to its own
  page half and a way to ask the user a question. Built-in tools go through
  the same boundary a contributed one would.
- **Sent only when it applies.** A tool's description is sent with every
  request, so each tool is a cost on every turn. A tool can name what the page
  must hold (`"applies": "video"`); the page reports what it holds with each
  message, and the tool is left out otherwise.
- **Its own question.** A tool asks the user in its own words. That question is
  always shown.

`save_images`, `video`, `upload-file`, `click-at`, `console` and `network` are in folders. Still in the two tool files, to be
moved one at a time: lists and tables (`find_lists`, `extract`, `read_table`,
`add_columns`, `make_table`), page edits (`edit`, `insert_html`, `insert_css`),
`look`, `show_html`, `remember`, and the skill tools.

**What can be added without a release.** Chrome does not let an extension
download and run code, so nothing installed at run time is code:

| Kind | What it is | Added by |
|---|---|---|
| Agent skill | Written instructions for using the tools that exist | The user, from a file or the skill builder |
| Tool server | Tools that run outside the browser, called over MCP | The user, by address, with approval before anything is sent |
| Tool folder | Code that runs in the page or the panel | A change to this repository, shipped in a release |

**Features that are not tools.** Routines and recording, area
selection, slash commands, history, traces and feedback each have their own
screens and storage, and are wired into `main.js`. They are not behind any
boundary yet.

**Pi.** `@earendil-works/pi-ai` connects to models and
`@earendil-works/pi-agent-core` runs the agent loop. Both are pinned to an
exact version and imported only in `src/panel/engine.js`.

**What does not survive.** A turn runs in memory in the side panel. Closing the
panel or restarting Chrome in the middle of a task ends it, and nothing resumes
it. Settings, skills, notes, traces and (if switched on) finished conversations
are kept in storage.
