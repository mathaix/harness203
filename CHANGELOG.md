# Changelog

Notable changes to Harness203. Versions follow the `version` in `static/manifest.json`.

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

- Chrome's debugger permission is optional. It is asked for only when you turn on real mouse and keyboard or watch a tab, and given back when nothing uses it.

**Known limits**

- Closed Shadow DOM, and frames that block scripts, are not read or changed.
- The browser tests cannot grant the debugger permission, so real clicks are checked by hand, not by the tests.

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
