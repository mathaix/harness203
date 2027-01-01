# Privacy Policy

**Last Updated:** December 31, 2026

This policy covers the Harness203 Chrome extension, website and optional Cloud service from [Clara LLC](https://claramap.com) (“we”).

## Two ways to use Harness203

Harness203 is free and works without signing in. Harness203 Cloud adds optional sync across browsers. Section 4 explains what changes when you sign in.

| | Harness203 (free, no sign-in) | Harness203 Cloud (optional sign-in) |
| --- | --- | --- |
| **What Harness203 receives** | Nothing through the extension. Only what you send us yourself, such as a support message. | Your email address and an OAuth login identifier, and what section 4 lists. |
| **Chats, tables, documents and notes** | Stay in Chrome on your device. | Saved in Cloud, unless you pause sync or stop syncing a chat. |
| **Model keys and tool connections** | Stay on your device. | Key sync starts off. Connections you save on the website are stored in Cloud even with sync off. |
| **History and traces of runs** | Stay on your device. | Saved in Cloud only if you choose it. “Saving runs” starts off. |
| **Snaps and saved files** | Stay on your device. | Saved in Cloud only if you choose it. “Also save snaps and files” starts off. |
| **Who can see what you save** | Only you, on your device. | Your work is private to your account. The service can read it to provide Cloud features. Agents you authorize can read the data you allow. |
| **Pages you work on** | Sent to the model provider you chose, never to Harness203. | The same. Chats saved to your account can contain text from those pages. |
| **Records of your requests** | Harness203 holds none. | Cloud uses a keyed hash of your network address to limit sign-in and agent requests. Cloudflare can keep your IP address and browser details for up to seven days. |
| **Deleting** | Remove it in the extension, or uninstall. | Delete items or the whole account on your account page. Recovery copies can remain for up to 30 days. |

## 1. Your browser. Your model. Your choice.

Harness203 is an open-source AI browser assistant that runs in Chrome. You choose your model provider, the tools you connect and the pages you share.

Model requests go directly to your chosen provider or local model. OpenRouter passes them on to the company that runs the model. Unless you sign in to Harness203 Cloud, the extension has no built-in connection that sends your browsing data, API keys or usage telemetry to Harness203. We then receive data only if you send it to us, such as in a support message, or if you connect Harness203 to an address we run. Chrome stores your settings, history and traces on your device. Signing in is optional and changes this: section 4 says what Harness203 Cloud then receives and stores.

Vision is on by default. A supported model can request a screenshot of the visible tab, including private information on screen. You can turn off vision, history, memory and traces in Settings. Connected tools, websites and image previews can still use the network when you run a local model.

Harness203 uses and transfers user data only to provide the features you request, in accordance with the Chrome Web Store User Data Policy, including its Limited Use requirements. We do not sell user data or use it for advertising or credit decisions.

### Data categories

The Chrome Web Store groups user data into categories. This is how Harness203 handles each one. It is kept on your device or sent to the services you set up and the sites involved in your task. If you sign in to Cloud, section 4 also applies.

- **Personally identifiable information.** Names, contact details and account names can appear in pages, messages and tool results. ChatGPT sign-in returns an account identifier, which Chrome stores.
- **Authentication information.** API keys, headers and sign-in tokens you provide. They are saved on your device and sent to the address set up for that service. If you enable key sync, Harness203 Cloud also receives the credentials described in section 4. A request that carries one stops if the address redirects somewhere else. So does a table sent to a webhook.
- **Personal communications.** Emails, messages and comments, when you use Harness203 on a page or connected service that contains them.
- **Web history.** The address, title and time of pages you use Harness203 on, or that an automatic skill runs on, saved in History or traces. It does not keep a list of your other browsing.
- **User activity.** Clicks, selections and typing while you record a routine, and redacted console and network details, including cookie names and protections, after you start /watch. Neither is recorded at other times.
- **Website content.** Text, tables, links, form fields, images and screenshots from pages you work with, and from matching pages if you turn on an automatic skill run.
- **Location, health and financial information.** Harness203 does not ask for these or use Chrome’s location permission. They are included when they appear on a page, in a form field or in your message. Services you contact can see your IP address.

## 2. Information Stored Locally on Your Device

Harness203 keeps the following data in Chrome's extension storage (`chrome.storage.local`), configured to trusted extension contexts so web pages cannot read it:

- **Providers & API keys:** Provider addresses, model lists and API keys you paste or authorize through OpenRouter. Removing a provider deletes the local copy. To revoke a key, delete it with the provider too.
- **Tool servers & destinations:** Server addresses, API keys, headers, OAuth client IDs, access and refresh tokens, and configured webhook destinations.
- **Settings & preferences:** Approval rules, trusted sites/skills, appearance, and feature toggles.
- **Memory, routines & skills:** Notes you save, including ones the model suggests, recorded routines, and added `SKILL.md` files.
- **Saved styles** include the name, site, path and CSS you chose. Matching pages can see the applied CSS even when the panel is closed.
- **Hooks** store the selected event, site, path, action, skill names, your prompt, the steps built from it and a fingerprint of the approved configuration. Each hook keeps up to ten results, including the most recent successful delivery for its current schedule. Results include the time, outcome, a general reason, and the seconds, requests and tokens used. These results hold no page address, title or text. A hook on a schedule also keeps the address of the page it opens, and with each result a short message and value taken from that page, up to 200 of the rows it collected there, and a fingerprint of its answer. A hook that sends data also keeps up to 20 delivery records, plus up to 100 that were never confirmed: the time, whether it arrived, a random ID and a fingerprint of the data. They do not hold the data.
- **History and traces.** Chrome can keep up to 500 history entries and 50 traces, subject to size limits. They may include page addresses, titles, prompts, answers, actions, tool inputs and results, including those from automatic skill runs. These can contain sensitive page content. Review exports before sharing.
- **Feedback.** Chrome can store up to 200 feedback notes, subject to size limits, even when trace recording is off. Notes can include the site origin and a reference to the chat’s trace. Trace exports can include these notes. Clearing traces also deletes the notes.

ChatGPT subscription access on macOS uses a separately installed companion. It receives a one-time sign-in code on this Mac and manages tokens in macOS Keychain. The panel sends prompts and tool results directly to OpenAI. Chrome stores the account registration, model list and a lookup ID. Sign out before uninstalling to remove the Keychain entry and request revocation. Removing the extension alone leaves the companion and Keychain entries on the Mac.

Harness203 uses AES-256 to encrypt saved credentials, site permissions, history, traces, notes, feedback, routines, added skills, styles, hooks and hook results. It also encrypts the local Cloud cache and files waiting to upload. Some settings, connection details and record identifiers remain readable in storage.

The key stays in your Chrome profile. Someone with access to the whole profile may still read your data. Losing the key can make local copies unreadable. If you choose to set unreadable items aside at startup, the extension keeps their encrypted originals in this profile until you clear the extension’s data.

The live conversation and table cards stay in panel memory. Starting a new chat or closing the panel clears them. Saved history, traces, notes and routines remain until removed or replaced. The page keeps its undo steps in memory until you undo the changes or reload the page.

## 3. Data Sent Directly to Third-Party Services You Choose

When you use a hosted model, the provider processes the information below. Gemini Nano runs in Chrome. Apple Intelligence runs through a separate helper on your Mac. If you choose a model server, requests go to its configured address. Connected services, website actions and image requests can still use the network.

Model servers, tool servers and webhooks must use HTTPS unless they run on this computer. This includes servers on other devices on your local network.

- **Model providers** such as Anthropic, OpenAI, Google Gemini and OpenRouter receive your messages, page titles and addresses, enabled memory, selected text and tool results. These can include content from attached tabs, connected services and, when vision is enabled and used, a screenshot of the visible tab. Pages can contain names, locations, private messages, health or financial information. A model that supports images can request a screenshot on its own. Vision is on by default. Use only pages you are comfortable sharing with your provider.
- **Browser search.** When you allow a `browser_search` request, once or ahead of time, Chrome sends your search terms to Google, Bing or YouTube in a temporary tab using your usual cookies and sign-in. Your model receives result links and short excerpts.
- **Visual Explainer.** The player uses local files you choose for images, video and narration. Record captures the presentation and any attached narration file, without the desktop, microphone or other tabs. Device voice preview uses an installed local voice. Research and the script remain subject to the chat and model choices above.
- **Video Grid.** When you approve a grid or replace a video, Chrome loads the selected embeds from YouTube, TikTok or Instagram. Those services can receive your IP address, playback activity and any cookies Chrome allows. For approved YouTube embeds in that tab, Harness203 sends its app name and extension ID in the Referer header. The grid does not report playback to your model.
- **Describing a hook in Chat** sends your request, the site origin, enabled skill names and their eligibility for automatic runs to your selected model. Showing a saved shortcut stays local.
- **Hooks that run by themselves** act without asking again, because creating the hook is your approval. They can read, click, type, open pages and save files on the site you made them for and on sites you name in the prompt. They can send your prompt, skill instructions and page text to your selected model on matching page loads, path changes or successful skill completions while the tab’s panel is open. **Test on this page** does the same when you press it, and can take several requests to your model while it builds the hook. Turn off or delete the hook in Hooks to stop future runs.
- **Hooks on a schedule** run with the panel closed while Chrome is open. At the times you choose, the extension opens the page you chose in a background tab, with your own sign-in to that site, and sends your prompt, skill instructions, page text and up to five earlier results to your selected model.
- **Tool servers** receive connection requests and arguments for allowed calls, which can include page content. Saved connections can reconnect when the panel opens. Sign-in may register a client, open the service’s sign-in page and exchange or refresh tokens. Disconnect removes local credentials. You can also revoke access with the service.
- **Direct Notion connections** use the token you supply to verify access with Notion. Title searches, page IDs and approved note text go to the Notion API. Page content read in chat goes to your chosen model provider.
- **Google Docs and Sheets.** Builds configured for Google sign-in request read and edit access separately for each app you connect. Chrome manages sign-in tokens. Harness203 stores manually pasted tokens locally. Content read in chat goes to your chosen model provider.
- **Google Sheets export** sends the spreadsheet ID and range when you compare. Appending sends the previewed rows and, for an empty sheet, column headings.
- **Webhook destinations** receive table rows and, in batch mode, the source page address and title when you choose to send the table. If you choose a destination for a hook and save it, the skill can automatically send data there, including information from the page and earlier results. Batch delivery includes the page address, title, hook name, event and time. Test on this page previews the data. Send this once delivers that preview.

When you record a routine, the extension captures clicks, selections and field entries. It masks recognized password and payment fields. When you finish, your model can receive the steps, starting address and title to draft the routine. Review the steps for sensitive values.

When you navigate, fill in forms or load external resources, the sites involved receive the corresponding requests. A file upload uses Chrome’s file picker so you choose the file.

### Skills

Skills give your model instructions for a task. You can approve a skill for one use, for a chat or persistently. That approval can also allow calls to its named servers during the turn.

- **Find creators.** The connected search services (Tavily, Firecrawl or both) receive search queries and public links. Firecrawl also receives a fixed description of the task. As cards appear, the panel requests public previews from Instagram, TikTok, YouTube and their image hosts. Those services can see your IP address and requested previews. Requests omit cookies and referrers. Pictures stay in memory and you can cancel loading.

Your use of any third-party provider, tool server, or destination is governed by that service's own privacy policy and terms of service.

## 4. Harness203 Cloud (optional sign-in)

Clara LLC runs Harness203 Cloud. It is free during beta. You can sign in at [harness203.dev/account](https://harness203.dev/account/). The Chrome Web Store edition connects to harness203.dev when you choose to sign in. Development builds may use a separate test service. If you do not sign in, nothing in this section applies to you.

### What your sign-in provider tells Harness203 Cloud

You sign in through a sign-in provider, at present Google. The provider tells Harness203 Cloud your email address, whether that address is verified, and an OAuth login identifier for your account with them. Harness203 Cloud does not ask the provider for your name, and does not receive your password or access to anything else in that account.

### Sent while you are signed in

The extension sends the following to Harness203 Cloud, which stores it so your other signed-in browsers and your account page can use it:

- **Chats.** Chats begun while signed in are saved by themselves after the first reply: your questions, the assistant’s replies, tables it built and the addresses and titles of pages it cited. Replies can contain text from pages you visited. “Stop syncing” keeps later turns of a chat on the device.
- **Saved work.** Documents, tables and memory notes you save, along with skills, routines and hook descriptions and instructions you share. Hook schedules, scripts, send addresses and approvals stay in the original browser.
- **Devices and sessions.** A record of each browser signed in to the account, with sign-in times, and how much storage the account uses.

### Sent only if you choose it

Each of these is off until you turn it on or do it yourself:

- **Model providers and tool servers.** If you save a connection on the website, Harness203 Cloud receives its address, model list and the API keys, headers or tokens you supply, even with key sync off. Harness203 Cloud encrypts these in storage but holds the key, so the service can read them. They are sent to your other signed-in browsers, and keys you add in a browser are saved to the account, only if you turn on key sync on your account page. It is off by default, and turning it off again deletes nothing already saved. ChatGPT subscription credentials, tool connections made through a service’s own sign-in window, and your approval choices stay on the device.
- **Runs, only if you turn this on.** History and traces are not uploaded unless you turn on “Saving runs” on your account page. With it on, each new run uploads what you asked, the page’s address and title, the reply, the actions taken, and each step’s tool name, timing, result and summary, with the run’s token counts and the host name of the model service. A second, separate choice also uploads the prompt as sent to the model, what each tool was given and returned (which includes text from pages), error text, what the model said, each reply’s token counts and the questions you were asked. Runs from before you turned a choice on are not uploaded. Turning it off stops new uploads and deletes nothing.
- **Snaps and files, only if you turn this on.** With “Also save snaps and files” on, every picture the assistant takes of a page, and every picture, table (CSV), skill or routine file harness203 saves to your Downloads folder, is uploaded with its name, the time, and the page’s title and address without its query. A picture shows whatever was on the screen, which can include names, messages or balances, and nothing in it is blotted out. Harness203 Cloud can read these files. Other downloads in Chrome are never uploaded, nor are your exports of History and Traces. It is off by default, applies to every browser signed in to the account, and turning it off stops new uploads and deletes nothing.
- **Agent keys, only if you create one.** You can allow an agent to send notes only, read saved runs and notes, or do both. A notes-only key cannot read your account. With additional permission, a reader can see full run details, search chats, documents, tables, memory notes and shared definitions, or list and download saved snaps and files. Harness203 Cloud stores the notes an agent sends and a list of when each key was used.

Use “Pause sync on this browser” in Account to pause uploads and downloads of saved work. The extension can still check your session. When you resume, waiting work syncs. Runs, pictures and files created during the pause stay on this device. Signing out clears the pause.

Before sending run details, the extension removes saved keys, text that looks like a key or token, and the query part of links. This is a filter, not a guarantee: other private text on a page is sent as it was read, and pictures are not filtered at all.

### Where it is kept, and deleting it

What you save is private to your account. If you give an external agent a key with read access, the agent can retrieve the data you allow. Revoking the key stops future access. The agent may keep copies it already received.

Harness203 Cloud uses your data only to provide the account features above and does not sell it. Harness203 Cloud is the service that stores it, so it is technically able to read it, as the items above say where it matters. It is stored with Cloudflare, which processes it for Harness203 Cloud. When your browser or the extension contacts the service, Cloudflare can also keep a record of the request, including your IP address and browser details, for up to seven days.

Signing out stops further uploads from that browser and leaves what is stored in place. From your account page you can delete saved chats, tables, documents, memory notes, shared skills, routines and hook descriptions, runs, snaps, files and notes sent by agents, download a copy of your saved work, and delete the whole account. A table that is part of a chat is deleted with that chat. The download leaves out full run details and notes sent by agents, and lists your snaps and files without the files themselves, which you can download one at a time.

Deleting removes the item, or the account, from the service at once. Cloudflare keeps recovery copies of stored data for up to 30 days so that a fault can be undone, and what you deleted can remain in those copies until they expire. Harness203 Cloud uses them only to recover from a fault. If a recovery ever brings back an account that was deleted, Harness203 Cloud deletes it again.

## 5. Chrome Permissions

Harness203 uses these browser permissions:

- `sidePanel` — displays the assistant beside your active tab.
- `storage` — saves your local settings, keys, hooks, routines, skills, memory, history, and traces on your device.
- `alarms` — starts the hooks you put on a schedule, at the times you chose.
- `nativeMessaging` — the Web Store edition requests this optional permission when you choose ChatGPT subscription or Apple Intelligence on Mac. The ChatGPT companion handles sign-in and Keychain access. A separate Apple helper sends prompts, page context and tool results to the model on this Mac. It has no role in sign-in. The unpacked ChatGPT build requests it at install. Other providers do not need it.
- `identity` — opens a service’s sign-in window and receives its OAuth callback, or requests access through Chrome for Google Docs and Sheets.
- `scripting` and `<all_urls>` let the extension work on websites you choose, including attached tabs and embedded frames. A page script loads on matching pages. It supports reading, selecting, editing and recording tasks, and applies the styles and hooks you saved. Simply visiting a page does not add it to History or send it to a model, unless you turned on an automatic skill run for that page. Runs on a page visit need the panel open. Runs on a schedule do not.
- `debugger` is required at installation for two features that start off disabled. Real mouse and keyboard input works on sites you enable. When you start /watch for a tab, the extension temporarily records redacted console messages and network metadata. Sharing these details with your model requires approval, which Full access gives for the chat. Hooks cannot read them. Network logs omit request and response bodies, cookie values and authorization headers. If you run `/security-check` while watching, it also reads the page’s forms and scripts on your device. After you approve, your model receives header and cookie settings, cookie names, page, form and script addresses, library versions and the line numbers of risky code. It does not receive cookie values or the scripts themselves.
- `declarativeNetRequestWithHostAccess` lets Video Grid identify Harness203 to YouTube so embedded videos can play. A temporary rule sets the Referer header to the app name and extension ID only for the YouTube videos you select in that grid tab. The rule is removed when you leave the grid or remove its last YouTube video.
- `downloads` saves pictures from a page, or a screenshot of its visible part, after you approve each save or choose not to be asked. A hook you created saves them without asking again. Typing `/snap` or pressing Snap in Select area saves a screenshot without a further question. The panel requests a page’s pictures from their hosts without sending cookies or referrers. The extension also uses this permission to learn when a picture it saved has finished, and does not look at your other downloads. A saved screenshot is not sent to your model. It stays on your computer unless you turned on “Also save snaps and files harness203 saves” in section 4.

## 6. Your Controls and Data Deletion

You can manage local data. Section 4 covers data held by Harness203 Cloud if you signed in.

- Switch off **History**, **Memory**, **Traces**, or **Seeing the page (`/look`)** at any time in **Settings**.
- Delete individual notes, hooks, routines, skills, or history entries, or clear all History and Traces in the extension.
- Clear a hook’s activity in Hooks. Deleting the hook also deletes it.
- Uninstall Harness203 from Chrome to remove all data stored in `chrome.storage.local`.

Clearing local records does not delete downloaded files or copies held by your providers or connected services. Each service sets its own retention and model training policies.

### Visiting harness203.dev

- **Hosting and visitor statistics.** Cloudflare serves the site. It receives your IP address, browser details and the pages you request. Its performance beacon on the production site reports the page address, referring page and loading times.
- **Website analytics.** We use [Google Analytics](https://policies.google.com/technologies/partner-sites) on public pages to understand which pages and guides people use. Google can receive page addresses, referring pages, search terms in URLs, browser and device information, and interactions such as scrolling, outbound clicks and downloads. Analytics cookies help distinguish visits. You can block cookies in your browser. The website tag does not run in the extension or on the account page.
- **Use-case search.** Filtering happens in your browser. Your search appears in the URL and travels with it if you share or reload the page.
- **Account access.** Signing in to the Cloud beta uses Google and browser session data. Section 4 describes what the service receives. The public setup guide works without signing in.

<a id="6-changes-and-contact"></a>

## 7. Changes and Contact

We may introduce further optional services that process additional data. Before those services begin processing your data, we will update this policy, explain what information they use, why and who receives it, and obtain your consent where required.

We publish updates in the project repository. Contact us via [GitHub Issues](https://github.com/mathaix/harness203/issues) or by email at [mmathew@claramap.com](mailto:mmathew@claramap.com).

---

*Structure and standard privacy disclosures adapted from the [Basecamp open-source policies](https://github.com/basecamp/policies) under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) license.*
