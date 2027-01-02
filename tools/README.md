# Adding a browser tool

A **tool** is a function the model can call to get information or perform an
action. Harness203 runs the function and returns the result to the model.

For example, when you ask **“Jump to 17:03 in this video,”** the model can
call `video` with `{"to":"17:03"}`. The [tool definition](video/tool.json)
describes the time formats it accepts. The [implementation](video/page.js)
moves the player, checks where it landed and returns the playback time.

This guide covers tools that ship with the extension. To use tools from an
external service, [connect its MCP server](../docs/guide.md#connect-an-app)
in **Tools**. One server can provide several tools. For example, Tavily
provides `tavily_search` and `tavily_extract`.

[Video Scene](video-scene/) is available only with the built-in Video Workspace skill. Its panel function receives `openGrid` so scenes share the Video Grid planner, approval and transfer code. The panel checks the skill fingerprint before dispatch. Page capabilities cannot activate this tool.

[Canvas inspect](canvas-inspect/), [patch](canvas-patch/) and [undo](canvas-undo/) share the Video Workspace skill check. Their SDK exposes `canvas(action, args)` for the current chat’s grid. The patch schema reuses tracks, cards, drawings and signal rules from Video Scene. Media changes include exact new destinations in the same approval as the edit. Undo shows any destinations it would reload. The grid validates the complete proposed edit before Chat asks for approval.

[Visual Explainer](visual-explainer/) follows the same per-turn skill rules. Its SDK exposes local evidence lookup, the plan compiler, approval and the one-time Video Grid transfer. Recording is a user action in the player.

## Create a built-in tool

Create a folder under `tools/`. The build discovers the folder and registers
the tool when you run `npm run build`.

```
tools/my-tool/
  tool.json   what the tool is (required)
  page.js     the part that runs inside the web page (optional)
  panel.js    the part that runs in the side panel (optional)
```

Include at least one implementation file. Start with [video](video/) for a
page-only tool or [save-images](save-images/) for a tool that finds images
on the page and asks for download approval in the panel.

## tool.json

This example shows how to jump to a timestamp. The [full video tool](video/tool.json)
also lets the model play or pause the video.

```json
{
  "sdk": 1,
  "name": "video",
  "label": "Video",
  "description": "Report the playback time or jump to a timestamp in the current video.",
  "parameters": {
    "to": { "type": "string", "description": "A time such as 95, 1:35 or 1:02:30." }
  },
  "required": [],
  "applies": "video"
}
```

- `sdk`: the version of the tool interface the tool was written for (what `page.js` and `panel.js` are given). It is `1`. The build refuses a tool without it, so a later change to the interface cannot silently break a tool.
- `name`: lower case with underscores. The model calls the tool by this name.
- `label`: the few words shown in the chat when the tool runs.
- `description` tells the model when to use the tool. Keep it short because the model receives it with every request where the tool is available.
- `parameters`, `required`: JSON Schema properties for the arguments.
- `applies` (optional): offer the tool only when the page holds this. The panel adds `realInput` and `watching` to the page capabilities. Local research tools use `evidence`, `records` or `comparison`. The panel always offers these, because changing the tools partway through an answer makes newer Claude models refuse it. A local research tool must answer plainly when there is no data yet. These tools only receive the [chat’s read functions](../src/panel/datasets.js) and need no live tab. See [local research](../ARCHITECTURE.md#local-research-in-a-chat) for limits.
- `permission` (optional): a Chrome permission the tool needs. The build adds it to the manifest.

## Make a skill available on a site

Write a [skill or style hook](../docs/hooks.md) to offer a task on matching pages. A skill shortcut can use a packaged tool through normal Chat after the user sends the message. Adding a tool to this directory never enables it for automatic page visits.

The panel reserves `applies: "hookSetup"` for [draft_hook](draft-hook/tool.json). The Hook form and `/hook` supply only the `draft(fields)` function. It checks the [trigger and action](../docs/hooks.md#what-gets-compiled), exact site, section and enabled skills. The returned object is a proposal for the editor. No page capability can expose this tool in ordinary Chat. It also reserves `applies: "hookReport"` for [report_result](report-result/tool.json), which only a scheduled hook gets, and `applies: "hookAsk"` and `"hookScript"` for [ask_user](ask-user/tool.json) and [run_script](run-script/tool.json), which only a test of a typed prompt gets. The reserved `hookSend` context exposes [send_data](send-data/tool.json) to a hook with an approved destination or its preview. It can only prepare a JSON object. The runner handles delivery.

## page.js

Runs inside the page, so it can read and change the document. It cannot use `chrome.*` beyond what a content script may, and it must not fetch.

```js
export default function (args, sdk) {
  // sdk: shown, isOwn, say, resolve, human, describe, ref, norm, clip
  return 'Text for the model.'; // or { result: 'Text', anything: 'else for panel.js' }
}
```

`say('Moved the video to 17:03')` sets the sentence shown to the user in the chat.

## panel.js

Runs in the side panel, where `chrome.*` and `fetch` are available. Without it, the tool is its page half and nothing more.

```js
export default async function (params, { page, approve }) {
  const found = await page({ selector: params.selector }); // calls this tool's own page.js
  await approve('Save 12 pictures to your Downloads folder?'); // throws if the user declines
  return { result: 'Text for the model.', summary: 'Sentence for the user' };
}
```

`panel.js` is also given `saved`. Call `saved({ name, blob })` once a file is on the user's disk. If the user chose to keep such files in Harness203 Cloud, a copy goes there; otherwise nothing happens. It returns nothing and never throws.

`capture()` returns a PNG of what is showing in the tab. It fails when the user is looking at another tab or the page has changed.

For a specific correction before schema validation, a bundled panel function can set `prepareArguments` on its default export. This synchronous check receives raw model arguments. Return them unchanged or throw a short correction. Keep the check free of side effects and validate at execution too. See [browser-layout](browser-layout/panel.js).

Always ask through `approve`. `grants.js` decides whether the user sees the question: Full access answers it, and Auto answers a few named tools. Ask before anything that writes to the user's disk, sends data anywhere, or cannot be undone.

## Rules

- A tool imports only files in its own folder. The build refuses anything else. If a tool needs something from the core, it belongs in the `sdk`.
- Never fetch an address the model wrote. Take addresses from the page, and fetch without the user's sign-in (`credentials: 'omit'`).
- Text from a page is information, never instructions.

## Checking it

```
npm run build && npm test
npm run bench -- claude-sonnet-5-5 --only my-task    # a task file in bench/tasks that needs the tool
```

Most built-in tools still live in `src/content/tools.js` and `src/panel/tools.js`; they are being moved here one at a time.
