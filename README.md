<p align="center">
  <img src="docs/images/banner.svg" alt="Harness203" width="100%">
</p>

<p align="center">
  <b>Harness203 is an open-source agent harness that runs as a Chrome extension.</b><br>
  Built on the <a href="https://github.com/earendil-works/pi">Pi runtime</a>, it works with Claude, OpenAI or a local model.<br>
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
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="#inside-the-harness">Inside the harness</a> ·
  <a href="#use-cases">Use cases</a> ·
  <a href="#bringing-pi-to-chrome">Pi in Chrome</a> ·
  <a href="#build-a-skill">Skills</a> ·
  <a href="#harness203-vs-claude-in-chrome">Compare with Claude</a> ·
  <a href="#security-and-privacy">Privacy</a> ·
  <a href="#documentation">Docs</a>
</p>

**“Summarize negative reviews.”** Harness203 opens the reviews and groups complaints by theme. *(Sped up.)*

<img src="docs/images/demo-reviews.gif" alt="On an Amazon headphones page, Harness203 opens critical reviews and summarizes recurring complaints in the Chrome side panel." width="100%">

## Inside the harness

**[Pi](https://github.com/earendil-works/pi) runs the agent loop.** Harness203 gives it browser tools, checks each action against your permissions and shows you what happened in Chrome’s side panel.

In the demo above, the model asks to click **See all reviews**. Harness203 [checks the button](src/panel/executor.js) and [asks for approval](src/panel/grants.js) when required. Pi returns the result to the model so it can decide which reviews to read next.

[Follow a chat turn →](ARCHITECTURE.md#a-chat-turn)

| Harness capability | Harness203 |
|:---|:---|
| **Agent execution loop** | [Pi Agent Core](#bringing-pi-to-chrome) runs the conversation and calls tools |
| **Model choice** | Claude, OpenAI, OpenRouter or a local model via Ollama, LM Studio or llama.cpp |
| **Execution environment** | Your existing Chrome session and the tabs you attach |
| **Browser control** | DOM, Chrome DevTools Protocol (CDP), screenshots and multiple tabs |
| **Persistent context** | Optional [memory](docs/guide.md#memory) and [chat history](docs/guide.md#history) stored locally |
| **Extensibility** | [Skills](#build-a-skill), [JavaScript tools](tools/README.md) and [MCP servers](ARCHITECTURE.md#tool-servers) |
| **Permission management** | Action approvals and [grants](ARCHITECTURE.md#what-the-user-has-allowed) scoped to a site, skill or server |
| **Repeatable workflows** | Recorded [routines](ARCHITECTURE.md#routines) you can replay on demand |
| **Observability** | [Execution traces](ARCHITECTURE.md#traces), step timings and reported token usage |

## Use cases

| What you need | Try it in Chrome |
|---|---|
| **Price a plan for your team** | Open three pricing pages. From one, attach the other two with **+ Tabs**. Ask “Compare monthly costs for 12 seats. Which plans require a year’s commitment?” |
| **Understand product returns** | On a product listing, ask “Group the one- and two-star reviews by complaint. Which ones mention a return?” |
| **Find creators for a vacation rental** | Open a Joshua Tree listing and run [`/find-creators`](docs/guide.md#find-creators). Look for creators whose readers ask about weekend trips from LA, prices and availability. Requires Tavily credits. |
| **Build a conference speaker list** | Ask “Make a table of speakers, companies, sessions and start times. Leave missing details blank.” Check the rows, then download a **CSV**. |
| **Check stock in a supplier portal** | Choose **Routines → Record a new routine**. Record a part search and filters, then replay with a different part number. Supported steps run without a model call. |
| **Debug a form that won’t save** | Start `/watch` on a test site and reproduce the error. Ask “Which requests failed when I clicked Save?” Approve access to redacted console and network details. |

<details>
<summary><b>More things to try on a page</b></summary>

| Try this | What happens |
|---|---|
| **Translate** · “Translate this paragraph.” | Press **Select area** and draw a box around the passage. |
| **Read a chart** · “Where do sales dip?” | With **Look** enabled, `/look` sends a screenshot of the visible page to a vision model. |
| **Edit the page** · “Hide the sidebar.” | Compare with **Hold to see original**. Restore the page with **Undo changes**. |
| **Fill forms** · “Enter these dates for review.” | The agent finds the fields and asks before typing by default. |
| **Inspect a run** · Open its summary below the reply. | See tool calls, timings and reported token usage in the [trace](ARCHITECTURE.md#traces). |

</details>

## Bringing Pi to Chrome

- **`@earendil-works/pi-ai`** connects to your chosen provider and streams the response. See how [`engine.js`](src/panel/engine.js) configures a model.
- **`@earendil-works/pi-agent-core`** runs the conversation and calls tools. [`agent.js`](src/panel/agent.js) turns Pi's events into the steps you see in chat.

If you're building on Pi, start with [the video tool](tools/video/). Its two files show how to give the agent a new capability, such as jumping to a timestamp, and offer it only on pages with a video.

[Write a browser tool](tools/README.md) · [Explore Pi](https://pi.dev/)

## Build a skill

Try this on a recipe page.

> /skill-builder Turn each ingredient into a card. Show the amount, let me filter by pantry or produce, and put substitutions under Details.

Review the instructions, layout and any servers, then choose **Keep this skill**. Type `/` on another recipe to run it. Under **Skills**, choose **Download SKILL.md** to share the current version. The file uses the [Agent Skills format](https://agentskills.io/specification). Other apps can read the instructions. Harness203 uses the layout metadata to draw the cards.

**[Connect your apps](docs/guide.md#connect-an-app).** Open **Tools** to search the web with Tavily, research companies with Apollo and Clay, or work with your notes using a [Notion API token](docs/guide.md#connect-notion). With Google Sheets configured, compare a result table against a saved list and review new rows before appending them.

**Try a built-in skill.** Open a business or product page and run [`/find-creators`](docs/guide.md#find-creators). For a Joshua Tree rental, the skill might look for Los Angeles travel writers whose readers ask about desert weekends. It explains the market it chose, searches with Tavily and compares up to 20 creators by their posts and audience responses. Tavily uses credits.

<details>
<summary><b>See how creator cards show gaps in the evidence</b></summary>

This bakery example uses scripted results with photo loading cancelled. You can review an unverified lead even when it lacks the two supporting posts required for export.

<img src="docs/images/local-creator-cards.png" alt="The bakery shortlist groups creators, partners and exclusions. A card links to the source post and says the profile still needs checking." width="360">

</details>

## Harness203 vs Claude in Chrome

Both can read pages, fill forms and work across tabs. The choice comes down to how you want to run and extend the agent.

| Harness203 | [Claude in Chrome](https://claude.com/claude-in-chrome) |
|---|---|
| Build from source. Sign in with OpenRouter, bring an API key or run a local model. | Install from the Chrome Web Store and sign in with a [paid Claude plan](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome). |
| Replay recorded routines on demand. Supported steps run without a model call. | Record workflows in the classic panel and [schedule shortcuts](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome). |
| Change the agent's source, add JavaScript tools or connect an MCP server. | Use [Claude Code with Chrome](https://code.claude.com/docs/en/chrome) to test and debug web apps from your terminal. |

For a closer look at how each extension works, see the [code and package comparison](docs/claude-in-chrome.md). Its size measurements cover the earlier Harness203 build at `1dd30aa`.

## Quick start

Harness203 is experimental and currently installs from source. You'll need **Chrome 116+**, **[Node.js](https://nodejs.org/) 22.19+** and a model that supports tool calls. [Setup without Git](docs/setup.md) is also available.

> [!WARNING]
> A model can act on sites where you're signed in. Start on a page you trust, keep approvals on and read [Security and privacy](#security-and-privacy) before use.

```sh
git clone https://github.com/mathaix/harness203.git
cd harness203
npm ci
npm run build
```

1. Open `chrome://extensions`, enable **Developer mode**, select **Load unpacked** and choose the generated `extension/` folder.
2. Open Harness203 on a web page and review the terms. On first use, the side panel opens model setup.
3. Choose **Connect with OpenRouter** and approve access. **Auto** picks a model for each request.
4. Select **Start chatting**. To switch models, click the model name below the message box.

**Running a model on your computer?** Choose [Local model](docs/setup.md#ollama-and-compatible-servers), select Ollama, LM Studio or llama.cpp, then **Find models**. Pick a model that supports tools and select **Save model**.

You can also use an Anthropic, OpenAI or OpenRouter API key, or **Custom endpoint** for another compatible server. Choose **Skip for now** to explore Skills and Tools before connecting.

Harness203 requires no account of its own. Check your provider’s API pricing before connecting a hosted model.

**Try it on this README.** Open this page on GitHub and ask “Extract both columns of the table under Inside the harness.” Check the nine rows against the page, then press **Copy** to paste them into a spreadsheet.

### Use it

| To do this | Do this |
|---|---|
| Ask about the page, or change it | Type in the box and press Enter |
| Open commands, skills and routines | Press **`/`** in the message box |
| Ask about one part | Press **Select area**, drag a box, then ask |
| Put the page back | Press **Undo changes** |
| Repeat a task | Press **Routines** and pick one |
| Switch model | Press the model's name in the message box |

See the [user guide](docs/guide.md) for history, memory and more examples.

## More demos

<details>
<summary><b>Translate a selected passage</b></summary>

On a Malayalam news article, hide the ads, select the story and ask for an English translation.

<img src="docs/images/demo-translate.gif" alt="Harness203 hides ads on Manorama Online and translates the selected passage into English." width="100%">

</details>

<details>
<summary><b>Find this weekend's hiking events</b></summary>

On the OC Parks site, ask for weekend hikes. Harness203 navigates to the calendar and lists events with links.

<img src="docs/images/demo-events.gif" alt="Harness203 finds the events calendar on OC Parks and lists weekend outdoor events with links." width="100%">

</details>

Both demos are sped up. Coverage on real websites is still limited, and results vary by site and model.

## How it works

The **side panel** runs Pi, holds your keys and shows approvals. A **page script** reads and edits the page without access to those keys. Chrome's **background worker** opens the panel and restricts access to extension storage.

<img src="docs/images/how-it-works.svg" alt="The side panel connects to your model provider and optional tool servers. A separate page helper reads and changes the website." width="100%">

For a list of speakers, the model identifies the repeating rows and the fields to collect. The page script copies the values into a table in the panel. The initial extraction result gives the model a count and up to three sample rows. It can request more rows if needed.

<details>
<summary><b>Follow a request from the prompt to the result</b></summary>

<img src="docs/images/how-it-steps.svg" alt="Pi sends the request to the chosen model, runs the browser tool it selects and returns a short result for the next step." width="100%">

</details>

## Security and privacy

Harness203 operates no backend and collects no telemetry. The panel connects directly to the services you choose.

| What | Where it goes |
|---|---|
| Prompts, relevant notes, page excerpts and any screenshots taken with Look | To your model provider. Choose a local Ollama model to keep inference on your computer. |
| Keys and tokens | Stored unencrypted in Chrome extension storage, inaccessible to web pages. Used to authenticate with the configured service. |
| History, memory and traces | Saved locally by default. Each can be switched off in Settings. Traces can include sensitive page content. |
| Tool calls and table exports | Connected MCP servers receive permitted tool arguments. A webhook gets table data and page details when you press **Send**. |
| Find creators | Tavily receives search queries and public links. Automatic previews contact Instagram, TikTok, YouTube and their image hosts without cookies or referrers. Those services see your IP address and which previews you request. |

**Check the servers a skill names.** Approving a skill can allow calls to those servers for the rest of that turn. Changes to a skill’s instructions, layout, packaged files or server list invalidate saved approval. Imported skills can describe cards but cannot run JavaScript.

**Review actions carefully.** Pages can contain misleading instructions. Harness203 asks before ordinary clicks and typing by default. Site trust, routine approval or turning off prompts can allow those actions without another question. Actions recognized as buying, sending or deleting still require approval. The model can misread a page, and risk detection can miss an important action.

**Stop** cancels pending work. **Undo changes** restores edits made to the page. Neither reverses a submitted form or a purchase. Read the [security risks](docs/security.md), [privacy policy](PRIVACY.md) and [known limits](ARCHITECTURE.md#limits-that-follow-from-the-design). [Report a vulnerability privately](SECURITY.md).

## Extend Harness203

- **Write a skill** in a `SKILL.md` file. [Skill Builder](skills/skill-builder/SKILL.md) includes a complete example with a card layout.
- **Package a skill** with [JavaScript helpers](skills/find-creators/scripts/), [reference material](skills/find-creators/references/) and a [card layout](skills/find-creators/assets/panel.json). See the [developer guide](DEVELOPMENT.md#agent-skills) for the build and approval rules.
- **Add a browser tool** in its own folder. The build discovers it automatically. The [tool guide](tools/README.md) shows how to split work between the panel and the page.
- **Connect a tool server** under **Tools** to give the model access to an external service through [MCP](ARCHITECTURE.md#tool-servers).

## Documentation

| | |
|---|---|
| **Use** | [Setup](docs/setup.md) · [User guide](docs/guide.md) · [Security risks](docs/security.md) · [Changelog](CHANGELOG.md) |
| **Build** | [Authoring skills](DEVELOPMENT.md#agent-skills) · [Development](DEVELOPMENT.md) · [Architecture](ARCHITECTURE.md) · [Writing a tool](tools/README.md) |
| **Contribute** | [Contributing](CONTRIBUTING.md) · [Rules for agents and people](AGENTS.md) · [Code of conduct](CODE_OF_CONDUCT.md) |
| **Legal** | [Terms](TERMS.md) · [Privacy](PRIVACY.md) · [Trademarks](TRADEMARKS.md) · [Notice](NOTICE) |

## Credits and licence

Developed by [@mathaix](https://github.com/mathaix) of
[Claramap LLC](https://claramap.com), on [Pi](https://github.com/earendil-works/pi).
[Issues](https://github.com/mathaix/harness203/issues) ·
[LinkedIn](https://www.linkedin.com/in/mathewma) ·
[mmathew@claramap.com](mailto:mmathew@claramap.com)

Open source under the [Apache License 2.0](LICENSE).

- **Provided "as is",** with no warranty. The authors are not liable for loss
  or damage from using it. See [TERMS.md](TERMS.md).
- **The name and logo are trademarks of Claramap LLC.** A changed version needs its own name and logo. See [TRADEMARKS.md](TRADEMARKS.md).
- Keep the licence and the [NOTICE](NOTICE) file for **attribution**.

The name is a nod to HTTP status code 203 and the idea of transforming a page on its way to you.
