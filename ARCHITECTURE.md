# Architecture

Harness203 runs [Pi Agent Core](src/panel/engine.js) in Chrome’s side panel. The model proposes a tool call. The panel checks permissions, sends the call to the right tab or service and records the result.

[Follow a chat turn](#a-chat-turn) · [Tabs](#conversations) · [Models](#providers-and-models) · [Tools](#page-tools) · [Permissions](#what-the-user-has-allowed) · [Inspect a trace](docs/tracing.md) · [README](README.md)

<a id="harness-capabilities"></a>
## The three pieces

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/architecture-narrow.svg">
  <img src="docs/images/architecture.svg" width="100%" alt="The background worker opens a side panel for each tab and restricts storage access. The panel runs Pi, exchanges messages with the page script and connects to the model, optional MCP servers and destinations. The script reads and edits the DOM.">
</picture>

- **[Side panel](src/panel/)** owns the conversation, credentials and tool connections. The loop runs here because Chrome can stop an idle worker mid-reply.
- **[Page script](src/content/)** reads and edits the DOM in Chrome’s isolated world. It keeps element references and the undo journal. It cannot read extension storage.
- **[Background worker](static/background.js)** opens a panel for each tab and limits storage access to trusted extension contexts. It also delivers [saved styles](#saved-styles) while the panel is closed.

<a id="what-appears-in-chat"></a>
## A chat turn

**You ask** “Open the customer reviews.”

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/chat-turn-narrow.svg">
  <img src="docs/images/chat-turn.svg" width="100%" alt="Pi sends the request to the model. The model asks for the Reviews button. The page returns e18. The panel checks the target and permission before sending the click, then returns the result to the model.">
</picture>

1. **Find the button.** [Pi](src/panel/engine.js) sends the request and page context to your model. The model calls `find`. The [page script](src/content/tools.js) returns a reference such as `e18`.
2. **Check the click.** The model requests `click` on `e18`. [`grants.js`](src/panel/grants.js) decides whether to ask. [`approve.js`](src/panel/approve.js) shows the card when needed.
3. **Report the result.** [`tab.js`](src/panel/tab.js) dispatches the click and waits for the page to settle. Pi returns the result to the model. [`agent.js`](src/panel/agent.js) shows the step in Chat.

**What if the button changes?** The click can fail before it reaches the page. The model can find the button again and request a new click. [Inspect the failed click and recovery →](docs/tracing.md#inspect-a-failed-step)

### When the model cannot finish

| Situation | What the panel does |
|---|---|
| The chat gets long | [Shortens earlier page reads](src/panel/engine.js) between requests. The current request stays whole. |
| The model has no room to answer | Stops before sending a request that would leave fewer than 512 tokens for the reply. |
| The model goes quiet | [Cancels the request](src/panel/model-stream.js) after two minutes. A model on this computer gets five minutes to start. Time spent on approvals and tools doesn’t count. |
| The reply is empty or cut off | Shows an error, keeps any partial reply and marks the trace as failed. |

The panel never repeats an action by itself.

<details>
<summary>How earlier reads are shortened</summary>

For long saved research and local lookups, the panel keeps a preview of 1,000 characters. It drops to 400 once a reply reports at least 70% of the configured context window. It also removes stale usage counts from the copy sent to Pi, so Pi estimates the shortened history again. The current turn keeps its signed reasoning and tool calls.

</details>

### What an approval covers

Chat and [routine replay](#routines) share [`executeAction()`](src/panel/executor.js) for `click`, `type` and `press_key`. Before dispatch, the extension checks three things.

| Target | What invalidates it |
|---|---|
| Tab and frame | Closing the tab or removing the attachment, even if you attach it again. |
| Document | A reload or URL change, including a new route on the same site. |
| Control | A change to the control’s kind, label, destination or risk. A key press without a target also checks focus. |

**Stop** dismisses a pending question. It cannot undo a submitted action. If the page never replies, the panel does not automatically repeat the action.

<details>
<summary>Redrawn controls, navigation and other action paths</summary>

A replacement element must match the original description and a unique selector supplied in the call. These checks cannot detect a new click handler behind an identical label.

Navigation checks where the tab landed. On a restricted page without a page script, the panel can check only the tab ID and URL. Edits check for external loads before asking, and packaged tools ask their own questions. These paths share cancellation and target checks outside `executeAction()`.

</details>

<a id="messages"></a>
<details>
<summary>Messages between the panel and the page</summary>

[The panel](src/panel/tab.js) sends a message with a `type`. [The page script](src/content/index.js) returns a result or an error.

| Purpose | Messages |
|---|---|
| Inspect the page | `ping`, `theme`, `status` |
| Verify and run an action | `describe`, `point`, `tool`, `settle` |
| Select or undo | `areaSelect:start`, `areaSelect:clear`, `peek`, `reset` |
| Record or replay | `rec:start`, `rec:stop`, `routine:find` |

The panel accepts `areaSelect:done` and `rec:step` only from its own tab.

</details>

## Conversations

Each tab has its own chat, even if two tabs show the same site.

| When you… | What happens |
|---|---|
| Switch tabs | The run continues in its original tab. |
| Visit another site in the same tab | The conversation continues. Permissions granted for that chat expire. |
| Choose **New chat** or close the panel | The conversation ends and attachments clear. |

### Attached tabs

From one pricing page, use **+ Tabs** to attach two others. The model can compare all three plans. It can restyle only the page that owns the chat.

You can attach up to eight other tabs in the same window. The model sees only the source and attached tabs. Attaching allows reads. Actions follow the destination site’s [approval rules](#what-the-user-has-allowed).

<details>
<summary>Which tools can target another tab?</summary>

[`tab.js`](src/panel/tab.js) checks the live tab and its origin against the attachment. [`grants.js`](src/panel/grants.js) limits the optional `tab` argument to these calls.

- **Read** · `read_page`, `read_text`, `search_page`, `page_map`, `find_lists`, `find`, `query`, `extract`
- **Interact** · `click`, `type`, `press_key`, `hover`, `scroll`, `wait`
- **Navigate** · `open_page`, `go_back`

A cross-site click or Back action detaches the tab and withholds the new page’s title and URL. An approved `open_page` can keep the attachment only if it lands on the approved origin. Closing the tab, removing its chip or starting a new chat clears the attachment.

</details>

<a id="matching-the-page"></a>
<a id="the-border-light"></a>
<a id="panel-navigation"></a>
<details>
<summary>Panel navigation and appearance</summary>

- [Navigation](src/panel/views.js) remembers the previous section and scroll position. Back cancels an open editor first. Returning to Chat clears the path.
- Leaving first-time model setup discards the draft and restores the full Settings view.
- [Match the page](src/panel/theme.js) uses parsed colors and a local font. The panel adjusts contrast and never imports a page stylesheet.
- [The border light](src/glow.js) pauses when hidden or when the user requests reduced motion.

</details>

<a id="google-gemini"></a>
## Providers and models

Each saved connection has a model list. When you switch models, the next request sends the conversation to the selected provider. Setup and Settings share [one provider form](src/panel/providers-ui.js).

<details>
<summary>How the model picker groups and searches models</summary>

Chat and Settings share a [model picker](src/panel/model-picker.js). When several providers are connected, Chat folds lists of nine or more models under the provider name and keeps the current model visible. Search matches words across the provider name, model ID and display name. OpenRouter’s publisher filter uses the part of the ID before the slash. Filtering runs locally and leaves the saved catalog and active model unchanged.

</details>

| Connection | How it works |
|---|---|
| OpenRouter | Sign in with PKCE or paste a key. Auto stays available during catalog outages. |
| Anthropic | A Claude API key connects to the Messages API. |
| OpenAI and compatible servers | The same Chat Completions adapter handles hosted endpoints, Ollama, LM Studio and llama.cpp. |
| [ChatGPT subscription on macOS](docs/local-model-bridge.md#connect-chatgpt-on-macos) | Chrome launches a local companion for sign-in and Keychain access. Pi streams Responses directly from OpenAI using the selected plan. |
| Google Gemini | An AI Studio key connects to the native Gemini API. Google Docs and Sheets use separate authorization. |

[`providers.js`](src/panel/providers.js) loads the model list. [`engine.js`](src/panel/engine.js) loads the selected Pi adapter on demand. **Test connection** sends a fixed prompt without page content. Model servers must use HTTPS except on this computer or a local network. Requests that carry a key [refuse redirects](src/panel/destinations.js). [Provider setup →](docs/setup.md#5-connect-a-model)

<details>
<summary>Sign-in, model discovery and connection failures</summary>

- **OpenRouter.** [PKCE](src/panel/pkce.js) ties each callback to the sign-in attempt. The panel exchanges the code directly with OpenRouter. Leaving Settings cancels the attempt. A failed reconnect preserves the saved key. A rejected new manual key removes the Auto fallback.
- **ChatGPT subscription.** The Store build offers this provider on macOS. Only a sign-in click requests the optional `nativeMessaging` permission through `grants.js`. The Store companion allows the exact installed extension ID and registers separately from the unpacked development host. After Chrome grants access, [the panel](src/panel/chatgpt-auth.js) exchanges the code, verifies the signed account identity and loads visible models. Storage keeps a host ID, account and client identifiers, and the model catalog. The panel and the [companion](scripts/bridge/chatgpt.mjs) allow ten minutes for sign-in, including passkey verification. Closing the sign-in window cancels the attempt. The companion stores tokens in macOS Keychain. Panels share a lookup ID and refresh under a Web Lock. Sign-out removes the credentials across tabs. Pi keeps developer messages and omits the reasoning effort so each plan model uses its own default. HTTP errors use known error codes and parameter names to select local messages. Raw provider error bodies stay out of chat and traces. Losing the selected plan never switches billing to a saved API key.
- **Local servers.** The API address determines the default name and whether to show Ollama restart instructions. Changing the address clears the optional key. The picker never scans ports.
- **Refresh.** The picker keeps the selected model if it remains available. Refreshing or changing the endpoint clears the previous test result and discards late responses.

</details>

<a id="reading-a-page"></a>
<a id="files-and-browser-controls"></a>
<a id="page-edits-and-actions"></a>
## Page tools

A tool is a function the model can call. The panel [describes its arguments](src/panel/tools.js). The [page script](src/content/tools.js) runs DOM operations one at a time.

[Action approvals](#what-an-approval-covers) · [Frames](#frames-and-references) · [Tables](#extracting-lists) · [Diagnostics](#real-input-and-diagnostics)

| Task | Approval |
|---|---|
| Read text or find a control | No extra prompt for `read_text`, `find` or `search_page` on a tab in scope. |
| Save a screenshot | `/snap` saves the visible part of the tab as a PNG in Downloads, with no model call and no question. With something selected, it saves only that part, as **Snap** in the question box does. The model’s `save_screenshot` tool does the same after asking, and gets the file name, not the picture. |
| Read a chart | `look` sends the visible part of the source tab to a vision model without a separate prompt. `/look` with something selected sends only that part. |
| Edit the page | `edit`, `insert_html` and `insert_css` ask before loading resources from another origin. |
| Click or type | `click`, `type` and `press_key` ask by default. Suspected purchases, sends and deletions always ask. |
| Save images, upload files or click by coordinates | Always. The user chooses files in Chrome’s file picker. |
| Share diagnostics | `read_console`, `read_network` and `read_security` always ask. They are available only while watching the tab. |

### The page index

[`pageindex.js`](src/content/pageindex.js) builds a fresh index of visible text, headings and controls for each read. The index stays in the tab. The model receives the requested entries. Chat suggestions use the list category and count in a prompt written by the extension.

By default, `read_text` omits skip links without splitting headings, list items or sentences. Use `all: true` to keep the link text in place. Full-page search includes it by default.

### Frames and references

An element reference such as `e12` lasts until the document reloads. The script traverses open shadow roots and same-origin frames directly. It injects a script into eligible cross-origin frames on demand. A reference such as `f42:e12` identifies both the frame and the element. The frame’s own site determines trust.

### Selecting an area

The picker highlights the item under the pointer. A click selects it without pressing the page’s own control. A drag selects several. Nothing is sent until the user asks: **Translate**, **Summarize** and **Explain** fill in a question to edit, and **Add to chat** attaches the selection. **Less** and **More** change how much is selected. **Snap** saves a picture of it.

<details>
<summary>What a click or drag captures</summary>

- **Click.** Takes the paragraph or control under the pointer. A link or a few words take the line or small block they belong to, except in a menu. It takes a whole table only when the table has headings or a caption, and a whole product only when it is a small card.
- **Drag.** Picks up to 40 elements at least 60% inside the rectangle, falling back to the element at its center. A drag along one line takes each item it passes over.
- **Less and More.** Step through the blocks around that point and capture the selection again.
- **Question box.** While it is open, the rest of the page is dimmed. The box covers the selection only when it fills the window.
- **Snapshot.** On release, the picker captures the label, text and up to 12 element outlines with references. Scrolling before Send cannot change them. Selecting an image gives the model its page description. A later `look` still captures the full visible viewport.
- **Drafts.** Sending from the page preserves an unsent question or skill draft in the panel.

</details>

<details>
<summary>How the extension distinguishes its controls from page content</summary>

[`dom.js`](src/content/dom.js) recognizes its own host by object identity. A page can copy its tag or class without gaining the same treatment. The selection box lives in a closed shadow root. If the page removes the host, the script clears it and cancels the selection.

The panel supplies enabled skill names to the picker. A selection sends `areaSelect:done` to the source panel. Choosing a skill authorizes that skill once for the turn.

</details>

### Real input and diagnostics

Two features share [Chrome DevTools Protocol access](src/panel/cdp.js). Both are off by default.

- **Real mouse and keyboard** applies per site. The panel checks that the target is unobstructed before sending input. This also enables coordinate clicks and the native file picker.
- **[Watching a tab](src/panel/watch.js)** starts with `/watch`. It records redacted console messages and network metadata, plus security headers and cookie names and protections, never cookie values. [`read_security`](tools/security/panel.js) runs fixed checks on those, on the page’s forms, hidden fields and links, and on the scripts Chrome already loaded. For the site’s own scripts it sends a rule and line numbers, never the code. Other scripts are used only to recognise a library and look up its version in a [bundled list](src/panel/library-flaws.json), which needs no request. Stop, closing the panel or leaving the site ends the watch.

The security report is read-only. The dispatcher checks the current turn at each call. Only the security skill and its references, the approved report read and the local results table are available. The skill cannot run as an automatic hook. The Watch buffer for security checks stores selected header facts, redacted paths and relevant parameter names. It omits query values, fragments and reporting endpoints. The report uses the top frame and its current document loader. A missing recording requires a reload. The read checks the original Watch session before and after each debugger command and discards the result if the document changes. It never attaches the debugger.

### Sanitizing edits

[`edits.js`](src/content/edits.js) sanitizes model HTML before inserting it. [`loads.js`](src/content/loads.js) checks HTML and CSS for external resources. Only the panel can authorize the named origins.

A style that would load something from another site needs your approval. A saved style can’t load anything at all.

<details>
<summary>How the CSS check works</summary>

The worker and content script share a [CSS resource check](src/content/css-resources.js) built on `@csstools/css-tokenizer`. It reads source tokens before Chrome can discard rules such as imports. For attributes, the CSS check covers inline styles and SVG presentation attributes that can reference resources. Each step of an SVG animation is checked separately, both as CSS and as a plain address. The content script also checks rules and declarations Chrome parsed off the page. Within an image set, every quoted string at any depth is checked as a potential address. Literal resource functions have a dedicated reader. Only reviewed gradient, color and type functions can be nested. The check rejects other functions before applying the style, including functions defined by the page. Automatic styles reject resource addresses even on the current site.

</details>

### Undo and peek

**Hold to see original** temporarily reverses the page’s edit journal. **Undo changes** reverses it and clears the journal. Neither reverses a form submission.

### Skill hooks

A hook pairs a trigger with an action. The trigger is a page opening, a path changing or a skill finishing. The action suggests a skill, runs one or applies a [saved style](#saved-styles).

- **You approve the exact rule.** It covers one site, action, skill and, for automatic runs, model. If the skill or model changes, the hook pauses until you review it.
- **Suggestions wait for you.** Choosing one fills the message box. Nothing runs until you press Send.
- **Automatic runs are restricted.** A fresh agent can read that page and change its CSS. It can’t click, type, see the chat or use other tabs, skills or servers.
- **Runs are limited.** The panel must be open. It starts at most five runs a minute, each with up to eight model replies.

<details>
<summary>How hooks are drafted, matched, run and stopped</summary>

[When and Do](src/panel/hook-form.js) and the Chat command `/hook` share [one isolated model turn](src/panel/hook-chat.js). Its only tool is [draft_hook](tools/draft-hook/tool.json). It sees the request, current site origin, enabled skill names and eligibility flags. [The compiler](src/panel/hook-plan.js) accepts an exact web origin, a section, a supported event and an action. A user may name another site. The panel checks the starting tab and document again before saving a draft prepared on a web page.

Version 2 skill rules separate the trigger from the action. [Grants](src/panel/grants.js) binds the trigger, scope, action, source and every target skill to the approved revision. Only `run` binds a model. The manual single-skill editor and existing records use the original version 1 format. The panel validates both formats locally. A `suggest` rule fills the composer on selection. Sending uses ordinary chat and approvals. A `style` proposal goes through the existing CSS grant.

For `skill:complete`, Chat captures actual skill loads before clearing turn permissions. A successful final response with no failed steps produces a completion for each loaded skill. Automatic runs use the same completion check. Follow-ups recheck the exact document, source fingerprint and destination grant. The queue tracks every skill already run, including the starting skill. No answer or transcript is passed along. Follow-up shortcuts expire on a new turn, a new chat or navigation.

1. **Enable.** [The editor](src/panel/skill-hooks-ui.js) shows the event, site, path, instructions and model. [Grants](src/panel/grants.js) binds them to a saved revision under `skillHooks`. Saving starts no model call.
2. **Match.** The manifest saves only the opening path in the isolated world at [document start](static/document-start.js). At idle, [document-load.js](static/document-load.js) hands it to the top document’s watcher. If the page already rewrote its path, a single navigation event carries both paths. A lazy injection runs only `content.js`, so attaching the panel can refresh CSS without emitting a load. A prerender waits for activation. A trusted persisted `pageshow` counts as a load. A same-document path change counts as navigation. The [panel pinned to that tab](src/panel/skill-hooks.js) waits for 750 ms of quiet and for any cancelled run to settle. It checks the live URL, document ID, event and grant. For a load followed by immediate path changes, a load rule must cover both the original and final paths. The latest visit wins. An active chat or recording takes priority.
3. **Run.** A fresh Pi agent receives the selected skill body and only the approved reading tools and `insert_css`. Each call targets the exact document and URL. It cannot load CSS resources, use attached tabs, access conversation history or memory, or invoke other skills or servers. The existing chat renderer and traces show results. Hook reads bypass chat evidence storage. A read returns at most 6,000 characters and can use the page’s own continuation offset. The original conversation and unsent draft stay intact. CSS ownership uses panel-supplied hook and run IDs in the isolated edit journal. A valid new sheet replaces only that hook’s previous runs, preserving same-run sheets and unrelated edits.
4. **Stop.** Closing the panel ends the run. Stop cancels the current request and ends the visit’s queue. A failed or incomplete skill emits no completion event. Independent rules remain eligible, including queued follow-ups from earlier successes. For each visit, the panel skips added, changed or deleted rules, including edits from other tabs. Revoking a running rule aborts just that run. Changes to the skill catalog or model configuration cancel the visit. Each panel limits automatic starts to five per minute and each run to eight model replies.

</details>

[Try the summary example →](docs/hooks.md#run-a-skill-automatically) · [Develop and test a hook](docs/custom-hooks.md)

### Saved styles

A saved style is CSS you approved for one site or section. The [background worker](static/background.js) checks the tab’s address and the [page script](src/content/style-hooks.js) applies the match.

<details>
<summary>How styles are reviewed, matched and applied</summary>

1. **Review.** [Hooks](src/panel/styles-ui.js) opens a blank editor or a built-in example. **Keep on this site** in Chat opens the same editor with the original `insert_css` entries from the top document’s isolated journal. The page can rewrite style nodes, so the editor never reads them back. **Save and apply** checks the document and URL before saving the chosen site or section. Only the Chat shortcut replaces temporary sheets. The isolated journal identifies contributing automatic hooks by revision. The editor defaults to the narrowest contributing path. Each time the scope changes it selects only the automatic hooks with that exact scope to turn off. The user can override each choice before saving. The panel rechecks the CSS and source revisions. Both hook editors share one lock in `grants.js` so the new style and selected disabled revisions are written in one storage update. If a selected hook has changed, neither list is saved.
2. **Match.** On load or a path change, the [page script](src/content/style-hooks.js) requests styles from the worker. A prerendered page waits for activation. The worker checks Chrome’s sender, top frame, origin and live tab URL. If Chrome still reports the previous path, it checks again after 30, 120 and 350 ms, then returns an unconfirmed result if the paths still disagree. The page keeps matching styles in place and retries once after a second. Each match includes its CSS, path and revision hash. A path matches itself and descendants at a slash boundary. If the site rebuilds its head, the page puts missing styles back, at most five times for each path. Chat styles return too. A site that keeps removing them wins, and the panel stops reporting the style as applied.
3. **Apply.** While waiting, the page removes styles that no longer match and leaves matching styles in place. It checks incoming CSS again before adding it to the undo journal. A path change or Undo invalidates pending replies. Undo lasts until a different path or reload. Query and fragment changes preserve it. Storage changes refresh open tabs on affected sites.

</details>

The page can appear briefly before the style takes effect at `document_idle`. No model, open panel or extra Chrome permission is required.

<a id="table-tools"></a>
### Extracting lists

`find_lists` ranks repeated groups by how much text their rows contain. It returns up to 12 lists. A table row can itself look like a list of cells, so the script waits until ranking to build individual selector paths. It checks combined selectors earlier when deciding whether to merge groups.

The model specifies row and column selectors. The page script copies the matching values directly into the table. The panel gets the full table. The model gets a count and the first three rows.

For `img@src`, the extractor prefers a regular image URL. When it finds a placeholder such as `spacer.gif`, it checks lazy-loading attributes first, then picks the largest usable width or pixel density from the source set. Inline data URLs stay out of the table.

<details>
<summary>Scrolling, table limits and follow-up calls</summary>

With scrolling enabled, the script collects distinct rows and restores the scroll position. It stops at the requested limit (2,000 rows by default, 10,000 maximum) or after 45 seconds.

- `read_table` returns 50 rows by default, up to 200 per call.
- `extract` with `append_to` aligns columns by name and updates the original card. Each earlier row can match one incoming row by its original values, even after `add_columns` edits it. The model gets the counts and up to three new rows.
- `add_columns` updates the panel’s copy. Each new cell is capped at 500 characters.
- `make_table` builds a table from model results, up to 200 rows and 30 columns.

Copy and CSV guard against spreadsheet formulas. **Copy**, **CSV** and **Send** use the current table, including added rows and columns. [Extraction details →](DEVELOPMENT.md#extracting-lists)

</details>

## Core and tools

- **Teach a task** with a [skill](#agent-skills) that uses existing tools.
- **Connect a service** by adding a compatible [MCP server](#tool-servers) over HTTP.
- **Run new code in Chrome** by adding a [JavaScript tool](tools/README.md) and rebuilding the extension.

The [build](build.mjs) reads each tool’s `tool.json` and bundles its page or panel code. The tool can declare when it applies. For example, the [video tool](tools/video/) appears only on pages with video.

## Agent skills

A skill starts with [`SKILL.md`](docs/skills.md). The model sees the name and description first. When it calls `use_skill`, the panel checks required servers and asks for approval unless an existing grant applies.

**Use in chat** prepares a [skill draft](src/panel/skill-draft.js) in panel memory. Choosing a skill or adding an example makes no model or server call. Send checks that the enabled skill and connected accounts still match the selection, then uses the same one-turn approval as an explicit skill command. Removing the chip keeps the text. A slash command missing a required connection opens Skills with the request text preserved.

An approved skill can use its declared servers for that turn. It cannot approve a click, install code or override a safety rule.

<details>
<summary>What ships in a skill package?</summary>

- **Instructions.** [The parser](src/panel/skill-file.js) reads YAML and Markdown. Skill Builder and the build use strict YAML. File imports also accept older headers.
- **Files.** Built-in skills can supply references and assets. The panel checks their hashes against the approved package before returning text. Only reviewed JavaScript bundled with the extension can run.
- **Cards.** [The renderer](src/panel/skill-panel.js) binds table columns to a [validated layout](src/panel/panel-spec.js). Imported layouts can describe text fields but cannot supply scripts, HTML, images or actions.

[Package format and limits →](DEVELOPMENT.md#agent-skills)

</details>

<details>
<summary>Example · How Find creators uses Firecrawl and Tavily</summary>

For a Joshua Tree rental, the audience might be weekend travelers from Los Angeles. The [skill](skills/find-creators/SKILL.md) separates the target market from the creator’s location and posting language. It asks the model to search for original posts, then use the format of a strong match to find more candidates. Public posts can show coverage of a place. They cannot establish where followers live.

1. [The queue](src/panel/creator-search.js) runs up to three independent searches at once. The [connection resolver](src/panel/creator-servers.js) checks endpoints and tool names. A turn needs at least one service. Both share ten searches with up to 20 results each. Tavily can extract two batches of eight observed URLs. Firecrawl can scrape four observed URLs individually. A quota or authentication error stops that service. Retries count toward the budget. The skill starts with up to six searches and reserves four for missing profiles, original posts and gaps in the market.
2. [Discovery](skills/find-creators/scripts/discovery.js) gives each result URL a short reference for this turn. The model sees compact, quoted excerpts and can use those references in table cells. After each batch the panel points out other authors in the results using their source numbers. [The results code](skills/find-creators/scripts/creator-results.js) resolves the references, merges leads and updates up to 20 creator cards. A link built from a handle lets you visit the profile. Extraction and export require a link observed during the run.
3. A creator needs a market, a valid sample and two distinct supporting posts to qualify for export. The panel rejects conflicting known authors and treats Instagram profiles that identify themselves as nonprofits as partners. Other classifications and the interpretation of posts depend on the model.
4. [Profile analysis](skills/find-creators/scripts/score-creators.js) prefers the follower count in a matching Instagram profile header when available. Otherwise it uses the model’s reported count. Median views use a complete set of counts for two or three cited posts from the same platform. Neither metric changes the ranking.
5. [Filters and comparison](src/panel/creator-filters.js) run in the panel. They track creators by card key as new batches arrive. The shared renderer applies filters before refreshing photo previews. The export keeps its original columns and all qualifying rows.

[Read the creator cards →](docs/workflows/find-creators.md)

</details>

## Local research in a chat

When a skill collects pages or search results, the model can look things up in them again without paying for another search. The panel keeps the results in memory, and the model asks for the parts it needs. Starting a new chat or closing the panel clears them.

<details>
<summary>How results are saved and reused</summary>

The [evidence store](src/panel/evidence.js) keeps successful text reads from the page and results from connected tool servers in panel memory. Page snapshots carry the read tool and site. A saved result has an ID such as `E3`. Repeated complete results from the same source reuse their ID. The model gets a short preview, up to 6,000 characters for page or server results and 1,200 for structured server previews. For longer page reads, the preview names the saved ID and omitted character range. Follow the zero-based offsets from `read_evidence` to reach the page’s own continuation hint. The `max_chars` argument controls how much to collect for that read. Page actions, screenshots, approvals and diagnostics stay out of this store.

[Local queries](src/panel/datasets.js) also read the chat’s live tables (`t1`, `t2` and so on). Appending rows and adding columns takes effect on the next call. The panel offers these read tools from the first step, even before there is data, so the same skill can collect and query data in one turn. They are not added partway through: newer Claude models refuse a request whose tools changed since their saved reasoning. When a skill loads with data already in the chat, [the panel](src/panel/agentskills-ui.js) suggests `list_datasets` after the installed instructions. No saved text enters the skill body. Skill Builder teaches generated workflows to name the facts to look up and the conditions that justify another request.

Find creators shows the first leads promptly. Its first batch result reminds the model to check missing facts in saved passages before spending more credits. A similar passage can suggest a lead. Only sources observed during the current run can support verification and export. The model decides whether to request more evidence.

The local tools receive read functions only. They cannot call a server, read another tab or change the data. Results are untrusted text. Excerpts returned to the chat model can appear in traces.

</details>

| Tool | What it returns |
|---|---|
| `list_datasets` | IDs and sources, plus row counts and columns for structured data |
| `read_evidence` | A page of text by character offset or live table rows by zero-based row offset |
| `search_evidence` | Ranked passages across E results, within one E result or in a specified table |
| `find_similar` | Passages like an example from an E result, or similar rows in one table |
| `query_data` | Filtered rows (a value requires a filter column), selected columns, numeric sorting within each unit, natural text sorting, counts, sums, averages, minima and maxima with optional grouping |
| `compare_data` | Shared and unmatched nonblank keys by exact text, including duplicate counts and sample row numbers |

<details>
<summary>Ranking and storage limits</summary>

[Ranking](src/panel/ranking.js) uses sparse term vectors built on demand. Direct matches come first. A second pass scores shared vocabulary from matching passages and marks indirect matches as related. A query needs some vocabulary in the data. No embedding model or outside search service runs during retrieval. The panel quotes excerpts with their source and position. Search hits never span two creator posts. A lookup never adds a link to the creator skill’s approved sources. The skill’s `S` references last one turn.

The panel holds up to two million characters with no separate result count limit, evicting the least recently saved result first. A result gets up to 256,000 characters shared across up to 20 creator sources or 1,000 complete flat records. MCP arrays of objects can be at the top level or under `rows`, `items`, `results` or `data`. Nested documents stay searchable as text. Table similarity and keyword searches sample up to 1,000 rows, 640 characters per row and 256,000 characters in total. Local aggregations use all retained rows. The tools flag partial coverage. Starting a new chat or closing the panel clears the store and live tables.

</details>

## Tool servers

One Model Context Protocol (MCP) server can offer several tools. [The client](src/panel/mcp.js) lists them and gives each a name such as `tavily__tavily_search`. Calls go directly from the panel to the configured server.

Browsing the [app library](src/panel/integrations.js) makes no requests to suggested services. Saved connections can reconnect when the panel starts. [Connect an app →](docs/guide.md#connect-an-app)

<details>
<summary>Authentication, credentials and failed requests</summary>

| Connection | Who handles access |
|---|---|
| Manual key | The panel sends the configured token or headers to the saved endpoint. |
| Hosted OAuth | [The OAuth client](src/panel/mcp-auth.js) checks callback state and uses PKCE. Refreshes are serialized per connection. |
| Firecrawl | Sign-in uses `/v2/mcp-oauth`. Keyless and API key connections use `/v2/mcp`. The panel checks the tool list before saving either manual option. [Connect Firecrawl →](docs/guide.md#connect-firecrawl) |
| Google Docs or Sheets | Chrome manages tokens. A configured build requests the scope for the selected service. |
| Notion | [The direct adapter](src/panel/notion.js) checks the API token before replacing a connection. Appending always asks. |

MCP and OAuth POST requests omit cookies and refuse redirects. Failed calls do not replay automatically. Disconnecting removes local access. Revoking a provider grant is a separate step.

</details>

## Routines

A [routine](docs/guide.md#routines-repeating-a-task) replays actions you demonstrated.

- **Record.** [The recorder](src/content/recorder.js) captures clicks, field changes and selections. It replaces recognized private inputs with a placeholder.
- **Review.** The panel turns events into editable steps. One model call suggests a name and clearer wording. The original steps remain available if that call fails.
- **Replay.** [The runner](src/panel/routines-ui.js) uses DOM input, even on sites with real input enabled. Supported steps need no model call. If it cannot match a step, the model can continue with the completed steps as context.

Stop, a declined action or a stale target ends replay without a model handoff.

## What the user has allowed

[`grants.js`](src/panel/grants.js) makes every permission decision. An approval applies only to the target and scope it describes.

| Grant | Boundary |
|---|---|
| Automatic skill hook | A SHA-256 fingerprint binds the event, origin, path, action, trigger and target skill content, provider, endpoint, model, enabled state and hook identity. Each run has a separate, restricted tool list. |
| Saved style | A SHA-256 fingerprint covers the ID, name, version, type, events, exact origin, path, CSS and enabled state. Saved CSS cannot include imports or resource addresses. |
| Trusted site | Covers ordinary clicks and typing on that origin. A cross-origin frame uses its own site. |
| Skill | A SHA-256 fingerprint covers its instructions, servers, metadata, layout and packaged files. Changes require fresh approval. Choosing a skill allows it for one turn, for the text and connections it had when the message was sent. Find creators also binds saved grants to the selected connections and their tool fingerprints. |
| Tool server | A changed tool list resets approval. Destructive hints and recognized high-risk actions always prompt. |
| Routine | Covers ordinary steps on its recorded sites. An imported routine starts with only the site shown on its approval card. The active tab, attached tabs and frames keep the same origin restrictions when the model continues replay. |

A site or routine grant never skips a suspected purchase, send or deletion. A packaged tool’s explicit approval question always appears.

The panel recognizes these actions from the words on a control or in an address. It can miss one or flag a harmless one.

<details>
<summary>How an address is checked before it opens</summary>

Every model request to `open_page` goes through the navigation rule in [grants.js](src/panel/grants.js). It compares the resolved destination to the bound tab’s origin, including for attached tabs. Ordinary same-origin navigation and ordinary destinations in an approved routine’s recorded origins can proceed. Recognized commands must match a complete path segment, command value, switch or route such as `/order/place`. An article slug, search term or sharing destination alone does not count. A routine with a potentially consequential starting address shows the full address on the run card and leaves opening it unchecked. These checks are heuristic. The address alone cannot establish what a server will do.

</details>

<details>
<summary>How risky buttons are recognized</summary>

The content script checks the full text of buttons and labels and limits link text to 60 characters. For a custom target inside a larger click handler, it checks the target’s own words before the handler’s text. When an edit changes a recognized action, the edit journal remembers its risk category on the control, the rewritten region or the form whose submit button changed. A removal marks the container. Only content the extension added inherits these warnings. The page’s own content, including anything it adds later, is judged on its own words. Enter in a field, and a submit button the extension added, take the warning of any submit button in the form, including buttons associated with the form from outside it. Preview and undo remove the edit’s marks. Redo restores them. This check stores no field values. Recognition still depends on the control’s semantics and wording.

</details>

<a id="chat-cards"></a>
## Trust boundaries

**Page text and server results are evidence.** [The panel](src/panel/tame.js) labels them as untrusted and removes text that could imitate its own markers. A page cannot grant permission by calling an action safe.

Model-written HTML goes through separate cleaners for [page edits](#sanitizing-edits) and [chat cards](src/panel/cards.js). The card renderer blocks scripts and remote loads. A model can prepare a table, but only you can send it to a [destination](#destinations).

[Data flows, risks and safeguards →](docs/security.md)

## Destinations

- **[Webhook](src/panel/destinations.js)** · **Send** posts the table as JSON to the saved address. It leaves out cookies and refuses redirects. The source URL comes from the page where the table was created.
- **[Google Sheets](src/panel/sheets.js)** · **Read sheet & compare** skips matching links. **Append** sends the rows you reviewed. A concurrent edit between those steps can introduce duplicates.

## Storage

| Data | Where it is kept |
|---|---|
| Settings, history, notes and traces | Chrome’s extension storage, through [`store.js`](src/panel/store.js). Not encrypted. |
| Keys, tokens, custom headers, and webhook and tool server addresses | The same storage, encrypted by [`seal.js`](src/panel/seal.js) with AES-256-GCM. |
| The conversation, attached tabs and tables | Panel memory, until you start a new chat or close the panel. |
| Page edits and element references | The open page, until it reloads. |

Web pages can’t read extension storage. History and traces can keep text from a run after it ends.

<details>
<summary>What the encryption does and doesn’t protect</summary>

The encryption key is in IndexedDB in the same Chrome profile, and scripts cannot export it. This keeps credentials out of the storage files as text. It does not protect them from someone who can use or copy the whole profile. If Chrome clears the encryption key, which is rare and happens when the disk is nearly full, the user enters their credentials again.

The [worker](static/background.js) converts credentials saved by earlier versions when the extension updates or Chrome starts. Panels and the worker share one lock for writes, so the conversion cannot restore something just removed.

</details>

## Memory

Notes carry facts and preferences from one chat to the next.

- **A site note** is used only on that exact site. The model can suggest one, but only **Save for this site** keeps it.
- **A note for every site** always asks first.
- **Limits.** Each list holds 30 notes of up to 300 characters. Changes apply from your next message.

<details>
<summary>How notes are matched, sent and saved</summary>

[Notes](src/panel/memory.js) give the model context across chats. A site note belongs to the exact web origin the model was last told it is on. Opening a page, going back or following a link in the main tab moves it. A move the user makes while the model is responding does not. After routine replay, the panel checks the page again before handing work to the model. If the page cannot be identified, only global notes are available. A model-suggested global note always requires approval.

The panel reads notes once per user turn. [The model interface](src/panel/engine.js) adds them to the outgoing copy of the current message and keeps that copy stable during tool calls. It quotes site notes as untrusted data and neutralizes context markers. On the next turn it omits the text of earlier `remember` calls and reloads the applicable notes. This preserves messages the user wrote, including literal memory markers. Changes apply to the next turn. They cannot retract past requests or remove words already repeated in conversation, history or traces.

The `remember` tool can suggest a site note while the task continues. Chat shows the origin and text. Only **Save for this site** writes the note, even when ordinary action prompts are off. The button keeps the displayed text and origin together across navigation. **Dismiss**, switching memory off and clearing chat discard pending suggestions. Trace and history entries for a suggestion record the step without copying its text from tool arguments or summaries.

Each new save offers Undo tied to its ID. Duplicates get no new Undo action. All panels use the same Web Lock for additions and removals so a concurrent save cannot restore a deleted note. Each list holds 30 notes of up to 300 characters.

</details>

## History

[History](src/panel/history.js) keeps up to 500 user-initiated exchanges. Visiting a page alone creates no entry. History and trace recording have separate switches.

## Traces

History tells you what the assistant answered. A trace shows the tool calls, decisions and timing behind that answer.

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/trace-timing-narrow.svg">
  <img src="docs/images/trace-timing.svg" width="100%" alt="Example ten-second run. The model took five seconds and the tools took two. Three seconds waiting for approval fall inside the second click. The first click failed.">
</picture>

In this scripted run the first click failed, but a later click succeeded. The run ended with `outcome: "ok"` and `failedSteps: 1`. [Inspect the failed step in the viewer →](docs/tracing.md#inspect-a-failed-step)

### How the timeline accounts for time

[The viewer](src/panel/trace-view.js) counts each moment once. It assigns overlapping time to approval waits first, then tools, then the model. Remaining gaps appear as **Other**. The three-second approval above is part of the second click.

### What the recorder keeps

[The recorder](src/panel/traces.js) keeps up to 50 runs, evicting older ones above three million serialized characters. Each chat trace includes the prompt, page, model, selection labels, steps and outcome. Review it before sharing.

<details>
<summary>Step fields and time units</summary>

Times are milliseconds from the start of the run.

| Step | Timing | Content |
|---|---|---|
| Model reply | `at` marks the end | Reply, stop reason, reported usage and error |
| Tool call | `at` marks the start, `ms` includes any wait | Name, arguments, output, summary and success |
| Approval | `asked` to `at` | Question, answer and permission scope |

Arguments are clipped at 2,000 characters, outputs and replies at 4,000. [Chat](src/panel/trace-chat.js) and Settings use the same viewer. Feedback links to a run by its ID.

</details>

## Limits that follow from the design

- Closing the panel stops the run. Saved traces cannot resume it.
- Chrome blocks scripting on internal pages, the Web Store and some sandboxed frames. Closed shadow roots are accessible only where Chrome exposes them.
- Screenshots show one visible viewport. The panel cannot capture a background tab or read an image with a text-only model.
- Some sites ignore synthetic input. Real input requires Chrome’s debugger and can conflict with DevTools.

## Build and test

Run `npm run build` before `npm test`. The build generates `extension/` from the source, static assets, skills and tools. The browser suite uses Chromium with a scripted model. [Build instructions](DEVELOPMENT.md#build-from-source) · [Tests](DEVELOPMENT.md#test) · [Benchmark](DEVELOPMENT.md#the-benchmark)
