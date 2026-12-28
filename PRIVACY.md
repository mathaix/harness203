# Privacy Policy

**Last Updated:** December 27, 2026

This policy covers the Harness203 Chrome extension from [Claramap LLC](https://claramap.com) (“Claramap”, “we”).

## 1. Your browser. Your model. Your choice.

Harness203 is an open-source AI browser assistant that runs in Chrome. You choose your model provider, the tools you connect and the pages you share.

Model requests go directly to your chosen provider or local model. Unless you sign in to Harness203 Cloud, Claramap receives no browsing data, API keys or usage telemetry from the extension, and Chrome stores your settings, history and traces on your device. Signing in is optional and changes this: section 4 says what Claramap then receives and stores.

Vision is on by default. A supported model can request a screenshot of the visible tab, including private information on screen. You can turn off vision, history, memory and traces in Settings. Connected tools, websites and image previews can still use the network when you run a local model.

Harness203 uses and transfers user data only to provide the features you request, in accordance with the Chrome Web Store User Data Policy, including its Limited Use requirements. We do not sell user data or use it for advertising or credit decisions.

## 2. Information Stored Locally on Your Device

Harness203 keeps the following data in Chrome's extension storage (`chrome.storage.local`), configured to trusted extension contexts so web pages cannot read it:

- **Providers & API keys:** Provider addresses, model lists and API keys you paste or authorize through OpenRouter. Removing a provider deletes the local copy. To revoke a key, delete it with the provider too.
- **Tool servers & destinations:** Server addresses, API keys, headers, OAuth client IDs, access and refresh tokens, and configured webhook destinations.
- **Settings & preferences:** Approval rules, trusted sites/skills, appearance, and feature toggles.
- **Memory, routines & skills:** Notes you or the model save, recorded routines, and added `SKILL.md` files.
- **History and traces.** Chrome can keep up to 500 history entries and 50 traces, subject to size limits. They may include page addresses, titles, prompts, answers, actions, tool inputs and results. These can contain sensitive page content. Review exports before sharing.
- **Feedback.** Chrome can store up to 200 feedback notes, subject to size limits, even when trace recording is off. Notes can include the site origin and a reference to the chat’s trace. Trace exports can include these notes. Clearing traces also deletes the notes.

ChatGPT subscription access on macOS uses a separately installed companion. It receives a one-time sign-in code on this Mac and manages tokens in macOS Keychain. The panel sends prompts and tool results directly to OpenAI. Chrome stores the account registration, model list and a lookup ID. Sign out before uninstalling to remove the Keychain entry and request revocation. Removing the extension alone leaves the companion and Keychain entries on the Mac.

Harness203 adds no extra encryption to credentials in Chrome storage. The live conversation and table cards stay in panel memory. Starting a new chat or closing the panel clears them. Saved history, traces, notes and routines remain until removed or replaced. The page keeps its undo steps in memory until you undo the changes or reload the page.

## 3. Data Sent Directly to Third-Party Services You Choose

When you use a hosted model, the provider processes the information below. With a local model, model requests go to your local endpoint. Connected services, website actions and image requests can still use the network. Use HTTPS for remote connections. A custom model or local network tool server set up with plain HTTP can expose messages and credentials in transit.

- **Model providers** such as Anthropic, OpenAI, Google Gemini and OpenRouter receive your messages, page titles and addresses, enabled memory, selected text and tool results. These can include content from attached tabs, connected services and, when vision is enabled and used, a screenshot of the visible tab. Pages can contain names, locations, private messages, health or financial information. A model that supports images can request a screenshot on its own. Vision is on by default. Use only pages you are comfortable sharing with your provider.
- **Tool servers** receive connection requests and arguments for allowed calls, which can include page content. Saved connections can reconnect when the panel opens. Sign-in may register a client, open the service’s sign-in page and exchange or refresh tokens. Disconnect removes local credentials. You can also revoke access with the service.
- **Direct Notion connections** use the token you supply to verify access with Notion. Title searches, page IDs and approved note text go to the Notion API. Page content read in chat goes to your chosen model provider.
- **Google Docs and Sheets.** Builds configured for Google sign-in request read and edit access separately for each app you connect. Chrome manages sign-in tokens. Harness203 stores manually pasted tokens locally. Content read in chat goes to your chosen model provider.
- **Google Sheets export** sends the spreadsheet ID and range when you compare. Appending sends the previewed rows and, for an empty sheet, column headings.
- **Webhook destinations** receive table rows and, in batch mode, the source page address and title when you choose to send the table.

When you record a routine, the extension captures clicks, selections and field entries. It masks recognized password and payment fields. When you finish, your model can receive the steps, starting address and title to draft the routine. Review the steps for sensitive values.

When you navigate, fill in forms or load external resources, the sites involved receive the corresponding requests. A file upload uses Chrome’s file picker so you choose the file.

### Skills

Skills give your model instructions for a task. You can approve a skill for one use, for a chat or persistently. That approval can also allow calls to its named servers during the turn.

- **Find creators.** The connected search services (Tavily, Firecrawl or both) receive search queries and public links. Firecrawl also receives a fixed description of the task. As cards appear, the panel requests public previews from Instagram, TikTok, YouTube and their image hosts. Those services can see your IP address and requested previews. Requests omit cookies and referrers. Pictures stay in memory and you can cancel loading.

Your use of any third-party provider, tool server, or destination is governed by that service's own privacy policy and terms of service.

## 4. Harness203 Cloud (optional sign-in)

Harness203 Cloud is an optional account service run by Claramap. It exists only in builds that include sign-in, at present an invited pilot at staging.harness203.dev. The Chrome Web Store edition does not include it. If you do not sign in, nothing in this section applies to you.

When you sign in with Google, Google tells Claramap your name, your email address and whether that address is verified. Claramap does not receive your Google password.

While you are signed in, the extension sends the following to Claramap, which stores it so your other signed-in browsers and your account page can use it:

- **Chats.** Chats begun while signed in are saved by themselves after the first reply: your questions, the assistant’s replies, tables it built and the addresses and titles of pages it cited. Replies can contain text from pages you visited. “Stop syncing” keeps later turns of a chat on the device.
- **Saved work.** Documents, tables, memory notes, skills and routines you save.
- **Model providers and tool servers, only if you turn this on.** Their addresses and model lists, and the API keys, headers and tokens you entered for them. Claramap encrypts these in storage but holds the key, so the service can read them. They are sent to your other signed-in browsers, and keys you add in a browser are saved to the account, only if you turn on key sync on your account page. It is off by default, and turning it off again deletes nothing already saved. ChatGPT subscription credentials, tool connections made through a service’s own sign-in window, and your approval choices stay on the device.
- **Devices and sessions.** A record of each browser signed in to the account, with sign-in times, and how much storage the account uses.
- **Runs, only if you turn this on.** History and traces are not uploaded unless you turn on “Saving runs” on your account page. With it on, each new run uploads what you asked, the page’s address and title, the reply, the actions taken, and each step’s tool name, timing, result and summary. A second, separate choice also uploads the prompt as sent to the model, what each tool was given and returned (which includes text from pages), error text, what the model said, token counts and the questions you were asked. Runs from before you turned a choice on are not uploaded. Turning it off stops new uploads and deletes nothing.
- **Agent keys, only if you create one.** A key you create on your account page lets whoever holds it read your saved runs, and, if you allow it, send notes into your account, read full run details, or search your saved chats, documents, tables, memory notes and skills. Claramap stores the notes an agent sends and a list of when each key was used.

Each browser also has a “Pause sync on this browser” switch in its account menu. While it is on, that browser uploads and downloads nothing. Work waiting to be saved is sent when you turn it off, and runs started while paused are never uploaded. Signing out turns the pause off.

Before sending, the extension removes saved keys, text that looks like a key or token, and the query part of links. This is a filter, not a guarantee: other private text on a page is sent as it was read.

Claramap uses this data only to provide the account features above. It is stored with Cloudflare, which processes it for Claramap. Signing out stops further uploads from that browser and leaves what is stored in place. From your account page you can delete saved chats, tables, documents, memory notes, skills, routines, runs and notes sent by agents, download a copy of your saved work, and delete the whole account. A table that is part of a chat is deleted with that chat. The download leaves out full run details and notes sent by agents.
## 5. Chrome Permissions

Harness203 requests only the browser permissions required to function:

- `sidePanel` — displays the assistant beside your active tab.
- `storage` — saves your local settings, keys, routines, skills, memory, history, and traces on your device.
- `nativeMessaging` — the Web Store edition requests this optional permission when you choose to sign in with a ChatGPT subscription. It lets Chrome start the Mac companion for sign-in and Keychain access. The unpacked ChatGPT build requests it at install. Other providers do not need it.
- `identity` — opens a service’s sign-in window and receives its OAuth callback, or requests access through Chrome for Google Docs and Sheets.
- `scripting` and `<all_urls>` let the extension work on websites you choose, including attached tabs and embedded frames. A page script loads on matching pages. It supports reading, selecting, editing and recording tasks. Simply visiting a page does not add it to History or send it to a model.
- `debugger` is required at installation for two features that start off disabled. Real mouse and keyboard input works on sites you enable. When you start /watch for a tab, the extension temporarily records redacted console messages and network metadata. Sharing these details with your model requires approval. Network logs omit request and response bodies, cookies and authorization headers.
- `downloads` saves pictures after approval. The panel requests the pictures from their hosts without sending cookies or referrers.

## 6. Your Controls and Data Deletion

You stay in full control of local data. Section 4 covers data held by Harness203 Cloud if you signed in.

- Switch off **History**, **Memory**, **Traces**, or **Seeing the page (`/look`)** at any time in **Settings**.
- Delete individual notes, routines, skills, or history entries, or clear all History and Traces in the extension.
- Uninstall Harness203 from Chrome to remove all data stored in `chrome.storage.local`.

Clearing local records does not delete downloaded files or copies held by your providers or connected services. Each service sets its own retention and model training policies.

## 7. Changes and Contact

We may introduce further optional services that process additional data. Before those services begin processing your data, we will update this policy, explain what information they use, why and who receives it, and obtain your consent where required.

We publish updates in the project repository. Contact us via [GitHub Issues](https://github.com/mathaix/harness203/issues) or by email at [mmathew@claramap.com](mailto:mmathew@claramap.com).

---

*Structure and standard privacy disclosures adapted from the [Basecamp open-source policies](https://github.com/basecamp/policies) under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) license.*
