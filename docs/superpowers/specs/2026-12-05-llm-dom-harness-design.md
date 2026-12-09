# LLM DOM harness: design

Date: 2026-12-05
Status: built as a prototype on 2026-12-05. The build went further than this
draft; see "What the build changed" at the end, and README.md for how to use it.

## Goal

A Chrome extension for personal, experimental use that connects a configurable
LLM to the page in the current tab. The user chats with the model in a side
panel; the model reads and changes the page through a fixed set of DOM tools.
The user can lasso part of the page so a prompt applies to that section.

The purpose is to find out what this kind of harness can do, on any site.

## Scope of the first version

In:

- Side panel with a chat screen and a settings screen.
- Saved model profiles, switchable from the chat.
- DOM tools: read, query, edit, insert HTML, insert CSS, click, type.
- Rectangle lasso that attaches a page section to the next message.

Out (candidates for later, in rough order of interest):

- Standing selections that stay attached to a region and rerun when it changes,
  and automatic reapplication of edits when a site re-renders.
- Screenshots of a region for content the DOM cannot describe (canvas, images,
  video). Needs a model that accepts images.
- A prompt box that appears at the rectangle instead of in the chat.
- Saved chat history.
- Model-written JavaScript (user scripts API or debugger API).
- Publishing to the Chrome Web Store.

Not to be built: assistance or automated play in games against human opponents.

## Architecture

This section was rewritten after the build to match it. `ARCHITECTURE.md` in
the project root is the full description.

One unpacked Manifest V3 extension, written in plain JavaScript and bundled
with esbuild. No UI framework.

| Piece | Responsibility |
|---|---|
| Side panel page | Chat UI, settings UI, the agent loop, model and tool-server connections |
| Page script | Loaded into every page by the manifest; runs the DOM tools, lasso and lenses. The panel reaches it by messages, and the model supplies arguments only |
| Background service worker | Opens the side panel on icon click; restricts `storage.local` to trusted contexts; stores lenses on behalf of pages |

The agent loop lives in the side panel, not the service worker, because Chrome
terminates idle service workers and that would cut off long responses.

The loop is `@earendil-works/pi-agent-core` (`Agent`, `AgentTool`) over
`@earendil-works/pi-ai` for the model connection. Versions are pinned.

Permissions: `sidePanel`, `scripting`, `storage`, and host access to all URLs.

## Model profiles

A profile is `{ id, name, api, baseUrl, apiKey, modelId }`. `api` is one of the
connection types pi-ai supports, with the OpenAI-compatible chat-completions
type as the default so that any such endpoint, hosted or local, can be used.

Profiles are stored in `chrome.storage.local`, with one marked active.
`setAccessLevel` restricts the area to extension pages and the service worker,
so scripts running in web pages cannot read keys. Keys are not encrypted at
rest; this is accepted for personal use.

## Tools

Every element the tools return carries a short reference. Other tools accept
either a reference or a CSS selector.

| Tool | Input | Result |
|---|---|---|
| `read_page` | optional root reference, size budget | Trimmed text outline of the page with references |
| `query` | CSS selector | Matching elements: tag, text snippet, attributes, reference |
| `edit` | target, operation (`set_text`, `set_html`, `set_attribute`, `remove`), value | Confirmation or error |
| `insert_html` | target, position (`before`, `after`, `inside_start`, `inside_end`), HTML | Reference of the inserted element |
| `insert_css` | CSS text | Confirmation |
| `click` | target | Confirmation or error |
| `type` | target, text | Confirmation or error |

`click` and `type` require the user's approval in the chat for each call. A
switch in the chat turns approval off for the current conversation.

## Lasso

1. The user clicks the lasso button beside the chat input. The page dims and
   the user drags a rectangle.
2. On release, the extension selects the elements that sit mostly inside the
   rectangle and outlines them on the page.
3. The selection appears as a chip above the chat input, for example
   "Selection: table, 12 rows". Several selections can be added.
4. The next message is sent with each selection's element references and
   contents, plus an instruction to keep the work to those sections.
5. The outline and chip are cleared when dismissed or when the reply finishes.

The selection is the elements under the rectangle, not its pixels.

## Flow

1. The user sends a message, with or without selections.
2. The agent sends the conversation to the endpoint in the active profile and
   streams the reply into the chat.
3. When the model calls a tool, the tool runs in the active tab and its result
   is returned to the model. Each call is shown in the chat as a card.
4. Steps 2 and 3 repeat until the model stops calling tools.

A conversation lasts while the side panel is open and is not saved.

## Failure handling

- Tool failures (element not found, tab navigated away) are returned to the
  model as tool results so it can adjust.
- Endpoint failures (bad key, unreachable URL, model without tool support) are
  shown to the user in the chat.
- Pages Chrome forbids extensions from touching (`chrome://`, the Web Store)
  produce a plain message instead of a tool error loop.

## Safety

Page content is untrusted input: a page can contain text written to steer the
model. The guards are that tools act only on the active tab, every tool call is
visible in the chat, `click` and `type` need approval by default, and API keys
are unreachable from page scripts.

## Testing

- DOM tool functions: unit tests against fixture HTML.
- Agent loop wiring: tests with a fake model stream.
- End to end: load the extension unpacked, open a local fixture page, and ask
  it to change the heading and darken the background. Both changes are visible.

## Build order

Each step is built, checked and reviewed before the next.

1. Proof: pi-ai and pi-agent-core bundled into a side panel, one hard-coded
   profile, `insert_css` only. Done when a chat message visibly restyles a page.
2. Saved profiles and the settings screen.
3. `read_page` and `query`, then `edit` and `insert_html`.
4. Lasso.
5. `click` and `type`, with approval.

## Risks

- `pi-agent-core` is not documented as browser-compatible. Step 1 exists to
  settle this. Fallback: a short hand-written loop on pi-ai alone; nothing else
  in the design changes.
- The quality of `read_page` output decides how well the model works on large
  pages. Expect to iterate on it.
- Models reached through arbitrary endpoints vary widely in tool-calling
  ability. Develop against a strong model first so harness faults are not
  mistaken for model faults.
- Scripted clicks are marked untrusted by the browser and some sites ignore
  them.

## What the build changed

The prototype departed from the first draft of this design in these ways. The
Architecture section above has been corrected; the other sections are left as
first written.

- **Lenses were built.** Standing selections were listed as out of scope; they
  are in. A lens caches its output against a hash of the region's content, so
  redraws and reloads replay without a model call.
- **The prompt is typed at the rectangle.** The lasso opens a prompt box beside
  the selection, with "Ask" (goes to the chat) and "Pin as lens".
- **Remote tool servers were built.** MCP over HTTP, with presets for Axioms.ai.
- **Peek was added.** Hold to see the original page; "Undo changes" reverts the
  chat's edits.
- **Plain JavaScript, not TypeScript.** The panel is built with code splitting,
  because bundling Pi into a single file left part of it uninitialised.
- **DOM tools run in a persistent content script** reached by messages, not
  through `chrome.scripting.executeScript` per call. Lenses need a script that
  is always present.
- **Model-written HTML goes through DOMPurify in two passes.** Chrome registers
  inline event handlers at parse time, and removing the attribute from an
  extension's isolated world does not unregister them, so nodes are only ever
  parsed from an already-clean string.
- **`pi-agent-core` runs in the browser.** The risk recorded above did not
  materialise.
