# Changelog

## 0.2.1

### 2026-12-30 · Chrome Web Store candidate

The Store build adds optional Harness203 Cloud. The default build from source stays local. [Track the first Store submission](https://github.com/mathaix/harness203/issues/92).

#### What changes on first use

Review the terms, then connect a model to open Chat. You can use your own API key or a local model without a Harness203 account. On macOS, the [optional companion](docs/local-model-bridge.md#install-for-the-chrome-web-store) also supports a ChatGPT subscription. Installing it needs Node.js only: paste the guide’s prompt into a coding agent or run two lines in Terminal. Chrome asks for native messaging access only when you choose that sign-in method.

#### Harness203 Cloud

- Open **Account** to preview the workspace before signing in. Cloud is free during beta. Your model provider may charge separately.
- Sign in with Google to continue new chats across browsers, search saved tables and documents, and share skills and routines. Earlier local chats stay on this device until you save them.
- Browser sync for model keys and tool credentials, activity uploads, and screenshot and file uploads each start **off**. [Review what syncs](docs/features/extension-sign-in.md#what-syncs) or [read the privacy policy](PRIVACY.md#4-harness203-cloud-optional-sign-in).
- Pausing sync applies to every panel in this browser profile. If you open Account during startup, reconnecting keeps the tab open and shows the saved pause status.

#### Local storage and connections

- Harness203 now encrypts saved chats in History, traces, notes, feedback, routines, added skills, hooks, hook results and saved styles. It also encrypts the local Cloud cache and files waiting to upload. The key stays in your Chrome profile. Older builds cannot read converted records.
- Model and tool servers on other computers now require HTTPS, including servers on your home or office network. For a server on this computer, you can still use HTTP with `localhost`, `127.0.0.1` or `[::1]`.

#### Browsing and automation

| Feature | What you can do |
| --- | --- |
| Tabs and tables | Attach pages with `/tabs`, compare them in one chat and combine rows in a full table. Copy the results or export a CSV. |
| Screenshots | Use `/snap` to save a PNG without a model call. Choose **Select area → Snap** to save a crop, or ask about it with `/look`. |
| [Video Grid](docs/guide.md#watch-videos-together) | Open 2–12 videos in one tab. Rearrange tiles during playback, adjust audio and undo layout edits. |
| [Scheduling](docs/guide.md#scheduling) | Choose a page, time and task. Approved checks can run while Chrome is open, even with the panel closed. |
| [Hooks](docs/hooks.md) | Suggest or run a skill on a matching page, a path change or a successful skill run. Keep the panel open for these triggers. Saved styles also work with it closed. |
| Skills and tools | Build and inspect reusable skills, connect a tool server and search with a provider you choose. Imported skill scripts never run. |
| Chat and diagnostics | Use `/compact` to shorten a long chat. Select a reply’s timing bar to inspect the run, or use `/watch` to review page errors and requests. |

#### Approvals and fixes

- **Ask first** remains the default. **Auto** still asks before purchases, sends and deletions. **Full access** can take those actions without asking on the sites in the current chat. Review a scheduled task’s permissions before saving it.
- If a button’s wording changes while you review a click, Harness203 asks again. Keyboard activation now uses the same checks as a click.
- A message sent while the panel starts waits for settings to load. The full-table button stays readable on hover in light and dark themes.

[Earlier development notes](https://github.com/mathaix/harness203/blob/b5743394b27c5dd96e9f2338de3c5324781475ca/CHANGELOG.md) · [Video Grid changes](https://github.com/mathaix/harness203/pull/85) · [Cloud sync](https://github.com/mathaix/harness203/pull/87) · [Store preparation](https://github.com/mathaix/harness203/pull/93)

### 2026-12-10 · Earlier source build

The [original 0.2.1 build](https://github.com/mathaix/harness203/pull/15) moved the debugger permission to installation. Chrome had dropped it when it was optional in 0.2.0. Real browser input and tab watching remain off until you enable them. This fixed real clicks, keyboard input, file pickers and tab diagnostics.

## 0.2.0

### 2026-12-10 · Source release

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

## 0.1.0

### 2026-12-09 · First public source release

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
