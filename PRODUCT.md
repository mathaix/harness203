# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Harness203 serves two primary user groups working directly in Google Chrome alongside live web pages:

- **Individual BYOK Chrome users:** Privacy-minded everyday users and technical early adopters who want an AI assistant on any open tab without creating a vendor account, paying a SaaS subscription markup, or sending their browsing activity to a third-party developer server. They bring their own API key (Anthropic, OpenAI, OpenRouter) or run local models via Ollama, and use the assistant to read long pages, point at specific sections, tidy/restyle cluttered layouts, and pull clean lists into spreadsheets.
- **Professional web-research analysts and operations teams (commercial hypothesis under evaluation):** Proposal coordinators, competitive-intelligence analysts, grant writers, and procurement/sourcing coordinators who repeatedly inspect public portals, vendor catalogs, or notices and copy structured fields into client trackers or spreadsheets. Their job requires verifiable outputs next to the source page, exact wording/numbers without silent edits, and repeatable multi-step workflows across recurring reviews. (Commercial demand, willingness to pay, and segment priority remain unvalidated hypotheses.)

## Product Purpose

Harness203 adds a per-tab side panel to Google Chrome so users can ask plain-language questions about the page they are viewing, extract structured tables, make reversible page edits, record and replay routines, and run reusable skills or MCP tool servers—using whichever AI model they choose.

Success means a user can complete a page-reading, extraction, restyling, or repeat-workflow task directly beside the source tab with:

- Verifiable results they can check against the live page (exact DOM text in tables, instant before/after comparison and undo for edits).
- Full transparency and control over every page interaction, external call, and stored record.
- Zero vendor lock-in, zero account friction, and predictable model costs (including zero-token local replay for recorded routines).

**In-scope surface for this record:** The Chrome Manifest V3 side-panel extension UI—**Chat**, **History**, **Skills**, **Tools**, **Hooks**, **Docs**, **Settings**, **Account** in Cloud-enabled builds, first-run **Terms & Privacy** consent, and in-page overlays (**Select area** box/prompt, routine recording indicator, and element highlights).

## Positioning

Harness203 lets people choose their model, extend the assistant with skills and tools, and review its actions in Chrome.

- **Your browser. Your model. Your choice.** In the current version, model requests go directly to a provider or local endpoint the user chooses. Harness203 collects no usage telemetry. Connected tools, websites and image previews can still use the network with a local model.
- **Direct DOM verification instead of LLM retyping:** An in-browser page index lets the model search only relevant lines, and list/table extraction copies rows directly from the page DOM (scrolling long feeds automatically) without passing row contents through the model—preventing transcription errors and cutting token cost.
- **Zero-cost local routine replay with model fallback:** Recorded clicks, typing, and menu selections replay locally at zero model cost as long as steps remain intact, handing off to the model only if a user rewrites a step in plain words or a control moves.
- **Reversible edits with instant comparison:** Page restyling and edits support one-click **Undo changes** and **Hold to see original**.
- **Defense-in-depth against prompt injection and data exfiltration:** Model-injected HTML is scrubbed twice (DOMPurify + strict checks), hidden cross-origin resource URLs in images/CSS are caught and gated, saved images are fetched without user credentials, exported spreadsheet cells have active formulas disarmed, and interactive clicks/typing/tool calls require user approval—always prompting before buying, sending, deleting, password/payment input, or cross-site navigation.

## Operating Context

- **Environment:** Runs inside Chrome's narrow **Side Panel** (`sidePanel` API, independent conversation per tab) beside any standard web page, persisting across navigations within that tab while the panel stays open.
- **Core workflows:**
  - **Chat & Page Q&A:** Type plain-language requests in the composer, switch models inline from the composer, or invoke `/commands`, skills, and routines via the `/` menu.
  - **Select area:** Hover to highlight an item, then click to select it. Drag across several items to select them together. Ask a question or run a skill on the selection.
  - **Table extraction:** Ask for a list/table, inspect the extracted table card beside the page, and **Copy** (spreadsheet-ready), download **CSV**, or click **Send** to a configured webhook destination.
  - **Reversible page edits:** Ask to restyle or hide parts of a page, preview with **Hold to see original**, and revert with **Undo changes**.
  - **Routines:** Record clicks/typing/selections (excluding password and payment fields), review/edit plain-language steps, replay with remembered parameter blanks, and share/import routine files.
  - **Skills & Tool Servers:** Build skills conversationally with the built-in **Skill builder** or import `SKILL.md` files (reviewed in full before keeping), and connect external MCP tool servers with per-server/per-skill approval controls.
  - **History, Memory & Traces:** Search or export up to 500 local Q&A entries (only pages where the user asked something), manage per-site or global memory notes, and optionally export local run traces and `/feedback` notes.

## Capabilities and Constraints

- **Technical architecture & constraints:**
  - Chrome Manifest V3 extension (`minimum_chrome_version: 116`), bundled with `esbuild` from vanilla HTML, CSS, and ES-module JavaScript.
  - Built on `@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`, and `dompurify`. Must remain lightweight with **no heavy UI frameworks**; panel DOM is constructed directly rather than via arbitrary HTML injection.
  - Permissions scoped to `sidePanel`, `storage`, `scripting`, `downloads` (when exporting/saving), and `<all_urls>` host access for side-panel page inspection and user-configured provider/MCP/webhook connections.
  - Local storage (`chrome.storage.local`) is restricted to trusted extension contexts so web pages cannot read it, and saved API keys/tokens are encrypted with a key kept in the same Chrome profile.
- **Honest experimental limitations (must not be hidden or overstated):**
  - Real-site coverage is still early: Claude and local Ollama have been exercised most; OpenAI and OpenRouter have had less real-world testing, and routines/skills/memory can hit edge cases on complex web apps.
  - Visual page reading (`/look`) captures a single visible-viewport still image and requires a vision-capable model; video and non-vision models fall back to text.
  - Cross-origin embedded iframes (e.g., payment frames, embedded video pages) and Chrome internal pages (`chrome://`, Chrome Web Store) cannot be read or modified.
  - Some websites ignore synthetic (non-trusted) clicks; identical table rows deduplicate unless a link/ID column distinguishes them.
- **Established product terminology:** Use plain everyday terms consistent with the UI and docs—**model** (or LLM), **provider**, **key**, **side panel**, **routine**, **skill**, and **tool server** (avoid unnecessary developer jargon in user-facing copy).
- **Explicitly undecided / out-of-scope product facts:**
  - Commercial business model (custom workflow setup/maintenance fees, hosted AI credits, skills/tools marketplace, pricing, and revenue split) remains exploratory and unvalidated.
  - Public marketing website and Chrome Web Store submission/approval timing are outside the current extension-UI scope.
  - No formal accessibility compliance standard (e.g., WCAG level) has been mandated yet.

## Brand Commitments

- **Publisher.** Use **Clara LLC** for the company in legal notices, the Store listing and account disclosures. Keep existing claramap.com contact addresses.
- **Product names.** Use **Harness203** for the free extension and **Harness203 Cloud** for the optional sync service. Use **Cloud** after the first mention. Keep “local” descriptive in phrases like “local model” and “stored locally”. Avoid “Harness203 Local” and “Local” as product or plan names.
- **Name & meaning:** **Harness203** (`Harness203: Open-Source AI Browser Agent` in Chrome) — derived from HTTP status code `203` (*"what you received was changed on its way to you"*), reflecting its role in reshaping and extracting from live web pages on the user's behalf.
- **Voice & copy:** Plain-language, direct, honest, and jargon-free. Every action line in chat reads in plain English (e.g., *"Read the page"*, *"Clicked the button 'Buy now'"*), and risks, API-key billing, and experimental limits are stated candidly without hype.
- **Open-source & privacy identity:** Harness203 is open source under Apache 2.0 and collects no usage telemetry. It works without an account. Signing in to Harness203 Cloud enables workspace sync. Always describe what syncs and which data needs separate consent.
- **Existing identity assets:** Chat banner (`static/banner-panel.svg`), extension icon set (`static/icons/16.png`, `32.png`, `48.png`, `128.png`) and bundled legal pages (`static/terms.html`, `static/privacy.html`).

## Evidence on Hand

- **Product & technical documentation:** `README.md`, `ARCHITECTURE.md`, `DEVELOPMENT.md`, `PRIVACY.md`, `TERMS.md`, `CHROMEWEBSTORE.md`.
- **Demo & example assets:** Animated product tours (`docs/film/introducing-harness203.mp4`, `docs/film/the-shape-of-a-tab.mp4`), sample importable skill (`docs/film/example-skill/SKILL.md`).
- **Verification & benchmarks:** Unit tests (`test/unit.mjs`), Playwright Chrome E2E tests (`test/e2e.mjs`), live-site benchmark suite and report (`bench/run.mjs`, `bench/report.html`).
- **Exploratory commercial notes:** `docs/product-and-marketplace-strategy.md` and `docs/audience-and-outreach.md` (explicitly marked as untested hypotheses).
- **Absences future work must NOT fabricate:**
  - No customer testimonials, user counts, enterprise logos, or published case studies exist.
  - Not yet published on the Chrome Web Store.
  - No validated pricing, ROI time-savings claims, or marketplace listings exist.
  - Do not claim broad live-site reliability across all providers or complex web apps beyond what tests and benchmarks support.

## Product Principles

1. **Verifiable beside the source:** Outputs must be easy to check against the live page—copy DOM data verbatim instead of retyping it, show plain-language action trails, and keep page changes reversible and comparable.
2. **Ask first, default to local:** Never silently spend tokens, send data off-device, click/type on a page, or act on sensitive controls (buying, sending, deleting, credentials, cross-site navigation) without explicit, understandable user consent. The user can give that consent ahead of time: Auto, Always allow, Full access or a hook.
3. **Plain words over AI jargon:** Explain capabilities, approvals, errors, and setup in clear, everyday language accessible to non-developers while keeping power features (`/commands`, skills, MCP tools, webhooks, traces) cleanly reachable.
4. **Stay lean and direct:** Keep the side panel fast, self-contained, and free of heavy UI frameworks or bloat so it feels like a dependable native browser tool rather than a heavy web app crammed into a sidebar.
5. **Honest about edges:** State real-site limits, prompt-injection risks, and local key storage tradeoffs plainly so users can trust what the extension promises.
