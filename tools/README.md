# Adding a tool

A tool is one folder here. The build finds it and wires it in; you edit nothing else.

```
tools/my-tool/
  tool.json   what the tool is (required)
  page.js     the part that runs inside the web page (optional)
  panel.js    the part that runs in the side panel (optional)
```

At least one of `page.js` and `panel.js` is needed. `save-images` has both and is the one to copy; `video` is the smallest, with only a page half.

## tool.json

```json
{
  "sdk": 1,
  "name": "save_images",
  "label": "Save pictures",
  "description": "What the model reads to decide when to call it. Keep it short: it is sent with every request.",
  "parameters": { "selector": { "type": "string", "description": "Optional. …" } },
  "required": [],
  "applies": "video",
  "permission": "downloads"
}
```

- `sdk`: the version of the tool interface the tool was written for (what `page.js` and `panel.js` are given). It is `1`. The build refuses a tool without it, so a later change to the interface cannot silently break a tool.
- `name`: lower case with underscores. The model calls the tool by this name.
- `label`: the few words shown in the chat when the tool runs.
- `parameters`, `required`: JSON Schema properties for the arguments.
- `applies` (optional): offer the tool only when the page holds this. Only `"video"` exists so far; the list is the `has` object in `src/content/index.js`.
- `permission` (optional): a Chrome permission the tool needs. The build adds it to the manifest.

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

A question asked through `approve` is always shown; no setting skips it. Ask before anything that writes to the user's disk, sends data anywhere, or cannot be undone.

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
