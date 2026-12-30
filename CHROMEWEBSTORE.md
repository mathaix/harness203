# Chrome Web Store submission · Harness203

**Draft for 0.2.1 · Updated December 30, 2026 · Not submitted**

[Checklist](#before-submitting) · [Listing copy](#store-listing) · [Artwork](#graphics-and-assets) · [Privacy and permissions](#privacy-practices) · [Reviewer instructions](#private-test-instructions) · [Supporting documents](#supporting-documents)

**Five screenshots selected.** The [promo video](https://www.youtube.com/watch?v=ce9dpxxgzt8) is public on YouTube. Confirm its soundtrack and image rights before adding it to the Store. The public listing copy is under Store listing. Keep the checklist, reviewer instructions and test credentials out of the public description.

The Store package includes **ChatGPT subscription** on macOS. Its Mac companion installs separately. OpenAI API keys work on all supported platforms. Google Gemini uses an AI Studio key. This package uses manual tokens for Google Docs and Sheets. Google Workspace integrations need a Chrome OAuth client for OAuth. **Harness203 Cloud** uses a separate Google sign-in through harness203.dev and needs the Store ID registered on the service.

Track progress in [#92](https://github.com/mathaix/harness203/issues/92).

## Before submitting

- [ ] Confirm the Claramap LLC publisher account, contact email, two-step verification and intended regions in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).
- [ ] Review the [data disclosures](#privacy-practices) and security notes below. Publish [PRIVACY.md](PRIVACY.md) on main and check the public link while signed out. The public and bundled policy must describe the same build. Compare the [public policy](https://harness203.dev/privacy/) and terms with the bundled copies. Coordinate any necessary updates with the website release.
- [x] Verified on December 30 that the [public policy](https://harness203.dev/privacy/) covers optional Cloud sign-in with Google and browser sync. Recheck the final release against the live page before certification.
- [ ] Confirm the version is available for this listing. From a clean checkout of the approved commit, run `npm ci`, `npm run build`, `npm test`, `npm run test:offline`, `npm run test:cloud`, `npm run test:store`, `npm run build:store`, `npm run test:unit`, then `npm run package`. Inspect the ZIP contents, including LICENSE and NOTICE. Upload only `dist/harness203-v0.2.1.zip` from the clean build. Confirm nativeMessaging appears only under optional_permissions. Keep trial ZIPs and store artwork out of the submission package. Check the ZIP contains the production Cloud build and no development manifest key.
- [ ] Decide on the storage point under [Security review](#security-review-before-release) before certifying the data answers.
- [ ] Upload the package as a draft to obtain the extension ID. Check OpenRouter and hosted integrations using that ID. Track real-account results in [#36](https://github.com/mathaix/harness203/issues/36) and [#39](https://github.com/mathaix/harness203/issues/39). If offering Google Workspace sign-in, bind the client to this ID and rebuild with `HARNESS203_GOOGLE_CLIENT_ID`. Recheck the final package after any change.
- [ ] In `harness203-website/cloud/wrangler.production.toml`, preserve the website entry and add the exact [Chrome Identity return URL](https://developer.chrome.com/docs/extensions/reference/api/identity#method-getRedirectURL) for the draft listing. The comma-separated value for `HOSTED_REDIRECTS` is `https://harness203.dev/account/,https://<store-id>.chromiumapp.org/`. Replace the placeholder with the actual 32-letter ID. Never use a development ID or wildcard. Update the matching allowlist in the website release policy and its tests. Verify that unrelated redirects are refused. Release the service through the website production workflow.
- [ ] Before submitting, install with the listing ID and verify sign-in from both clients, cancellation, sync choices, export and sign-out in clean profiles. Check a fresh beta account shows no trial countdown. The automated Store tests stub Google and the service. They cannot prove live access. Confirm reviewers can use Cloud without sharing personal credentials.
- [ ] Publish the [companion setup guide](docs/local-model-bridge.md#install-for-the-chrome-web-store) and Store installer source before review. Use the draft ID to test on a clean Mac. Check permission denial, grant, sign-in, a tool call, restart and sign-out. Verify the provider stays hidden on other platforms.
- [ ] Run the [reviewer walkthrough](#private-test-instructions) with a dedicated, capped test key in a fresh profile. Provide the key privately in the dashboard. Keep it valid during review and revoke it afterwards.
- [ ] Compare the selected gallery with the release build and confirm rights to displayed content. Check support links, certification and distribution. Select deferred publishing if you want to choose the launch date after approval.

## Store listing

| Field | Value |
| --- | --- |
| Name | Harness203: Open-Source AI Browser Agent |
| Short description | Chat with web pages, compare tabs and automate browser tasks with Claude, OpenAI, Gemini or a local model you run yourself. |
| Primary category | Tools |
| Language | English |
| Proposed distribution | Public · All regions |
| Publisher | Claramap LLC |
| Contact | mmathew@claramap.com |
| Promo video | https://www.youtube.com/watch?v=ce9dpxxgzt8 |
| Homepage | https://harness203.dev |
| Support | https://github.com/mathaix/harness203/issues |
| Privacy policy | https://harness203.dev/privacy/ |

### Detailed description

```text
Harness203 is an open-source AI assistant for Chrome. You choose the model and the provider. Chat with the page you’re on, compare information across tabs and automate tasks on sites where you’re already signed in.

Open the side panel and describe what you want done. Harness203 can follow links, fill in forms and turn a page into a spreadsheet. Open the trace to see the steps behind an answer.

You decide how much Chat asks. Ask first, the default, checks with you before each click or typing. Auto handles those and still asks before anything it recognizes as buying, sending or deleting. Full access lasts for one chat and asks nothing on the sites you’re working with, so use it only on sites you trust. Undo can restore page edits, but it can’t reverse purchases, sent messages or submitted forms.

Make it your own

• Choose your models and providers. Use Claude from Anthropic, GPT from OpenAI or Gemini from Google. Connect through OpenRouter or run a model on your own computer. Browser actions require a model that supports tool calls.

• Build your own skills. Describe how you review a supplier quote or evaluate a product. Turn your checklist into a reusable skill, then type / to run it on another page.

• Connect optional tools. Add web search or connect your own tools through the Model Context Protocol (MCP). You can chat with pages and compare tabs without connecting any extra tools.

• See what happened with built-in tracing. Open the timeline below a reply to see which tools ran, what they returned, where a step failed and how much time went into waiting for approval.

What can you do in Chrome?

Compare prices across tabs
Open three pricing pages and ask, “What would each plan cost for 12 people per month? Which ones require an annual commitment?” Check the totals side by side.

Summarize product reviews
Ask what buyers complain about most. Group the issues by theme, see how many reviews were read and check an example behind each finding.

Find collaborators
If you connect a supported search tool, run /find-creators on a bakery’s website to find local food creators. Review the posts behind each suggestion before reaching out.

Turn a page into a spreadsheet
Ask for every speaker, session and start time on a conference agenda. Check the rows against the page and download a CSV.

Automate repeat work
Record a supplier search and replay it with a different part number. Harness203 can repeat unchanged steps in Chrome without another model call.

Set up hooks
A hook is a task that Harness203 runs for you when something happens. You choose when it starts and what it does.

When: a page opens, a skill finishes, or a time you schedule.
Do: follow instructions you write, run a skill, or save a screenshot.

For example:
• When you open a news article, summarize it in three points.
• After Summarize page finishes, suggest Translate.
• Every morning at nine, open a product page and check whether the price has dropped.

You approve a hook once, when you create it. After that it does the job you described without asking again, including placing an order or sending a message if that’s part of the job. Describe exactly what you want, and check which sites it can use before you save.

Scheduled hooks work with the panel closed, as long as Chrome is open. They open the page you chose in a background tab. Other hooks need the side panel open. Runs that use your model can use credits. You can pause or delete a hook at any time.

You can also save a style, such as larger text on a news site. It applies each time you visit, even with the panel closed.

Troubleshoot websites
Use /watch to find out why a page isn’t working. If a form won’t save on your test site, type /watch and try again. Harness203 records the page’s errors and network requests, leaving out cookie values and sign-in headers. Ask which request failed, then approve sharing the details with your model. Watching stops when you press Watching, close the panel or leave the site.

Get started

Open Harness203 from Chrome’s extensions menu and connect a model. Ask about the current page or use + Tabs to attach another one.

No Harness203 account or subscription is required. Hosted models and connected services may charge for use. On macOS, an eligible ChatGPT subscription works with a separate companion that requires Node.js and Apple’s Command Line Tools. Usage counts toward your plan.

Permissions and privacy

What data Harness203 uses

Your prompts, page addresses and relevant content go directly to your chosen provider or local model. Vision is on by default, so supported models can request screenshots of the visible tab.

Hooks that use your model send it the matching pages you open while the panel is open. Scheduled hooks send it the page you chose, even with the panel closed.

Searches you approve go to Google, Bing or YouTube. Optional tools receive permitted requests only after you connect them. If you use creator search, the panel may load public previews from social sites.

Harness203 Cloud is optional and free during beta. Sign in with Google to sync new chats, tables, sources, documents, notes and shared skills and routines across browsers. Claramap can read synced data. Model keys and tool credentials, run history and traces, and screenshots and files each require separate opt-in.

Chrome stores API keys, settings, hooks, history and traces locally. You can turn off vision, history, memory and tracing in Settings. The optional Mac companion stores ChatGPT tokens in Keychain. The current version of Harness203 collects no usage telemetry.

Why Chrome asks for each permission

• Read and change data on websites: to work with the pages you choose, across tabs.
• Debugger: for real mouse and keyboard input on sites you enable, and for diagnostics when you start /watch. Both start off.
• Downloads: to save page pictures and screenshots.
• Side panel and scripting: to open Harness203 beside a page and run the page tools you choose.
• Storage, alarms and identity: to keep your settings on this device, start scheduled hooks and sign in to services you connect.
• Request rules: to identify Harness203 to YouTube while Video Grid plays embedded videos.
• Native messaging (optional): to start the Mac companion if you use a ChatGPT subscription.

Website
https://harness203.dev

Source code and setup guide
https://github.com/mathaix/harness203
```

## Graphics and assets

Use the five numbered 1280 × 800 PNGs in the local submission folder. The first three pair the original V21 artwork with unsent example prompts captured in Harness203. The last two show Skill builder and the model and integration choices. All five drafts were refreshed from a trial Store build. Compare them with the final Store package before upload. Set `video/Harness203-thumbnail.png` as the video’s cover on YouTube. Keep the gallery, promo, video and internal notes separate from the extension ZIP.

| Filename | What the viewer sees |
| --- | --- |
| 01-reviews.png | Summarize Product Reviews asks which problems keep coming up in kettle reviews |
| 02-collaborators.png | Find Collaborators asks who could promote a bakery with a connected search tool |
| 03-tabs.png | Compare Options across Tabs asks about three nights, fees and cancellation rules |
| 04-skills.png | Build Custom Skills shows how to start a reusable travel checklist with Skill builder |
| 05-connections.png | Connect Your Provider & Tools shows model choices and optional integrations for Sheets and Docs |

Use the 128 × 128 icon and 440 × 280 light promo. Omit the optional marquee. The 58-second promo is on [YouTube](https://www.youtube.com/watch?v=ce9dpxxgzt8). Its length and preview frames match the local V21. Confirm the soundtrack and third-party visual permissions before pasting the link into the Store’s video field. Leave the field empty if they are unresolved. The gallery uses the same page imagery, so review those rights separately. The gallery shows the bakery without creator profiles.

[Google image specifications](https://developer.chrome.com/docs/webstore/images) · [Listing fields](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)

## Privacy practices

### Single purpose

Help users work with the web pages they choose by letting their AI model read those pages and perform user-directed actions from Chrome’s side panel.

### Permission justifications

Use the generated ZIP manifest. Tool declarations add three permissions during the build.

| Permission | Why the Store build uses it |
| --- | --- |
| `sidePanel` | Shows the conversation, results and action approvals beside the tab the user opened it for. |
| `alarms` | Starts the hooks the user has put on a schedule, at the times the user chose. |
| `storage` | Keeps model connections, credentials, permissions, preferences, notes, skills, saved styles, hooks and their recent results, routines, history and traces on the device across sessions. |
| `scripting` | Loads the page tools into selected tabs and embedded frames when needed, including pages already open at installation. |
| `identity` | Opens the sign-in window and receives the callback when the user signs in to Harness203 Cloud with Google, connects OpenRouter or connects a supported tool service. |
| `nativeMessaging` (optional) | On macOS, users can choose to use their ChatGPT subscription. OpenAI requires a sign-in callback on the same computer at 127.0.0.1. The extension cannot listen on that address or access macOS Keychain directly. After the user chooses Continue with ChatGPT, Chrome can launch the separately installed Harness203 companion to receive one sign-in code and to store, retrieve or delete that account’s tokens in Keychain. The companion accepts only the registered extension ID. It receives no prompts, page content or browser commands. The panel sends model requests directly to OpenAI. Other providers work without this permission. |
| `debugger` | Sends browser input to controls that ignore ordinary page events on sites the user enables. A hook the user created can use this on those sites without asking again. It also captures redacted console and network diagnostics, including cookie names and protections but not values, when the user starts /watch. If the user runs /security-check while watching, it also checks the page’s security settings, forms and scripts. The permission is declared at install. Both features are off by default. Users approve diagnostic reads separately, or with Full access for one chat, and hooks cannot read them. |
| `declarativeNetRequestWithHostAccess` | Identifies Harness203 to YouTube so embedded videos can play. A temporary rule sets the Referer to the app name and extension ID only for approved YouTube embed URLs requested by the extension in the Video Grid tab. |
| `downloads` | Saves selected page pictures, or a screenshot of the visible page, into a subfolder of Downloads after the user approves each save or chooses not to be asked. Typing /snap or pressing Snap in Select area saves a screenshot without a further question. A hook the user created can also save them without asking again. |
| `<all_urls>` | Users choose sites, attached tabs, embedded pages and service addresses at runtime. The page scripts load on matching pages for reading, selection, edits and routines. One loads early so a style the user saved for that site applies before the page is drawn, even with the panel closed. A temporary grant to one tab cannot cover the other tabs, cross-site steps or custom service hosts. Visiting a page alone does not send it to a model. The exception is a hook the user created. It can run when a matching page opens while the panel is open, or open its chosen page on a schedule with the panel closed. |

**Remote code answer for the Store build** — No. The ZIP includes the browser actions, model adapters and built-in skill helpers. Model responses select packaged operations with arguments. Connected servers describe tools and perform their own operations remotely. Imported skills supply text and restricted layouts. The extension does not download or execute third-party scripts. Model-written HTML goes through sanitization. Explain these boundaries to reviewers if requested.

### Data use

This follows the layout of the [HARPA AI](https://chromewebstore.google.com/detail/eanggfilgoajaocelnaflolkadkeghjp/privacy) and [Claude](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn/privacy) listings, read on December 22, 2026. The answers come from this build, not from theirs.

**How the listing would read**

> Harness203 has disclosed the following information regarding the collection and usage of your data. More detailed information can be found in the developer’s privacy policy.
>
> **Harness203 handles the following:** Personally identifiable information · Health information · Financial and payment information · Authentication information · Personal communications · Location · Web history · User activity · Website content
>
> **This developer declares that your data is**
> - Not being sold to third parties, outside of the approved use cases
> - Not being used or transferred for purposes that are unrelated to the item’s core functionality
> - Not being used or transferred to determine creditworthiness or for lending purposes

**Why each category is there.** Google counts data that is only processed or stored on the device. Six categories describe something the build does by design. Three can only arrive inside a page or message.

| Dashboard category | HARPA | Claude | Harness203 | What the build does | Where to check |
| --- | --- | --- | --- | --- | --- |
| Personally identifiable information | Yes | Yes | **Yes** | Cloud sign-in sends Claramap the Google email address, verification status and OAuth login identifier. Page content may include contact details. ChatGPT sign-in stores an account identifier. | `chatgpt-auth.js` |
| Authentication information | No | No | **Yes** | Stores provider and service credentials. Cloud receives a sign-in code. If connection sync is enabled, Claramap also receives and can decrypt model keys and eligible tool credentials. | `providers-ui.js`, `mcp-auth.js` |
| Personal communications | Yes | Yes | **Yes** | Reads mail or messages when the user works on such a page or connects such a tool. The website offers Gmail examples. | `tab.js`, `mcp.js` |
| Web history | Yes | Yes | **Yes** | Synced sources can include page URLs. Saves the address, title and time of pages the user asks about or a hook runs on, and the address a scheduled hook opens. Keeps no list of other browsing. | `history.js`, `traces.js` |
| User activity | No | Yes | **Yes** | Cloud stores runs with consent. Records clicks and typing during routine recording, and redacted console and network details, including cookie names, after /watch. | `recorder.js`, `cdp.js`, `security-log.js` |
| Website content | Yes | Yes | **Yes** | Sends page content to the chosen model. Cloud stores synced workspace data and, with separate consent, screenshots and files. A scheduled hook keeps up to 200 collected rows with each result. A hook can send data to a destination the user picked. | `agent.js`, `tab.js` |
| Financial and payment information | No | No | **Yes, incidental** | Not requested. Can be in a page, a form field or a question. Recording masks fields it recognizes as payment fields. | `dom.js`, `recorder.js` |
| Health information | No | No | **Yes, incidental** | Not requested. Can be in a page or a question. | None specific |
| Location | No | Yes | **Yes, incidental** | No location permission or lookup. Places can be in pages or searches, and contacted services see the IP address. | None specific |

**Uncertain: the three incidental categories.** The public pages we read do not say whether data that merely appears in page text belongs under its own category or only under Website content. HARPA and Claude also read arbitrary pages and leave out health and financial. The draft keeps all three because the [privacy policy](PRIVACY.md) says such information can be sent, and Google can remove an item whose answers contradict its policy. Check the wording beside each box in the dashboard before deciding.

**Harness203 Cloud** — Review the [sync controls](docs/features/extension-sign-in.md#what-syncs) and [privacy policy](PRIVACY.md#4-harness203-cloud-optional-sign-in). Account sign-in uses Google. Claramap stores synced data with Cloudflare, including device and session records. Review the [Store disclosure requirements](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements) against both the signed-out and signed-in flows before certification.

**ChatGPT data flow** — The Mac companion handles one temporary callback and local Keychain operations. The panel exchanges the code, checks identity and uses tokens for OpenAI requests. Chrome keeps account and client identifiers, a lookup ID and the model list. Sign out before uninstalling to remove the Keychain session and request revocation. The companion is a separate local install.

**The three declarations.** Only the publisher can accept these.

| Declaration | What supports it | What the code cannot show |
| --- | --- | --- |
| Not sold to third parties | Cloud sync starts only after sign-in. The policy limits Claramap’s use to providing requested features. | Claramap’s own dealings, including anything users send to support. Confirm the service and its processors follow the policy. |
| Not used or transferred for unrelated purposes | Requests go to the chosen model, tools and destinations the user connects, search engines for searches the user approves, sites the user works on, and hosts of pictures the user saves or previews. Cloud syncs saved work after sign-in. Uploading run history and traces requires separate consent. | What providers do under their own terms, including model training. The policy says each service sets its own rules. |
| Not used for creditworthiness or lending | No feature does this, and the policy rules it out. | Claramap’s own dealings. |

OpenRouter requests also carry the name and address of the Pi library (`pi`, `https://pi.dev`) as the app. This is not user data, but it credits usage to Pi, not Harness203.

The Store also shows whether the publisher is a trader under EU rules. HARPA declares trader and Claude non-trader. Claramap must choose its own answer.

### Security review before release

Chrome storage is restricted to trusted extension contexts. Model servers and tool servers must use HTTPS except on this computer or a local network. Webhooks must use HTTPS except on this computer. Requests that carry a key, and tables sent to a webhook, refuse redirects and leave out cookies.

Saved keys, tokens, custom headers, webhook addresses and tool server addresses are encrypted with AES-256-GCM. The encryption key is kept in the same Chrome profile, so this does not protect against someone who can use or copy that profile.

One point needs the publisher’s decision before certifying. **History, traces, notes and other saved content are not encrypted by Harness203.** Google’s [user data guidance](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) says user data must be stored at rest using strong encryption, and does not limit this to credentials. The privacy policy states what is and is not encrypted.

Plain HTTP on a local network is still unencrypted. Google’s FAQ exempts traffic to a program on the same computer and does not mention local networks.

Keep test traffic on HTTPS or loopback.

## Private test instructions

Use the dashboard’s private credential field for the dedicated OpenRouter key. Verify the Auto route with the dedicated key before sharing these steps. If a fixed tool-capable model is needed, test it and name it in step 3. Never put a working key in the listing, repository, screenshots or an issue.

```text
This OpenRouter walkthrough requires no Harness203 account or companion app.

To inspect optional Harness203 Cloud before connecting a model, choose Account, then Preview your workspace. The preview contains sample data. Close it to return to Account. To test sync, use Continue with Google with a dedicated review account. Review Control what you share first. Leave connection sync off when using the test model key.

1. Open https://example.com/ in a new tab. Click Harness203 in Chrome’s extensions menu.
2. Choose “I agree & continue”. Select OpenRouter and “Use an API key instead”.
3. Paste the supplied test key. Choose Auto, then “Save model” and “Start chatting”.
4. Ask “What is this page for?” The answer should explain the example domain.
5. Ask “Change the heading to Review sample.” Check the page, then choose “Undo 1 change” to restore the original heading.
6. Ask “Click the link on this page.” Check that the panel asks before clicking. Choose Decline to stay on the page.
7. Open https://github.com/mathaix/harness203 in another tab and open Harness203 there. Ask “Extract the Harness203 vs Claude in Chrome comparison into a table.” Compare the rows with the page and try Copy or CSV.

The supplied key covers model use. No separate subscription, connected tools, file upload or debugger session is needed.
```

### Optional Mac review

Include this alongside the private instructions. Never share a personal ChatGPT login or passkey.

```text
On macOS, select ChatGPT subscription in Connect a model. Follow “Install the Mac companion” for this extension’s ID. Return to the panel and select Continue with ChatGPT. Declining Chrome’s request leaves the other providers available. Allowing it lets Chrome start the companion. With an eligible test account, complete sign-in on OpenAI’s site, select a model and ask a question. Check Settings → ChatGPT subscription → Sign out before removing the companion.
```

[OpenAI callback requirements](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) · [Chrome native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) · [Optional permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions)

## Supporting documents

- [Privacy policy](PRIVACY.md) and [terms of service](TERMS.md)
- [ChatGPT subscription setup for Store users](docs/local-model-bridge.md#install-for-the-chrome-web-store)
- [License](LICENSE) and [notices](NOTICE)

Keep the public policy and setup guide accessible separately when publishing. The dashboard needs a public privacy URL. The local review document is for the publisher.

## Version history

| Version | Date | Changes | Status |
| --- | --- | --- | --- |
| 0.2.1 | 2026-12-24 | Ask first, Auto and Full access under the message box, Always allow on more questions, and /compact for long chats. Scheduled hooks, full table views, browser search and arranged browser views. Listing explains hooks, and the privacy section covers only data and permissions. | Needs a new ZIP |
| 0.2.1 | 2026-12-22 | Combined with main: Hooks and saved styles, Summarize page and Translate skills, site notes saved only by choice, steadier approval warnings, HTTPS for remote model servers, encrypted saved credentials. Listing, permissions and privacy text updated to match. | Superseded |
| 0.2.1 | 2026-12-21 | Updated homepage, model choice, custom skills, MCP, tracing, use cases and permissions. Five screenshots and light promo. Local V21 preview. | Superseded |
| 0.2.1 | 2026-12-13 | First submission candidate with optional ChatGPT subscription support on macOS, multi-tab actions, model setup, skills, integrations, routines, traces and opt-in diagnostics | Draft |
| 0.2.0 | 2026-12-10 | Embedded frames, Shadow DOM, image saving and browser input | Draft |
| 0.1.0 | 2026-12-09 | Initial side panel, extraction and page edits | Draft |

## Reviewer references

[Publishing](https://developer.chrome.com/docs/webstore/publish) · [Listing fields](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) · [Privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) · [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) · [Manifest V3](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements) · [Test instructions](https://developer.chrome.com/docs/webstore/cws-dashboard-test-instructions)

No submission or rejection recorded yet.
