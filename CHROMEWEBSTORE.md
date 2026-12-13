# Chrome Web Store Listing — Harness203: Browser Assistant

> Last Updated: 2026-12-09

## Store Listing

**Extension Name** [REQUIRED]
Harness203: Browser Assistant

**Short Description** [REQUIRED]
Ask any page, extract clean tables, restyle layouts, and automate tasks—with your own AI model (Claude, OpenAI, Ollama).

**Detailed Description** [REQUIRED]
Harness203 sits beside any web page in Chrome's side panel so you can ask questions about what you are viewing, pull clean tables, restyle page layouts, and automate repeating tasks using your own AI model.

FEATURES
• Ask about any page — Summarize articles, locate specific details, or answer questions about the page you have open without copying and pasting text.
• Select an area — Drag a box around a specific section of a page to ask about or run a skill on just that part.
• Extract clean tables — Turn lists, feeds, and search results (including long lists that load as you scroll) into structured tables you can copy to a spreadsheet, download as CSV, or send to your own webhook.
• Restyle and edit pages — Hide clutter, adjust readability, or reshape page layouts with one-click Undo and Hold-to-see-original comparison.
• Record and replay routines — Show Harness203 a series of clicks and form entries once, edit the plain-language steps, and replay them anytime without re-entering repetitive work.
• Reusable skills and external tools — Teach the assistant repeatable workflows with plain-text skill instructions, or connect your own MCP tool servers for extra capabilities.
• Bring your own AI model — Connect Anthropic (Claude), OpenAI, OpenRouter, or a local Ollama setup on your computer, and switch models anytime from the message box.
• Per-tab conversations and searchable history — Keep an independent conversation for each tab, save short site notes between chats, and search or export your question history.
• Built-in safety approvals — Reviews every click, form entry, external tool call, file download, and cross-site navigation with clear approval prompts before acting, and always asks before anything that looks like buying, sending, deleting, or entering private fields.

HOW TO USE
1. Click the Harness203 icon in Chrome's toolbar to open the side panel beside your active tab.
2. Review and accept the local-use Terms & Privacy notice, then add your AI provider (Anthropic, OpenAI, OpenRouter, or local Ollama) in Settings.
3. Type a question or request in the message box, click Select area to point at one part of the page, or type / to open commands, skills, and routines.
4. Approve any interactive actions when prompted, and use Undo changes or Hold to see original whenever you want to compare or revert page edits.

PRIVACY
Harness203 has no account sign-up, no analytics, and no developer servers. Your settings, API keys, history, memory notes, routines, and run logs stay locally on your device. Page content and messages are sent only to the AI provider, tool servers, or destinations that you explicitly configure (and nothing leaves your device when using local Ollama). You can disable or clear History, Memory, Traces, and page vision at any time in Settings.

PERMISSIONS
• Side panel — Displays the assistant beside your active tab so you can work alongside any page.
• Storage — Saves your provider settings, preferences, routines, skills, notes, and history locally on your device.
• Read and change data on websites you visit — Needed to read the page you ask about, highlight selected areas, extract tables, apply reversible layout edits, and replay recorded steps when you ask.
• Downloads — Saves page pictures, CSV tables, history exports, and run logs to your Downloads folder only when you click Download or approve saving images.

SUPPORT
Open source under the Apache License 2.0. The Harness203 name and logo are not covered by that licence. Report bugs, request features, or ask questions at https://github.com/mathaix/harness203/issues or email mmathew@claramap.com.

Version 0.1.0 — Initial Chrome Web Store release with per-tab side-panel chat, area selection, table extraction and CSV/webhook export, reversible page restyling, routine recording and replay, reusable skills, MCP tool server support, and multi-provider BYOK model switching.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Provides a side-panel AI browser assistant that lets users ask questions about, extract structured tables from, restyle, and automate tasks on web pages using their own AI model provider.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG (unboxed ember bolt) | ✅ Ready | `static/icons/128.png` (+ `16`/`32`/`48`) |
| Screenshot 1 [REQUIRED] | 1280×800 | ⬜ Not created | `store-assets/screenshot-1-chat-and-summary.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 | ⬜ Not created | `store-assets/screenshot-2-table-extraction.png` |
| Screenshot 3 [RECOMMENDED] | 1280×800 | ⬜ Not created | `store-assets/screenshot-3-area-select.png` |
| Screenshot 4 | 1280×800 | ⬜ Not created | `store-assets/screenshot-4-safety-approval.png` |
| Screenshot 5 | 1280×800 | ⬜ Not created | `store-assets/screenshot-5-settings-byok.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 | ⬜ Not created | `store-assets/promo-small-440x280.png` |
| Marquee Promo Tile | 1400×560 | ⬜ Not created | `store-assets/promo-marquee-1400x560.png` |

### Screenshot Notes
1. **Chat & Page Summary (`1280×800`)**: Show a clean article or documentation page on the left with the Harness203 side panel open on the right displaying a concise answer, plain-language step lines, and the composer toolbar (`Select area`, `Routines`, model selector).
2. **Table Extraction & Export (`1280×800`)**: Show a directory or listing page alongside the side panel displaying an extracted table card with row/column counts and the **Copy**, **Send**, and **CSV** action buttons.
3. **Select an Area (`1280×800`)**: Show the page with a dashed amber selection rectangle around a specific card or paragraph and the floating prompt bubble (`Ask about this area…`, `Skills ▾`, `Add to chat`).
4. **Safety Approval & Reversible Edits (`1280×800`)**: Show an approval prompt card in the side panel with the target element highlighted on the page, plus the **Hold to see original** and **Undo changes** controls visible.
5. **Bring Your Own Model (`1280×800`)**: Show the Settings view with provider choices (Anthropic, OpenAI, OpenRouter, Ollama), permissions toggles, and zero-telemetry notice (with no real API keys visible).

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `sidePanel` | permissions | Opens and manages an independent Harness203 assistant side panel per browser tab so users can chat about, restyle, or extract data from a webpage while keeping the page visible beside it. |
| `storage` | permissions | Stores user-configured AI provider settings and API keys, approval rules, trusted sites, memory notes, recorded routines, imported skills, conversation history, and optional run traces locally on the user's device via `chrome.storage.local` (restricted to trusted extension contexts; never synced off-device). |
| `identity` | permissions | Opens a provider sign-in window when a user connects OpenRouter or an integration and returns its OAuth callback to the extension. For Google sign-in, Chrome manages tokens for the selected Docs or Sheets scope. Harness203 does not request Chrome profile or email access. |
| `scripting` | permissions | Injects the page assistant on demand into tabs that were already open prior to installation or extension updates, and lazily into visible non-ad embedded frames when the user asks about a page containing them (rather than loading into every frame on every site). |
| `debugger` | permissions | Chrome does not allow this permission to be optional, so it is held from install, but nothing uses it until the user turns on real mouse and keyboard for a specific site (Settings → Permissions) or starts watching a tab's page errors and network requests (Settings → Extras). Used to dispatch trusted mouse and keyboard input on strict web apps that ignore script clicks, to open Chrome's native file picker so the user selects files themselves (the model never names file paths), and to capture redacted console and network diagnostics while the user watches a tab. Clicks ask first unless the user switched asking off or trusted that site; anything that looks like buying, sending or deleting always asks. The debugger detaches at the end of each turn, when the user stops watching, when the tab moves to another site, and when the side panel closes. |
| `downloads` | permissions | Saves images from the current webpage to the user's `Downloads/harness203/` folder (always requiring explicit per-action user approval first) and supports exporting extracted tables, history, and traces as local files. |
| `<all_urls>` | host_permissions | Harness203 is a general-purpose browser assistant that works on whichever website the user chooses to inspect, extract tables from, restyle, or automate. Because users trigger actions from buttons and chat prompts inside Chrome's side panel rather than solely from toolbar-icon clicks, `activeTab` does not grant tab access from side-panel interactions. Broad host permissions are also required so the side panel can connect directly to whichever AI model provider, local Ollama server, MCP tool server, or HTTPS webhook destination the user configures. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** Yes (stored locally on the user's device and transmitted only to third-party AI providers, MCP tool servers, or webhook destinations explicitly configured by the user; zero data is collected by or sent to the extension developer).

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | Yes, when it is on a page the user asks about | Only to the user's configured AI provider, approved MCP tool server, or clicked webhook destination, and only as part of a page the user asks about | Not sought or stored separately. Names, addresses and similar details are handled only as part of the website content the user chooses to work on | No |
| Health info | Yes, when it is on a page the user asks about | Only to the user's configured AI provider, approved MCP tool server, or clicked webhook destination, and only as part of a page the user asks about | Not sought or stored separately; handled only as part of website content the user chooses to work on | No |
| Financial info | Yes, when it is on a page the user asks about | Only to the user's configured AI provider, approved MCP tool server, or clicked webhook destination, and only as part of a page the user asks about | Not sought or stored separately; handled only as part of website content the user chooses to work on. Password and payment fields are excluded from routine recording | No |
| Authentication info | Yes | Only to the user's configured provider/server | User-entered AI provider API keys, MCP server bearer tokens and extra headers, and custom destination headers are stored locally in `chrome.storage.local` and sent only in requests to the corresponding endpoint configured by the user | Only the provider/server configured by the user |
| Personal communications | Yes, when the page the user asks about is a mailbox or chat | Only to the user's configured AI provider, approved MCP tool server, or clicked webhook destination, and only as part of a page the user asks about | Not sought or stored separately; handled only as part of website content the user chooses to work on | No |
| Location | No | No | Not collected | No |
| Web history | Yes | Only page URL/title of the active tab sent to the user's chosen AI provider when the user submits a prompt | Stores URLs and titles of pages where the user actively submitted a question in local History (up to 500 entries, optional and toggleable off in Settings); passive browsing is never recorded | Only the AI provider configured by the user (or webhook destination when the user clicks Send on a table) |
| User activity | Yes | No (stored locally only) | Records clicks, field entries (excluding passwords/cards), and selections only while the user explicitly enables Routine Recording so the user can replay their workflow | No |
| Website content | Yes | Only to the user's configured AI provider, approved MCP tool server, or clicked webhook destination | Reads text, structure, lists/tables, and optional visible-tab screenshots (when `/look` is enabled and used) from the active tab solely to fulfill the user's explicit request. When the user explicitly starts watching a tab's page errors and network requests and approves `read_console` or `read_network`, redacted console messages and network request metadata (with cookies, sign-in headers, tokens, keys, and response bodies removed) are sent to the user's configured AI provider | Only the third-party AI provider, MCP server, or destination explicitly configured and approved by the user |

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
https://github.com/mathaix/harness203/blob/main/PRIVACY.md

*(Note: Verify this URL is publicly accessible on GitHub before submission. The same Privacy Policy and Terms of Service are also bundled locally inside the extension at `privacy.html` and `terms.html`.)*

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
Claramap LLC

**Contact Email** [REQUIRED]
mmathew@claramap.com

**Support URL / Email** [RECOMMENDED]
https://github.com/mathaix/harness203/issues

**Homepage URL** [RECOMMENDED]
https://github.com/mathaix/harness203

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 0.2.1 | 2026-12-10 | Fix: real mouse and keyboard, file picker uploads, click at a point and tab watching now work; `debugger` moved from optional to required permission (Chrome does not allow it optional). | Draft |
| 0.2.0 | 2026-12-10 | Open Shadow DOM and embedded frames; saving pictures; opt-in per-site real mouse and keyboard, Chrome file picker uploads, click at a point; watching a tab's errors and network requests (redacted); optional `debugger` permission; Getting started guide. | Draft |
| 0.1.0 | 2026-12-09 | Initial Chrome Web Store release: per-tab side-panel AI assistant, area selection, table extraction & CSV/webhook export, reversible page restyling, routine recording & replay, reusable Markdown skills, MCP tool server client, multi-provider BYOK (Anthropic, OpenAI, OpenRouter, Ollama), and safety approval prompts. | Draft |

## Review Notes

### Known Issues / Limitations
- **Model access for review**: Harness203 has no hosted backend and bundles no key, so reviewers get a test key with a small spending limit in the private Test Instructions below.
- **Why `<all_urls>` instead of `activeTab`**: Users submit prompts and trigger tools from inside Chrome's side panel rather than clicking the toolbar icon for each action. In Manifest V3, `activeTab` does not grant tab access from side-panel interactions, so `<all_urls>` + `scripting` are required for the assistant to work on user-selected websites.
- **No remote executable code**: All JavaScript is bundled in the extension package with no `eval()`, `new Function()`, or external script loading. "Agent skills" (`SKILL.md` files) are plain-text Markdown instructions read by the user's AI model—never executable code—and always require full user review before saving and explicit approval before loading.
- **No obfuscation**: Code in `extension/` is standard esbuild bundle output (unobfuscated, no source maps included in the ZIP).
- **Independent project**: Harness203 is an independent open-source extension and is not affiliated with or endorsed by Anthropic, OpenAI, OpenRouter, or Ollama.

### Test Instructions for Reviewers

Paste this into the dashboard's private test instructions field, never into the public listing.
Fill in the key on submission day, and revoke it once the review is finished.

```
Harness203 needs an AI model to answer. Use this test key, which has a small spending limit:
  Provider: [Anthropic (Claude) or OpenRouter]
  API key:  [TEST KEY]

1. Open any article, for example https://en.wikipedia.org/wiki/Chrome_Web_Store
2. Click the Harness203 icon in the toolbar. The side panel opens beside the page.
3. Read the terms and click "I agree & continue". Choose the provider above.
4. For OpenRouter, click "Use an API key instead". Paste the key, pick a model
   and click "Save model", then "Start chatting".
5. Select a suggested question or type your own and press Enter.
   The answer appears in the panel. Each step it took is listed above the answer.
6. Optional: type "Hide the images on this page". Harness203 changes the page, and
   "Undo changes", below the message box, puts it back.
7. Optional: open a page with a list and start a new chat. Select the table
   suggestion showing the item count, or type "Extract the results into a table".
   Check the rows against the page and click "Copy" to paste into a spreadsheet.

Harness203 asks before it clicks, types, opens another site or saves a file.
```

Before submitting:
- Create a key used only for review. Set a spending limit on it: an OpenRouter key credit limit, or an Anthropic workspace limit. About $5 covers a review; one question costs a few cents.
- Choose a low-cost model for that provider in Settings, for example Claude Haiku.
- Try the steps yourself with that key in a fresh Chrome profile.
- After the review, revoke the key.

### Rejection History
*(None yet — first submission.)*
