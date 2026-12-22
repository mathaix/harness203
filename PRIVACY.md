# Privacy Policy

**Last Updated:** December 21, 2026

This Privacy Policy describes how the **Harness203** Google Chrome extension ("Harness203" or the "Extension") handles information when you use it. Harness203 is developed and provided by **Claramap LLC** ("Claramap", "we", "us"), [claramap.com](https://claramap.com).

---

## 1. No Server Collection or Telemetry

Harness203 runs locally inside your browser. We do not operate backend servers, and we do not collect, track, sell, or transmit your personal data, browsing history, usage analytics, or API keys to us.

## 2. Information Stored Locally on Your Device

Harness203 keeps the following data in Chrome's extension storage (`chrome.storage.local`), configured to trusted extension contexts so web pages cannot read it:

- **Providers & API keys:** Provider addresses, model lists and API keys you paste or authorize through OpenRouter. Removing a provider deletes the local copy. To revoke a key, delete it with the provider too.
- **Tool servers & destinations:** Server addresses, API keys, headers, OAuth client IDs, access and refresh tokens, and configured webhook destinations.
- **Settings & preferences:** Approval rules, trusted sites/skills, appearance, and feature toggles.
- **Memory, routines & skills:** Notes you or the model save, recorded routines, and added `SKILL.md` files.
- **Saved styles** include the name, site, path and CSS you chose. Matching pages can see the applied CSS even when the panel is closed.
- **Skill hooks** store the selected event, site, path, action, skill names and a fingerprint of the approved configuration.
- **History & traces:** Up to 500 past questions/answers (History) and up to 50 run logs (Traces), which may contain page text from chats and automatic skill runs, never your API keys.

The optional ChatGPT build stores plan credentials in macOS Keychain. Chrome stores the account registration, model list and a lookup ID. Sign out before uninstalling to remove the Keychain entry and request revocation.

Other keys and tokens are stored locally without additional encryption by Harness203. Conversations and extracted tables stay in panel memory until you start a new chat or close the panel. The undo journal lives in the page until you undo changes or leave the document.

## 3. Data Sent Directly to Third-Party Services You Choose

Harness203 sends data off your device **only** to services that you explicitly configure:

- **AI Model Providers** (e.g., Anthropic, OpenAI, OpenRouter, or a local Ollama instance): Receive your messages, saved memory notes (if enabled), excerpts of web pages read by tools, and screenshots of the visible tab when `/look` is used and enabled.
- **Drafting a hook in Hooks or Chat** sends your request, the site origin, enabled skill names and their eligibility for automatic runs to your selected model. Showing a saved shortcut stays local.
- **Automatic skill runs** can send skill instructions and page text to your selected model on matching page loads, path changes or successful skill completions while the tab’s panel is open. Turn off or delete the hook in Hooks to stop future runs.
- **MCP Tool Servers:** Receive connection requests and the arguments of permitted calls. For services with dynamic registration, the extension registers a client, opens the service’s sign-in page and exchanges and refreshes tokens directly with that service. Disconnect removes the local credentials. You can revoke access with the service.
- **Direct Notion connections** use the token you supply to verify access with Notion. Title searches, page IDs and approved note text go to the Notion API. Page content read in chat goes to your chosen model provider.
- **Google sign-in** asks for read and edit access to documents or spreadsheets when you connect each app. Chrome manages those tokens. Harness203 saves the connection details. If you paste a token manually, Harness203 stores it locally. Content read in chat goes to your chosen model provider.
- **Google Sheets export** sends the spreadsheet ID and range when you compare. Appending sends the previewed rows and, for an empty sheet, column headings.
- **Webhook Destinations:** Receive extracted table rows and source page metadata only when you click **Send** on a table.

### Skills

The one exception to the list above is a built-in skill that needs another service to do its job. A skill is a set of instructions you choose to run. A skill sends data only to the tool servers it names, and you are asked before it is used unless you chose to always allow it. A built-in skill that contacts any other service is listed here. It does so only while that skill is running, and never if you do not run it or have switched it off under Skills.

- **Find creators.** The connected search services (Tavily, Firecrawl or both) receive search queries and public links. Firecrawl also receives a fixed description of the task. As cards appear, the panel requests public previews from Instagram, TikTok, YouTube and their image hosts. Those services can see your IP address and requested previews. Requests omit cookies and referrers. Pictures stay in memory and you can cancel loading.

Your use of any third-party provider, tool server, or destination is governed by that service's own privacy policy and terms of service.

## 4. Chrome Permissions

Harness203 requests only the browser permissions required to function:

- `sidePanel` — displays the assistant beside your active tab.
- `storage` — saves your local settings, keys, hooks, routines, skills, memory, history, and traces on your device.
- `nativeMessaging` — the optional ChatGPT build uses the Mac companion for sign-in and Keychain access. Messages and page content go directly to OpenAI.
- `identity` — opens a service’s sign-in window and receives its OAuth callback, or requests access through Chrome for Google Docs and Sheets.
- `scripting` & `<all_urls>` — reads and edits the active page when you ask, enables area selection, records routines when started by you, and runs enabled hooks on matching pages.
- `downloads` — saves page images, CSV tables, history exports, and trace files to your computer when you choose to save or download them.

## 5. Your Controls and Data Deletion

You stay in full control of local data:

- Switch off **History**, **Memory**, **Traces**, or **Seeing the page (`/look`)** at any time in **Settings**.
- Delete individual notes, hooks, routines, skills, or history entries, or clear all History and Traces in the extension.
- Uninstall Harness203 from Chrome to remove all data stored in `chrome.storage.local`.

## 6. Changes and Contact

We may update this Privacy Policy by posting a revised version in this repository. Questions can be raised via [GitHub Issues](https://github.com/mathaix/harness203/issues) or by email at [mmathew@claramap.com](mailto:mmathew@claramap.com).

---

*Structure and standard privacy disclosures adapted from the [Basecamp open-source policies](https://github.com/basecamp/policies) under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) license.*
