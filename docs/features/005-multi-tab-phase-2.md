# Multi-Tab Phase 2: Compare and Search Across Tabs

Historical proposal for [issue #5](https://github.com/mathaix/harness203/issues/5). Attached tabs now support reads and approved actions in the same chat, without the separate workers proposed below. See [the current architecture](../../ARCHITECTURE.md#attached-tabs) for supported tools and navigation rules and [the user guide](../guide.md#getting-lists-out-of-a-page) for combining rows from attached tabs.

**Delivery:** One release. Phase 2 lets Harness203 read and drive tabs the user attaches to a conversation. The panel automatically chooses a read-only comparison or an isolated lookup. The user selects the tabs and asks a question in either case.

No new Chrome permissions, no new settings, no tab groups, and no second confirmation on attachment.

## 1. User workflow

A shopper is reading a headphone listing on Best Buy. Amazon is open on its home page. From the Best Buy panel, the shopper attaches Amazon and asks, “Find this model on Amazon and compare the price and warranty.”

Harness203 reads the model number on Best Buy, searches for it in the attached Amazon tab, opens the matching listing, and returns one comparison table with both source links. The Best Buy tab keeps its URL, focus, and scroll position. A follow-up such as “Which warranty covers accidental damage?” uses the same tabs and conversation.

The existing **+ Tabs** picker and **/tabs** command select tabs. Each selection immediately adds a removable chip showing the title and site. Chips persist across turns. Removing a chip ends access to that tab and cancels its pending work. New chat clears all attachments.

The picker shows title and host, allows keyboard selection, and carries one line: “Read or search these tabs. Actions use each site’s approval settings.” An attachment selects a tab for this conversation. It creates no site grant. The model sees only the panel tab and the tabs the user picked.

## 2. How a comparison runs

| Situation | Behavior |
|---|---|
| Both pages already contain the answer | Use one conversation with the eight existing read tools and panel presentation tools. Return the comparison with zero additional orchestration calls, approval cards, or tab switches. |
| An attached tab needs a search or navigation | Assign an isolated worker to that tab. It can type in the search box, press Enter, open a result, scroll to the specs, and read them. Required approvals appear in the original chat. |
| The search depends on the first page | Bind the source field, destination tab, and search operation to the user’s request. Pass the extracted model number or product name as literal search text. The user does not need to copy it between tabs. |
| A match is uncertain or a site blocks the lookup | Preserve verified findings. Label the variant **Possible match** or the missing fact **Not listed**. If manual input would help, offer **Show me** and let the user resume from the original chat. |

A comparison table keeps currency and units, and has a source link per listing. The panel records the actual listing URL and title at collection time and keeps them with the rows through table display, CSV and batch Send. A multi-source export is identified as a comparison. Sending to a configured destination stays a user action. Harness203 never silently searches a different tab or substitutes a different variant.

## 3. What an attached tab can do

**Supported:** The existing eight read tools, plus ordinary page clicks, typing, key presses, hover, scrolling, waiting, opening an address, and going back (`click`, `type`, `press_key`, `hover`, `scroll`, `wait`, `open_page`, `go_back`). A read-only extraction collects loaded rows. An extraction that scrolls to load more uses the lookup path. Clicks and key presses used for a lookup can also submit forms.

**Outside this release:** Editing page HTML or CSS, uploading files, debugger-driven mouse or keyboard input, console or network watching, and opening, closing, moving, or grouping Chrome tabs. Cross-tab Undo and resource-load cards for edits go with them.

An unsupported operation fails on its requested target, including on folder tools. It must never fall back to the tab the user is reading.

## 4. Approvals and user control

- **Use the destination site’s rules.** `tab.js` inspects the live target. `grants.js` decides whether approval is required. `approve.js` shows the card. Trust granted to Best Buy cannot authorize an action on Amazon. Recognized purchases, sends, deletions, and private-field actions always ask, including when triggered by Enter. If a control required for an action cannot be inspected, that step stops.
- **Keep the decision in the original chat.** A card says, for example, “Allow typing ‘WH-1000XM5’ into the search box on amazon.com?” **Show me** focuses Amazon and outlines the control. **Back to Best Buy** returns to the pending card in one click. Inspection is optional. Allow and Deny remain in the panel.
- **Recheck before dispatch.** After an approval or wait, verify the attachment, origin, document, control, and risk again. A changed target invalidates the pending approval. For an approved cross-site navigation, suspend work and update the origin pin only after verifying the destination. An unexpected cross-site navigation detaches the tab.
- **Make Stop apply to the whole turn.** Cancel workers, queued and visible approvals, pending navigation grants, and any second lookup or final model call. An action already delivered to a website may finish. Keep completed results and show what ran. Sleeping tabs wait for the user to wake them.

Opening **Show me** and returning preserves the draft, chips, pending card and turn. If Chrome destroys the originating panel, pending actions expire. The return button is scoped to the pending card, accepts only a user gesture from the inspected tab, and is removed when the card settles. Its only operation is bringing the originating chat back into view.

## 5. Isolation and cost

The planner assigns work from the user’s request and selected tab identities. Page titles are display text. Page content, tool results, and previous comparison summaries cannot supply instructions to the planner.

Each acting worker is bound to one tab and origin. Its tools have no tab selector. If a read-only comparison discovers that a lookup is needed, start an isolated task from the user’s request. A conversation that has read several sites cannot acquire acting tools. The final response can present a table or sanitized card in the panel and has no browser actions.

Reads may run in parallel. Actions run in order within each tab. Approval cards appear one at a time. Single-tab use keeps its existing prompt, tools, and call count. Already-open comparisons incur no planner or worker calls. Measure extra calls, tokens, and elapsed time for workflows that require navigation.

## 6. Release criteria

1. **Complete the real job.** Start with a product on Best Buy and Amazon on its home page. Verify the search term entered on Amazon, the listing opened, the variant compared, both source URLs in the table and CSV, and Best Buy’s original URL, focus, and scroll position.
2. **Keep simple comparisons simple.** With both listings already open, produce the table and answer a follow-up without reattachment, an approval card, a tab switch, or a planner or worker call.
3. **Verify the boundaries.** Confirm that a worker cannot target another tab, a trusted source cannot waive the destination’s approval, an unexpected navigation detaches the tab, and a stale card cannot act on a replacement control.
4. **Verify interruption and recovery.** Exercise **Show me** and return in real per-tab panels. Stop with one approval open and another queued. Confirm that neither pending action runs and completed findings remain available.
5. **Verify model behavior separately.** Use deterministic browser tests for routing, approvals, cancellation, and export attribution. Use an owner-authorized real-model run to assess matching accuracy, task completion, and cost.

---

## 7. Implementation detail

Sections 1 to 6 are the contract. This section says how it is met. It ships as one release, built in the order below: the target-aware tools are built and tested first, and acting on attached tabs is switched on only together with the isolation in 7.3. Exposing general clicks, typing and navigation to a conversation that has already read several sites would give page text from one site a route to an action on another.

### 7.1 Approval

Resolve the target once through `tab.js`. Inspect the live control there with the expected origin, then have `grants.js` evaluate the existing rules using the destination origin, frame and risk. `approve.js` renders the result. Use the existing approval rules for loads, navigation and actions. After any wait, including approval, revalidate attachment, document, target and risk before dispatch. If the target changed, discard the stale approval. Bind approval, highlighting and settling to the same target.

### 7.2 Navigation

For an approved cross-origin `open_page`, record a pending navigation with the turn, tab, source document and exact approved destination. Suspend other work on that tab during the transition. Keep the old origin pin until the requested navigation commits and the live document matches the approved site.

A manual navigation, unexpected cross-site redirect, failed navigation or expired turn cannot inherit the pending grant. Clear it and reconcile the actual page using the normal attachment rules. A click, Enter or Back that lands on an unapproved origin detaches the tab. Navigating back to an old site does not reattach it. On an approved change of site, start a fresh worker for the new origin using the original user task. Closing or detaching a tab invalidates its outstanding work.

### 7.3 Isolated lookups

The unit of isolation is a tab and its current document. The chat may show results from all sources. The conversation that chooses actions for a tab receives only the user’s task for that tab, its own observations and trusted execution status.

1. **Choose the work.** A request to compare already-open pages uses one model loop with read-only tools on all participating tabs and local presentation tools. For a requested search or navigation, build an acting plan from the user’s words and selected tab IDs and sites, before supplying page results. Use stable tab references for duplicate hosts. Resolve user-entered names against the selected chips in the panel, and pass the chosen reference to the planner. If the destination is genuinely ambiguous, use the chat to clarify. Raw titles, selections, tool results, assistant summaries and previous combined answers cannot become planner instructions. A read loop that discovers it needs navigation starts a fresh isolated task derived from the user’s request. It cannot acquire acting tools in place.
2. **Bind each worker.** The panel binds one worker to one tab. The dispatcher verifies that binding, the live grant and the document on each call. Only workers assigned a lookup receive the actions in section 3. Workers have no route to another tab, MCP, memory writes, browser-wide tools or external destinations. Across workers, display one approval card at a time in arrival order, each tied to its own pending call.
3. **Carry a product identifier when needed.** Before reading either page, bind the requested source field, destination tab and search operation to the user’s request. The first wave extracts a plain product name or model number with its source. The second wave uses the existing target-site action rules to search for that value. The panel inserts the bounded, normalized value as literal search text into the designated field. The destination worker chooses the search field before it receives a value, and the literal stays out of that worker’s instructions. Prefer an exact model number. If the value is missing, ambiguous or unsuitable, request the model number in chat or return a partial comparison. Do not send surrounding page text. The search site receives the term, which the existing typing card displays when approval is due.
4. **Combine locally in the panel.** A final model response may use only `make_table` and sanitized `show_html` to present the findings. Source links come from observed page URLs. Keep page content labelled as untrusted at every handoff. For follow-ups, retain trusted status fields such as tab ID, origin, operation and completion alongside the original user messages. Free-form result summaries stay on the reading and presentation side. The same boundary applies if the last chip is removed after a comparison: do not seed an acting conversation with the combined transcript.
5. **Stop reliably.** Check cancellation immediately before each dispatch. Worker steps, errors and trace events belong to their own tab and turn, even when two workers finish together. A denied action affects only the steps that depend on it.

### 7.4 Boundaries and cost

- `src/panel/grants.js` owns tab eligibility and approval policy. `src/panel/tab.js` owns routing, lifecycle, document checks and tab-specific inspection. The content handler validates the expected origin and document before acting. Panel UI uses the existing picker and cards.
- Model-provider imports stay in `engine.js`. The panel orchestrates isolated workers through that interface. Table and export code keep source metadata independently of tab focus or later navigation.
- With zero attachments, the existing tool schemas, prompt and call count for a fresh single-tab chat are preserved. For comparisons of already-open pages, the budget is zero additional orchestration calls; tool reads still take ordinary model turns. For acting comparisons, count planner, worker and combiner requests separately, and measure elapsed time, calls and tokens before making a latency claim.

## 8. Acceptance checks

Each release criterion in section 6 is met by the checks below.

| Criterion | Check | Pass condition |
|---|---|---|
| 1 | Best Buy product plus Amazon home | With a scripted model and two fixture origins, search Amazon, open a matched listing and return both source URLs. Assert actual search input, resulting URL, main-tab focus and scroll, card count under each existing grant setting, and exported source metadata. |
| 1 | Page-derived search term | Request “find this model on Amazon” with the model number present only on Best Buy. The two waves pass only that value to the named search field. Missing or ambiguous values produce a partial result or a clarification. |
| 2 | Two open product pages | One sourced table, correct currencies and variants, zero approval cards, zero tab switches, zero planner or worker requests. A warranty follow-up uses the same attachments. |
| 3 | Authority and history | Assert the acting planner and worker inputs and registered tools, including after follow-up, chip removal and retry. A source title, selected text or summary cannot issue an action in another tab. Explicit tab overrides and excluded tools fail before dispatch. |
| 3 | Navigation and stale cards | Cover same-origin navigation, approved cross-site commit, differing redirect, manual navigation during approval, same-origin document replacement, detach and close. Verify actual tab identity and that stale allows and pending grants cannot act. |
| 4 | Review and cancellation | Exercise **Show me** and return in real per-tab side panels. Queue two approvals, then Stop with one open. Neither pending action runs, and no second wave starts. |
| 4 | Partial results | A sleeping tab stays asleep. A missing listing or ignored synthetic click preserves the first listing and identifies the source needing attention. |
| 2, 5 | Compatibility | Build and run unit and fake-model browser checks. Compare solo schemas and tool availability against Phase 1. |
| 5 | Live check | Exercise the Best Buy and Amazon task with a real model when the owner authorizes benchmark costs. Record observed approvals, switches, calls and source correctness. |
