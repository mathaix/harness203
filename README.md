<p align="center">
  <img src="docs/images/banner.svg" alt="Harness203" width="100%">
</p>

<p align="center">
  <b>Harness203 is an open-source agent harness that runs as a Chrome extension.</b><br>
  Built on the <a href="https://github.com/earendil-works/pi">Pi runtime</a>, it works with Claude, OpenAI, Gemini, OpenRouter or a local model.<br>
  Compare tabs, extract tables and replay tasks on sites where you’re already signed in.
</p>

<p align="center">
  <a href="https://github.com/earendil-works/pi"><img src="https://img.shields.io/badge/Built%20on-Pi-946018" alt="Built on Pi"></a>
  <a href="https://github.com/mathaix/harness203/actions/workflows/ci.yml"><img src="https://github.com/mathaix/harness203/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/mathaix/harness203/actions/workflows/security.yml"><img src="https://github.com/mathaix/harness203/actions/workflows/security.yml/badge.svg" alt="Security"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/package-json/v/mathaix/harness203?label=version" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="License: Apache 2.0"></a>
</p>

<p align="center">
  <a href="#getting-started"><b>Getting started</b></a> ·
  <a href="#more-demos">Demos</a> ·
  <a href="#inside-the-harness">Inside the harness</a> ·
  <a href="#use-cases">Use cases</a> ·
  <a href="docs/skills.md">Skills</a> ·
  <a href="docs/guide.md#scheduling">Scheduling</a> ·
  <a href="docs/hooks.md">Hooks</a> ·
  <a href="docs/guide.md#watch-videos-together">Video Grid</a> ·
  <a href="#harness203-vs-claude-in-chrome">Compare with Claude</a> ·
  <a href="#security-and-privacy">Privacy</a> ·
  <a href="#documentation">Docs</a>
</p>

**“Summarize negative reviews.”** Harness203 opens the reviews and groups complaints by theme. *(Sped up.)*

<img src="docs/images/demo-reviews.gif" alt="On an Amazon headphones page, Harness203 opens critical reviews and summarizes recurring complaints in the Chrome side panel." width="100%">

[Watch the translation and hiking demos](#more-demos) · [Find local creators with Firecrawl or Tavily](docs/workflows/find-creators.md)

## Inside the harness

Harness203 is an **open-source agent harness** that runs locally in your browser as a Chrome extension. Built on **[Pi Agent Core](https://github.com/earendil-works/pi)**, it combines an agent execution loop with a collection of browser-native tools that allow your model to read, understand and interact with web pages. It can navigate websites, click buttons, fill forms, extract structured data, modify page layouts and work across multiple tabs — all within your existing browser session.

**You control how it works.** Choose your model, connect external services through MCP, create reusable skills, record workflows or extend the harness with your own [JavaScript tools](tools/README.md). Harness203 is highly extensible through [skills](docs/skills.md), and you can fork it and customize it for your workflow.

Harness203 manages permissions, approvals and execution traces, giving you visibility into what the agent does at every step. **The agent loop runs locally.** In the current version, model requests go directly to the provider or local model you choose.

<a id="how-it-works"></a>
<a id="follow-a-chat-turn"></a>

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/how-it-works-narrow.svg">
  <img src="docs/images/how-it-works.svg" width="100%" alt="Pi Agent Core runs the agent loop locally in your Chrome extension. Harness203 checks permissions and shows results in the side panel. Browser tools read and act on the page without access to your keys. The panel connects to your chosen model, hosted or local, and optional MCP servers.">
</picture>

[Follow a chat turn →](ARCHITECTURE.md#a-chat-turn) · [Browser architecture](ARCHITECTURE.md#the-three-pieces) · [Page tools and approvals](ARCHITECTURE.md#page-tools)

## Use cases

<table>
  <tr>
    <td width="50%" align="left" valign="top">
      <img src="docs/images/examples/plans.svg" width="100%" alt="Three monthly costs for 12 seats, shown as bars at $120, $168 and $216.">
      <p><b>Compare plans for 12 people</b></p>
      Attach two more pricing pages with <b>+ Tabs</b>. Ask “What would 12 seats cost per month? Which plans require a year?”
    </td>
    <td width="50%" align="left" valign="top">
      <img src="docs/images/examples/speakers.svg" width="100%" alt="A conference calendar becomes a spreadsheet with times and speaker names.">
      <p><b>Turn an agenda into a speaker list</b></p>
      Ask “List each speaker, company, session and start time. Leave unknowns blank.” Check the rows and download a <a href="docs/guide.md#getting-lists-out-of-a-page">CSV</a>.
    </td>
  </tr>
  <tr>
    <td width="50%" align="left" valign="top">
      <img src="docs/images/examples/creators.svg" width="100%" alt="A route from Los Angeles to Joshua Tree and a question about weekend availability.">
      <p><b>Find travel creators</b></p>
      On a Joshua Tree listing, run <a href="docs/guide.md#find-creators"><code>/find-creators</code></a>. Look for LA readers asking about weekend rates. Requires Firecrawl or Tavily.
    </td>
    <td width="50%" align="left" valign="top">
      <img src="docs/images/examples/stock.svg" width="100%" alt="A parcel and a recorded search that replaces part number 203-A with 203-B.">
      <p><b>Repeat a supplier stock check</b></p>
      Use <b>Routines</b> to record a part search and filter by availability. <a href="docs/guide.md#routines-repeating-a-task">Replay it</a> with a different part number.
    </td>
  </tr>
</table>

*Illustrations show example inputs and results.* [More things to try on a page →](docs/guide.md#more-things-to-try-on-a-page)

## Scheduling, Hooks and Video Grid

| Feature | What you can do |
|---|---|
| [Scheduling](docs/guide.md#scheduling) | Check a page at intervals or at a set time. Choose **Hooks → New hook → On a schedule**. Chrome must be running, but the panel can be closed. |
| [Hooks](docs/guide.md#suggest-a-skill-on-matching-pages) | Offer a shortcut or run a skill when a page opens, its path changes or another skill succeeds. Review the sites and actions before saving an automatic run. |
| [Video Grid](docs/guide.md#watch-videos-together) | Paste 2–12 video links in Chat and ask to watch them together. Arrange the players in one tab and choose which ones to hear. |

## Harness203 vs Claude in Chrome

Harness203 works much like Claude in Chrome. It’s open source, so you can extend it with your own tools and skills. You choose the model, including one you run locally.

*[How we scored the features](docs/claude-in-chrome.md#how-we-score-browser-features) · Our editorial ratings out of 10. Each of the 11 features counts equally. A zero means we found no documented built-in equivalent in the browser extension.*

<table>
  <tbody>
    <tr>
      <th scope="col" align="left">Core feature</th>
      <th scope="col" align="center">Harness203</th>
      <th scope="col" align="center"><a href="https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome">Claude in Chrome</a></th>
      <th scope="col" align="left">Quick take</th>
    </tr>
    <tr style="background-color:#dceae1;color:#244a3b">
      <td><strong>Extensi&shy;bility &amp; model choice</strong></td>
      <td align="center"><strong>9.0</strong></td>
      <td align="center">6.0</td>
      <td><strong>Harness203 is <a href="LICENSE">open source under Apache 2.0</a>.</strong> Add skills, JavaScript tools or MCP servers. Choose Claude, OpenAI, Gemini, OpenRouter or any <a href="docs/setup.md#ollama-and-compatible-servers">compatible model</a> with tool calling.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Page reading &amp; extraction</td>
      <td align="center"><strong>9.5</strong></td>
      <td align="center">6.5</td>
      <td>Harness203&nbsp;copies&nbsp;DOM&nbsp;rows directly into tables. Open the table to search, sort and export matching rows, or send the full table to a webhook.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Page editing &amp; restyling</td>
      <td align="center"><strong>9.5</strong></td>
      <td align="center">3.5</td>
      <td>Edit HTML and CSS, preview the original and undo changes. Use <a href="docs/guide.md#keep-a-style-on-one-site">Hooks</a> to reapply CSS on future visits without a model call.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Security, privacy &amp; guardrails</td>
      <td align="center"><strong>9.5</strong></td>
      <td align="center">7.0</td>
      <td>Harness203 collects no telemetry and <a href="src/panel/grants.js">checks for changes</a> to skills and MCP tools. Claude offers site approvals and automatic action checks.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Browser automation</td>
      <td align="center">8.0</td>
      <td align="center"><strong>9.5</strong></td>
      <td>Harness203 supports frames, Shadow DOM, per-site real input and <code>/watch</code>. <a href="https://code.claude.com/docs/en/chrome">Claude Code</a> can drive and debug Chrome from the terminal.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Multi-tab control</td>
      <td align="center">7.5</td>
      <td align="center"><strong>9.0</strong></td>
      <td>Attach up to eight extra tabs in Harness203. Claude can open and manage its own tab group.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Onboarding &amp; UI</td>
      <td align="center">7.0</td>
      <td align="center"><strong>9.0</strong></td>
      <td>Build Harness203 and connect a model. Install Claude from the <a href="https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn">Chrome Web Store</a> and sign in with a paid plan.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td>Scheduling</td>
      <td align="center"><strong>9.0</strong></td>
      <td align="center">8.5</td>
      <td><a href="docs/guide.md#scheduling">Schedule a page check</a> directly in Harness203. The panel can be closed. Anthropic’s <a href="https://academy.claude.com/tutorials/simplify-your-browsing-experience-with-claude-for-chrome">browser scheduling guide</a> uses Claude Desktop and Chrome together.</td>
    </tr>
    <tr>
      <td>Hooks</td>
      <td align="center"><strong>9.0</strong></td>
      <td align="center">0.0</td>
      <td>Harness203 can <a href="docs/hooks.md">trigger skills</a> on page loads, path changes and successful skill runs with the panel open. Claude in Chrome documents shortcuts, but we found no equivalent browser event triggers.</td>
    </tr>
    <tr>
      <td>Desktop integration</td>
      <td align="center">3.0</td>
      <td align="center"><strong>9.0</strong></td>
      <td>Harness203’s optional <a href="docs/local-model-bridge.md">Mac companion</a> handles ChatGPT sign-in. Claude connects browser tasks to Claude Desktop and <a href="https://code.claude.com/docs/en/chrome">Claude Code</a>.</td>
    </tr>
    <tr>
      <td>Video Grid</td>
      <td align="center"><strong>9.0</strong></td>
      <td align="center">0.0</td>
      <td>Harness203 arranges <a href="docs/guide.md#watch-videos-together">up to 12 videos in one tab</a> with shared playback and audio controls for supported players. We found no built-in video grid in Claude in Chrome.</td>
    </tr>
  </tbody>
  <tbody>
    <tr>
      <td><strong>Overall average</strong></td>
      <td align="center"><strong>8.2 / 10</strong></td>
      <td align="center"><strong>6.2 / 10</strong></td>
      <td>Harness203 scores higher on model choice, page editing, hooks and Video Grid. Claude scores higher on setup, multi-tab control and desktop integration.</td>
    </tr>
  </tbody>
</table>

**Run tracing.** Open a [local trace](docs/tracing.md) in Harness203 to inspect tool arguments, results, approval waits and reported token usage. Claude’s [Cowork side panel](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) saves sessions to your account so you can resume them on another device.

**Bundle size.** The compressed Harness203 extension was **89.7% smaller** in this comparison.

| Size | Harness203 0.2.1 | Claude 1.0.112 |
|---|---:|---:|
| ZIP | **0.80 MiB** | **7.76 MiB** |
| Unpacked | 3.98 MiB | 22.43 MiB |
| Scripts on all URLs | 218.8 KiB | 66.6 KiB |

## More demos

<table>
  <tr>
    <th align="left">Translate a selected passage</th>
    <th align="left">Find weekend hikes</th>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/images/demo-translate.gif"><img src="docs/images/demo-translate.gif" width="100%" alt="Harness203 hides ads on a Malayalam news page and translates the selected passage into English."></a></td>
    <td width="50%" valign="top"><a href="docs/images/demo-events.gif"><img src="docs/images/demo-events.gif" width="100%" alt="Harness203 opens the OC Parks calendar and lists weekend hiking events with links."></a></td>
  </tr>
  <tr>
    <td valign="top">Choose <b>Select area</b>, click a highlighted paragraph and choose <b>Translate</b>. Edit the question or press Enter to send it.</td>
    <td valign="top">On OC Parks, ask “Which hikes are happening this weekend? Include start times and event links.”</td>
  </tr>
</table>

*Both recordings are sped up. Select either one to view it full size. Results vary by site and model.*

<a id="quick-start"></a>

## Getting started

Harness203 is experimental and currently installs from source. You'll need **Chrome 116+**, **[Node.js](https://nodejs.org/) 22.19+** and a model that supports tool calls. [Setup without Git](docs/setup.md) is also available.

> [!WARNING]
> A model can act on sites where you're signed in. Start on a page you trust, keep approvals on and read [Security and privacy](#security-and-privacy) before use.

```sh
git clone https://github.com/mathaix/harness203.git
cd harness203
npm ci
npm run build
```

### Add the extension to Chrome

Run `npm run chrome` to rebuild and reveal the unpacked folder. For local Cloud or staging, see [Load a build into Chrome](DEVELOPMENT.md#load-a-build-into-chrome).

Type `chrome://extensions` in Chrome’s address bar. Switch on **Developer mode** at the top right, then choose **Load unpacked** at the top left.

<table>
  <tr>
    <td colspan="2"><a href="docs/images/chrome-extensions.png"><img src="docs/images/chrome-extensions.png" width="100%" alt="Chrome Extensions toolbar with Developer mode on at the upper right and Load unpacked on the left."></a></td>
  </tr>
  <tr>
    <td align="left" valign="top">
      <p><b>Choose the folder you built.</b> Select the <code>extension/</code> folder that contains <code>manifest.json</code>.</p>
      <img src="docs/images/extension-folder.svg" width="100%" alt="Folder tree highlighting extension inside harness203, with manifest.json and panel.html inside extension.">
      <p><b>Open the side panel.</b> On a trusted site, click Chrome’s puzzle-piece icon and select <b>Harness203</b>.</p>
      <p>Review the terms and select <b>I agree &amp; continue</b> if you accept them.</p>
    </td>
    <td width="285" valign="top"><a href="docs/images/welcome.png"><img src="docs/images/welcome.png" width="100%" alt="Harness203 welcome screen with links to the terms and privacy policy above I agree and continue."></a></td>
  </tr>
</table>

### Your first chat

<table>
  <tr>
    <th align="left">1. Connect a model</th>
    <th align="left">2. Try Chat</th>
  </tr>
  <tr>
    <td align="left" width="285"><a href="docs/images/provider-setup.png"><img src="docs/images/provider-setup.png" width="100%" alt="Connect a model with OpenRouter selected and five other connection options"></a></td>
    <td align="left" width="285"><a href="docs/images/chat-ready.png"><img src="docs/images/chat-ready.png" width="100%" alt="Chat on a sample store page suggests extracting six products into a table"></a></td>
  </tr>
  <tr>
    <td align="left" valign="top">Sign in with <b>OpenRouter</b> or <a href="docs/setup.md#5-connect-a-model">set up another provider</a>. Then select <b>Start chatting</b>.</td>
    <td align="left" valign="top">On a store page, select the table suggestion to get one row per product. Choose <b>Copy</b> to paste the rows into a spreadsheet.</td>
  </tr>
</table>

On macOS, the Chrome Web Store build includes [ChatGPT subscription support](docs/local-model-bridge.md#connect-chatgpt-on-macos). Sign-in requires the separate Mac companion. To switch models, select the model name in Chat or **Settings → Choose model**.

The default source build lets you choose **Skip for now** to explore Skills and Tools. In the Store build, connect a model before opening Chat. Hosted models may use credits.

**Harness203 Cloud** is optional and free during beta. Open **Account** to preview your workspace or sign in with Google. Signing in syncs new chats, tables, sources, documents, notes and shared skills and routines. Key sync, saved runs, and file sync have separate controls. [See what syncs](docs/features/extension-sign-in.md).

### Connect third-party tools and use skills

A **tool** is a function the model can call, like `click` to press a button in Chrome. Connecting an **MCP server** can add several tools. The **Find creators** skill uses Firecrawl, Tavily or both to find people, check public posts and combine the evidence into one shortlist.

[See how a bakery finds local creators](docs/workflows/find-creators.md).

<table>
  <tr>
    <th align="left">3. Connect an app</th>
    <th align="left">4. Use a skill</th>
    <th align="left">5. Build a skill</th>
  </tr>
  <tr>
    <td align="left" width="245"><a href="docs/images/connect-tool.png"><img src="docs/images/connect-tool.png" width="100%" alt="Tools lists integrations by task, with a Set up button beside Tavily"></a></td>
    <td align="left" width="245"><a href="docs/images/use-skill.png"><img src="docs/images/use-skill.png" width="100%" alt="Skills shows Find creators connected to Tavily and Firecrawl, with Use in chat buttons for both skills"></a></td>
    <td align="left" width="245"><a href="docs/images/build-skill.png"><img src="docs/images/build-skill.png" width="100%" alt="Reviewing a recipe skill’s instructions and result cards before choosing Keep this skill"></a></td>
  </tr>
  <tr>
    <td align="left" valign="top">Open <b>Tools</b> and set up <a href="docs/guide.md#connect-firecrawl">Firecrawl</a> or <a href="docs/guide.md#connect-tavily">Tavily</a>. Daily limits or credits apply.</td>
    <td align="left" valign="top">Open <b>Skills</b> on a business page. Under <a href="docs/guide.md#find-creators">Find creators</a>, choose <b>Use in chat</b>. Add details and press <b>Send</b>.</td>
    <td align="left" valign="top">Try the <a href="docs/skills.md">recipe example</a> in Chat. Review the draft, then select <b>Keep this skill</b>.</td>
  </tr>
</table>

*Select a screenshot to enlarge it. These examples use simulated provider and tool responses.*

## Make Harness203 your own

Start with a skill you can write in chat, or fork Harness203 to build your own browser agent.

| What you want to do | How | Example |
|---|---|---|
| 🧠 Choose a model | [Models](docs/setup.md#5-connect-a-model) | Switch from Claude or Gemini to a local model. |
| 📚 Teach a task | [Skills](docs/skills.md) | Compare suppliers against your purchasing criteria. |
| 🔌 Connect apps | [MCP servers](docs/guide.md#connect-an-app) | Search with Tavily and save your findings to Notion. |
| 🔁 Repeat a task | [Routines](docs/guide.md#routines-repeating-a-task) | Record an inventory check and replay it for a new part. |
| 🛠️ Add an action | [JavaScript tools](tools/README.md) | Add a tool that reads a custom chart in your internal app. |
| 💾 Save context | [Memory](docs/guide.md#memory) | Choose which site tips to save for future chats. |
| 🔍 Inspect a run | [Tracing](docs/tracing.md) | Follow a failed click, its recovery and the time spent waiting for approval. |
| 🧩 Fork the agent | [Build from source](DEVELOPMENT.md#build-from-source) | Change the side panel, access rules and agent loop. |

## Security and privacy

You choose your model and the tools you connect. The current version of Harness203 collects no usage telemetry. Even with a local model, connected tools, websites and image previews can use the network.

[See what data each service receives and what stays in Chrome →](docs/security.md#where-your-data-goes)

**Check the servers a skill names.** Approving a skill can allow calls to those servers for the rest of that turn. Changes to a skill’s instructions, layout, packaged files or server list invalidate saved approval. Imported skills can describe cards but cannot run JavaScript.

**Review actions carefully.** Pages can contain misleading instructions. In Chat, Harness203 asks before ordinary clicks and typing by default. Auto, site trust or routine approval can allow those actions without another question. Actions recognized as buying, sending or deleting still ask, unless you always allow that button or turn on Full access for the chat. You approve a hook once, when you create it. After that it does the job you described without asking again, so describe exactly what you want. The model can misread a page, and risk detection can miss an important action.

**Stop** cancels pending work. **Undo changes** restores edits made to the page. Neither reverses a submitted form or a purchase. Read the [security risks](docs/security.md), [privacy policy](PRIVACY.md) and [known limits](ARCHITECTURE.md#limits-that-follow-from-the-design). [Report a vulnerability privately](SECURITY.md).

## Documentation

| | |
|---|---|
| **Use** | [Setup](docs/setup.md) · [User guide](docs/guide.md) · [Harness203 Cloud](docs/features/extension-sign-in.md) · [Security risks](docs/security.md) · [Changelog](CHANGELOG.md) |
| **Automate** | [Scheduling](docs/guide.md#scheduling) · [Hooks](docs/hooks.md) · [Routines](docs/guide.md#routines-repeating-a-task) |
| **Extend** | [Build a skill](docs/skills.md) · [Package a skill](DEVELOPMENT.md#agent-skills) · [Write a browser tool](tools/README.md) · [Connect an MCP server](docs/guide.md#connect-an-app) |
| **Develop** | [Development](DEVELOPMENT.md) · [Benchmark results](bench/report.md) · [Architecture](ARCHITECTURE.md) · [Skill Builder source](skills/skill-builder/SKILL.md) · [Video tool source](tools/video/) |
| **Contribute** | [Contributing](CONTRIBUTING.md) · [Rules for agents and people](AGENTS.md) · [Code of conduct](CODE_OF_CONDUCT.md) |
| **Legal** | [Terms](TERMS.md) · [Privacy](PRIVACY.md) · [Trademarks](TRADEMARKS.md) · [Notice](NOTICE) |

## Credits and licence

Developed by [@mathaix](https://github.com/mathaix) of
[Clara LLC](https://claramap.com), on [Pi](https://github.com/earendil-works/pi).
[LinkedIn](https://www.linkedin.com/in/mathewma/) ·
[mmathew@claramap.com](mailto:mmathew@claramap.com)

Open source under the [Apache License 2.0](LICENSE).

- **Provided "as is",** with no warranty. The authors are not liable for loss
  or damage from using it. See [TERMS.md](TERMS.md).
- **The name and logo are trademarks of Clara LLC.** A changed version needs its own name and logo. See [TRADEMARKS.md](TRADEMARKS.md).
- Keep the licence and the [NOTICE](NOTICE) file for **attribution**.

The name is a nod to HTTP status code 203 and the idea of transforming a page on its way to you.
