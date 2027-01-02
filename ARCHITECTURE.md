# Architecture

Harness203 runs [Pi Agent Core](src/panel/engine.js) in Chrome’s side panel. The model proposes a tool call. The panel checks permissions, sends the call to the right tab or service and records the result.

[Follow a chat turn](#a-chat-turn) · [Tabs](#conversations) · [Models](#providers-and-models) · [Tools](#page-tools) · [Permissions](#what-the-user-has-allowed) · [Inspect a trace](docs/tracing.md) · [README](README.md)

<a id="harness-capabilities"></a>
## The three pieces

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/architecture-narrow.svg">
  <img src="docs/images/architecture.svg" width="100%" alt="The background worker opens a side panel for each tab and restricts storage access. The panel runs Pi, exchanges messages with the page script and connects to the model, optional MCP servers and destinations. The script reads and edits the DOM.">
</picture>

- **[Side panel](src/panel/)** owns the conversation, credentials and tool connections. The loop runs here because Chrome can stop an idle worker mid-reply.
- **[Page script](src/content/)** reads and edits the DOM in Chrome’s isolated world. It keeps element references and the undo journal. It cannot read extension storage.
- **[Background worker](static/background.js)** opens a panel for each tab and limits storage access to trusted extension contexts. It also delivers [saved styles](#saved-styles) while the panel is closed.

Chrome can open the Model, Routines and Tabs menus before the panel finishes loading saved settings. When [the panel](src/panel/views.js) connects each menu, it fills any open menu and updates its button’s expanded state.

<a id="what-appears-in-chat"></a>
## A chat turn

**You ask** “Open the customer reviews.”

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/chat-turn-narrow.svg">
  <img src="docs/images/chat-turn.svg" width="100%" alt="Pi sends the request to the model. The model asks for the Reviews button. The page returns e18. The panel checks the target and permission before sending the click, then returns the result to the model.">
</picture>

1. **Find the button.** [Pi](src/panel/engine.js) sends the request and page context to your model. The model calls `find`. The [page script](src/content/tools.js) returns a reference such as `e18`.
2. **Check the click.** The model requests `click` on `e18`. [`grants.js`](src/panel/grants.js) decides whether to ask. [`approve.js`](src/panel/approve.js) shows the card when needed.
3. **Report the result.** [`tab.js`](src/panel/tab.js) dispatches the click and waits for the page to settle. Pi returns the result to the model. [`agent.js`](src/panel/agent.js) shows the step in Chat.

**What if the button changes?** The click can fail before it reaches the page. The model can find the button again and request a new click. [Inspect the failed click and recovery →](docs/tracing.md#inspect-a-failed-step)

### Prompt experiments

Normal and Store builds use the existing chat prompt. The [benchmark runner](bench/run.mjs) can build a separate unpacked extension with a [trial prompt](src/panel/prompt-trial.js). Tool availability and permissions stay with their usual owners. The trial sees tool descriptions and enabled skills, and keeps the common trust instructions. In metered trials the model sees usage after each tool batch. The meter reads prior usage and timestamps from this turn and appends a line to the outgoing copy of the last result. It leaves the stored messages and earlier prefixes unchanged. See the [comparison](bench/prompt-comparison.md).

### When the model cannot finish

[The panel](src/panel/engine.js) shortens earlier page reads between user requests. For long saved research and local lookups it keeps a preview of 1,000 characters, dropping to 400 once a reply reports 70% of the model’s window or 90,000 tokens, whichever is less. It drops stale usage counts from the copy sent to Pi so that Pi estimates the shortened history again. The active turn stays intact, including signed reasoning and tool calls.

[`compact.js`](src/panel/compact.js) shortens the chat itself, on `/compact` or before a question that would take the request past 70% of the model’s window or 90,000 tokens, whichever is less. One extra model request turns everything before the last question into notes. The user’s requests travel beside them word for word, up to 4,000 characters each. The notes are marked as information and stripped of our markers. If the request fails, the chat is unchanged. Window sizes come from Pi’s lists for Anthropic, OpenAI and Gemini addresses. Everything else is treated as 128,000 tokens. One long turn can still run out of room.

If Pi has room for fewer than 512 output tokens, the panel stops before making the request. [The stream watcher](src/panel/model-stream.js) allows a local model on a loopback address up to five minutes to start producing output, including connection setup. Hosted models have two minutes to start. Once output begins, two minutes without another event or the final result cancels the request. Approvals and tool runs are outside that timer. Empty answers and token limits produce visible errors and failed traces. The panel keeps any partial reply and does not automatically replay actions.

### What an approval covers

Chat and [routine replay](#routines) share [`executeAction()`](src/panel/executor.js) for `click`, `type` and `press_key`. Before dispatch, the extension checks three things.

| Target | What invalidates it |
|---|---|
| Tab and frame | Closing the tab or removing the attachment, even if you attach it again. |
| Document | A reload or URL change, including a new route on the same site. |
| Control | A change to the control’s kind, label, destination or risk. A key press without a target also checks focus. |

**Stop** dismisses a pending question. It cannot undo a submitted action. If the page never replies, the panel does not automatically repeat the action.

<details>
<summary>Redrawn controls, navigation and other action paths</summary>

A replacement element must match the original description and a unique selector supplied in the call. These checks cannot detect a new click handler behind an identical label.

Navigation checks where the tab landed. On a restricted page without a page script, the panel can check only the tab ID and URL. Edits check for external loads before asking, and packaged tools ask their own questions. These paths share cancellation and target checks outside `executeAction()`.

</details>

<a id="messages"></a>
<details>
<summary>Messages between the panel and the page</summary>

[The panel](src/panel/tab.js) sends a message with a `type`. [The page script](src/content/index.js) returns a result or an error.

| Purpose | Messages |
|---|---|
| Inspect the page | `ping`, `theme`, `status` |
| Verify and run an action | `describe`, `point`, `tool`, `settle` |
| Select or undo | `areaSelect:start`, `areaSelect:clear`, `peek`, `reset` |
| Record or replay | `rec:start`, `rec:stop`, `routine:find` |

The panel accepts `areaSelect:done` and `rec:step` only from its own tab.

</details>

## Conversations

Each tab has its own chat, even if two tabs show the same site.

| When you… | What happens |
|---|---|
| Switch tabs | The run continues in its original tab. |
| Visit another site in the same tab | The conversation continues. Permissions granted for that chat expire. |
| Choose **New chat** or close the panel | The conversation ends and attachments clear. |

### Browser search

[Browser search](tools/browser-search/tool.json) offers Google, Bing, YouTube videos and YouTube channels. The tool builds a search URL from the selected engine and terms. Its standard tool approval shows both before any navigation. [The panel](src/panel/tab.js) opens an inactive blank tab in the source window and waits for it to finish loading before navigating to the approved URL, using the browser’s usual website session. It reads only result cards for the approved origin, path, query and filter. It stops on a consent page, challenge or unrelated redirect. A user who selects, pins or moves the temporary tab keeps it. The panel closes its own search tab when finished.

The page reader extracts distinct public links and short excerpts, including subscriber counts when visible. The panel waits up to 12 seconds for readable results and gives a lone result one second to settle in case more cards are loading. The panel quotes the results as untrusted evidence. The search grants no permission to follow links or read other tabs. When asked to show several results, the model can propose a layout using the selected URLs. The user sees those addresses before they open.

Browser search and live layouts are Chat-only. Saved hooks cannot call either tool.

### Live views

Ask “Show me four different sections of this paper at once.” The model can use `query` to inspect navigation links, choose useful destinations and call [browser_layout](tools/browser-layout/tool.json) with 2–6 URLs. A grid suits browsing. Spotlight gives the first page more room. The model chooses the content and layout. [The planner](tools/browser-layout/plan.js) computes the rectangles on the current display. Chrome or the operating system can adjust the actual bounds.

One tool approval shows every normalized HTTP(S) address, its navigation warnings and the audio mode. Each approved page opens in its own Chrome window. The panel waits for the window’s initial blank page to finish loading before navigating. It stops if the tab moves to another window or starts loading a different address. Opening pages leaves the source tab intact and grants no read access to the new tabs. The model gets an opening count, without page contents or playback status.

[View controls](src/panel/view-controls.js) track the new tab and window IDs in the original panel. Focus audio follows the last selected view. Mute all and Mix audio change tab muting. Sites still control playback. **Show views** brings the windows forward. **Gather tabs** moves the live tabs to the original window, keeping their current mute states. Closing or moving a tab removes it from the group. Closing the panel ends focus tracking and leaves the windows open.

### Video Grid

The `video_grid` layout opens one extension tab after a tool approval naming each video. The panel normalizes direct video links, rejects duplicate IDs in link lists and sends the plan once on a random extension-only BroadcastChannel. The tab URL contains only a random ID. A reload cannot replay the approval. Stopping a pending request closes the new tab only if it still points to that grid in its original window. The grid reports geometry and fader settings to Chat without returning playback status, embedded content or replacement links. It requires a regular profile.

The system prompt asks the model to honor layout preferences and leave the rest to the browser. The [Video Workspace skill](skills/video-workspace/SKILL.md) teaches four choices a model can combine — nodes, layout, timing and signals, and audio. The examples use existing tool fields. Recording an evidence essay belongs to Visual Explainer. Both tools group sound and timing in `playback` and geometry in `arrangement`. [The planner](tools/browser-layout/plan.js) checks field placement before schema validation and again at execution. A misplaced field or invalid row total returns a correction to the model before approval. Older calls can still supply top-level `audio` and `delay_seconds`. Each setting may appear only once. Both formats produce the same internal plan. A null `playback` or `arrangement` group counts as omitted before schema validation. Null values inside either group remain invalid.

For an explicit repeat request, `browser_layout` accepts exactly one link and an integer `copies` from 2 to 12. Approval names the copy count, one canonical URL, the audio choice and any delay. The receiving tab revalidates the plan and creates independent frames. When five copies have no arrangement, the planner selects a centered lead before approval. The card names that placement. An empty arrangement or `{"cinema":false}` gives equal copies. Use `{"anchor":"center","cinema":false}` to keep the original centered with Cinema off. The identity rule lists each YouTube ID once.

An optional [arrangement](tools/browser-layout/arrangement.js) combines layout primitives inside `video_grid`. The panel and the grid validate the same closed set of fields before use. `primary` chooses a one-based tile for an `anchor` (left, right, top, bottom or center). `rows` specifies counts for the remaining tiles in input order, or all tiles without an anchor. Center distributes companions between two sides automatically. `weights` gives relative sizes for all tiles, `aspect_ratio` hints at the picture shape, `gap` controls spacing and `cinema` controls the initial presentation. Layout preserves playback order and start times. Audio stays independent unless the user asks it to follow the center. Requests cannot supply CSS or code. Custom tracks accept bounded percentages for positions.

The [layout engine](src/layout/fit.js) works on rectangles without DOM access. It compares weighted row and column cuts, cuts based on aspect ratios, and [MaxRects](src/layout/pack.js) candidates for mixed shapes. For an anchored layout it also tries the exact cut that fits the lead picture and cuts at the minimum width or height of the companions. Scoring balances estimated visible area, empty space within each player and relative size. Weights are preferences, so smaller tiles can end up equal in size when space is tight. It bounds the search by testing balanced bands for groups larger than seven. With no anchor, rows or weights, adaptive grids of one picture shape use equal cells and center any incomplete row. A centered lead is tried between two columns and between two rows, so a tall window gives a landscape lead the full width instead of a narrow strip. The pairs beside a centered lead are only as tall as their pictures and the minimum player need, and stay together at mid-height. The engine wraps or scrolls when players would otherwise be too small. A full-width lead in the scroll fallback uses at most 80% of the viewport, subject to the minimum player height. Extra rows beside a lead can scroll without stretching it. [Video Grid](src/video-grid/layout.js) supplies the available size, estimates 9:16 for Instagram and TikTok and 16:9 for YouTube, and reapplies positions to the same elements on resize and replacement. A stable scrollbar gutter prevents width oscillation. Centered grids reserve the same space on both sides. An embedded video may contain its own black bars. The engine does not inspect or crop it.

For three to twelve videos, a ring uses a centered primary and equally spaced outer players. `orbit_seconds` is the time to advance one position clockwise, `connectors` draws radial lines, `overlap` moves outer players inward by up to half their size, and `layers` lists all tile numbers back to front. Rows and weights are incompatible with a ring. The approval describes motion and layering separately from playback. [Orbit geometry](src/layout/orbit.js) fits a rounded path to the available rectangle. The [renderer](src/video-grid/scene.js) translates existing articles and updates SVG lines behind them. Resizing and player status updates keep the orbit moving. Hiding the tab or opening the replacement editor pauses the clock and preserves its position. Reduced motion starts the orbit paused. Pause orbit and Resume orbit control movement independently of media playback.

#### Composing a scene

Ordinary Chat offers `browser_layout` for windows, grids and simple orbits. The larger [video_scene](tools/video-scene/tool.json) schema is scoped to Video Workspace. When the user picks the skill, the agent can declare the tool before the first model request. Otherwise [the agent](src/panel/agent.js) adds it to the current run after the built-in skill loads. The [model loop](src/panel/engine.js) preserves the tool list if the provider binds it to signed reasoning already in this turn. When a user asks to mix videos, Chat points the model to the built-in `video-workspace` skill and its timed fades. For providers with signed reasoning, that request or an explicit mention of Video Workspace or Video Grid reserves the scene schema before the first reply. This does not load the skill or count as a pick. Page text and routine output cannot reserve the schema. [Dispatch](src/panel/tools.js) checks the enabled built-in skill fingerprint for this turn even when the schema was offered in advance. Hooks never receive the tool.

Both tools use the same [approval description](tools/browser-layout/describe.js), destination rules and one-time channel. The approval includes video labels, every card body and every annotation as plain text. The [schema checker](tools/browser-layout/check.js) reads field types, bounds and enumerations from the matching manifest before approval and again in the grid. [Scene validation](tools/browser-layout/scene.js) handles relationships among groups, tiles and drawings. The renderer converts a simple orbit into one ring track and uses the same timeline as a custom scene. Opening and editing an orbit both use stations easing, which slows the group as each tile approaches the next position. Only rings accept that easing.

A track owns one group of numbered tiles. Together the tracks cover every tile exactly once. The first frame starts at zero, times increase and subsequent frames inherit omitted values. Frames can move a group, change its shape or center, spin and scale tiles, adjust spacing and change opacity. Video count, order and frame identity stay fixed. Explicit stacking uses the same back-to-front numbering as a simple orbit.

- [Shapes](src/layout/shapes.js) map a tile index and phase to its center and dimensions. The grid shape picks the column count that leaves the largest picture and sizes each tile to its own picture shape. To add a shape, extend the schema enum and return a new position function here. No player or clock changes are needed.
- [The timeline](src/layout/timeline.js) compiles groups at the current viewport size. Sampling it in seconds returns geometry for every tile. It interpolates phase before sampling each path so a full turn travels through every position. It interpolates between shapes, then bounds rotated rectangles. Independent tracks may overlap.
- [The clock](src/video-grid/motion.js) pauses on tab hiding, reduced motion or editing. It also waits while the pointer is on a tile's bar, so the buttons there hold still to be pressed. One-shot timelines stop on their last frame and offer replay. A loop restarts at zero and alternate retraces the same path. Time starts at grid opening, independently of Play all.
- [Diagrams](src/video-grid/diagram.js) use fixed SVG primitives behind the players. [Cards](src/video-grid/card.js) are local snapshots of text, bar values or table cells. They are numbered after the videos and share the same geometry without entering the player list. These elements use plain text and cannot execute model markup or fetch resources.
- [Sound](src/video-grid/audio.js) follows the center only with explicit `playback.audio` set to `follow` on one YouTube or TikTok ring track. The center changes at the midpoint of the eased transition. Selecting a different audio source overrides it. Muting persists through transitions.

#### Playback signals

Video Workspace separates playback order from reactions to playback. The existing player adapters check the sender window and origin before reporting a state. No rule can supply a URL, send arbitrary player commands or run code.

- `playback.advance: "ended"` turns Play all into **Play playlist**. Only that button arms [the playlist](src/video-grid/playlist.js). It starts one available player in link order and requires a playing event from that player before its ending can advance the queue. It skips unavailable slots and stops at the end. Pause all, replacement and page exit disarm it. Instagram and X cannot report an ending. Staggered starts and playlists are mutually exclusive. Focus follows the playlist unless the user chooses another source. Mute and manual channel settings persist.
- `arrangement.spotlight` controls the primary video of one ring. [The spotlight](src/video-grid/spotlight.js) responds to the most recent playing event or cycles through playing videos in link order every 2–3600 seconds of active playback. An interval freezes when all players stop. The renderer samples the existing motion clock with a new center, keeping frames, cards and diagrams in place. Timed primary changes cannot compete for the center. Follow center can route sound independently of the playlist.

- `arrangement.signals` binds a playing event, a finish, a title selection or an interval to one or more actions. A finish targets the next available video after the player that ended. Each action has one driver. A center action needs one ring. A highlight outlines the chosen player. A connecting line follows the previous and current targets. [Audio routing](src/video-grid/routing.js) uses an independent gain per player and reuses the fade clock for YouTube crossfades. Master mute, channel levels and manual selection still apply.

Canvas patches can replace or turn off signals and the spotlight. Changing the layout retires its timer. Undo reinstates the previous rule with a fresh clock. The playlist follows link order. Edits never arm it.

#### Editing the open canvas

A grid returns a new, random channel name to the opening panel, separate from the one-time transfer ID. Only the latest grid in that chat is addressable. [The panel](src/panel/canvas.js) keeps the channel in memory and releases it on New chat, opening another grid or receiving the grid’s close notice. Closing a grid refreshes the idle agent’s tools immediately. A busy agent keeps its current tool list until the turn ends. The explainer has no edit channel. Canvas tools cannot target a grid by channel name, tab ID or URL.

The three canvas tools use Video Workspace. On follow-up turns with an open grid, the panel declares the schemas up front for models that bind the tool list to signed reasoning. The enabled built-in still needs to load and match its fingerprint on each turn. Hooks cannot use these tools.

- `canvas_inspect` returns the board size, tile numbers, provider types, bounds, signal rules and YouTube faders. All measurements come from the layout containers.
- `canvas_patch` sends only the requested fields. [The compiler](src/video-grid/patch.js) validates the patch, combines it with the active layout and checks the resulting grid or scene. Shapes replace geometry. Lists replace the corresponding list. An unchanged layout, fader override or source does not need approval or add an undo entry. Only an explicit media edit can load new players. A patch cannot start playback or change the master volume.
- `canvas_undo` restores the previous composition and any faders or Cinema state changed by that edit. [The grid](src/video-grid/canvas.js) keeps up to 20 edits in memory. Manual replacement in a tile clears pending approval and undo history.

[Media edits](src/video-grid/media.js) refer to original video numbers. Add appends, replace keeps a channel and remove closes a slot. Retained cards, drawing endpoints and channels follow surviving slots. Explicit new layout fields refer to the final order. The grid validates each new direct link with the same parser used when opening, returns the canonical destinations to the panel for the existing tool approval, then updates the tab-scoped YouTube identity rule before loading any iframe. Undo uses the same approval path for restored destinations. The model receives geometry and provider names, never the private source list.

[Tile reconciliation](src/video-grid/tiles.js) removes outgoing frames and inserts new ones around the retained frames without detaching them. Removed players lose playback state. Restored links reopen paused. A media edit disarms the playlist and cancels pending stagger timers. Source changes preserve the timed mixer channel for each surviving video. A shape or track list can be supplied to redistribute videos across multiple groups.

#### Arranging by hand

**Arrange** in the grid’s title row opens [a panel](src/video-grid/stage.js) of nine layouts, Undo and, when the scene moves, a time slider with a speed choice. A star in each tile’s footer features that video. While the audio menu names one video, the sound moves to the featured one. Mix audio, Follow center and Mute all are left as set. These are the person’s own clicks in the grid tab, so they show no approval and send nothing to Chat or the model. Each one is an ordinary canvas patch from [the preset list](src/layout/presets.js), checked by the same compiler as `canvas_patch`. A layout the compiler would refuse, such as a ring of two videos, is a disabled button whose tooltip gives the reason. The panel and Chat share one composition and one undo history. A hand edit cancels a proposal waiting for approval in Chat, because it described a layout that is gone. `canvas_inspect` reports whatever is on screen.

A preset keeps the featured video where the new layout has a lead, along with spacing, cards and drawings. Players are never reloaded. They glide to their new places over a third of a second unless reduced motion is on, and a measurement taken meanwhile reports where they come to rest. [The slider](src/video-grid/transport.js) is a view of the motion clock. It covers one pass of the scene with a tick at each keyframe and each stop of an orbit. Scrubbing and speed move tiles only. They send no command to a player. Cinema keeps the toolbar in place while the panel is open.

A request to keep the current Cinema setting adds nothing to the preview or undo history. For edits and undo the grid holds the proposed change and returns a preview and single-use ticket. Chat submits the ticket through the existing tool approval flow. A second proposal, manual changes to audio selection, mute, faders or Cinema invalidates that preview. Committing a layout retires the old observer and motion clock, then positions the original player elements. Visual motion restarts with the new layout. Playback, stagger timers and timed audio continue independently.

#### Audio mixer

Both grid tools accept `playback.volumes` with `audio: "mix"` for YouTube. Each video or copy gets one integer percentage of the master level, initially 70%. Cards have no channel. Only Video Workspace exposes `video_scene` with `playback.keyframes`. Each target supplies all channel levels and an increasing time in seconds. A timed mix without visual instructions gets a stationary grid. Approval lists the starting levels and each target in video order. Both ends validate the plan.

The [fade clock](src/video-grid/fades.js) interpolates levels linearly from the first playing event. It pauses when playback stops, holds the final levels and resets on Play all after the run ends. Its time is independent of visual motion and individual player seeks. Buffering and background timer throttling can affect timing. The grid sends volume commands to the existing players. It never reads audio samples.

The [mixer](src/video-grid/mixer.js) shares channel state with each tile's fader. A manual adjustment takes over only that channel until Restore fades. Master volume scales the levels without clearing mutes. Solo uses the shared source selector. TikTok has mute and solo in mixed grids and its own volume control. Instagram audio stays manual. A replacement TikTok keeps its channel’s focus and mute settings unless a fade or reduced channel level would be lost. In that case it starts muted. Switching away from YouTube clears the channel’s manual fader override.

[Cinema mode](src/video-grid/cinema.js) is local to the grid tab and starts on for five copies. Switching layouts resizes the existing frames without changing their URLs, playback or audio. During reported playback the shared toolbar checks for inactivity after 2.5 seconds. It stays visible for keyboard focus, mouse hover, active controls and open menus. Touch hover and focus left by a mouse selection do not pin it open. Moving from a tile footer back to its player restarts the footer timer. A separate handle at the top restores it. Tile controls use their own row on hover or keyboard focus and stay available on touch screens. Tiles stay separate by default. Explicit overlap can obscure parts of other tiles.

[Staggered starts](src/video-grid/stagger.js) begin only after Play all. For YouTube and TikTok videos, copies or distinct, `delay_seconds` spaces play commands in video order by 0–60 whole seconds, so a timed scene can start each clip as its turn comes. Play all starts the first controllable player without an error immediately, skipping any unavailable or manual players at the beginning. Its playback event starts the delay timers. Remaining copies keep their relative offsets, including gaps for missing players in the middle. This timing choice does not change the selected audio. Pressing Play all again during that wait retries only the pending player. During a staggered run, Play all resumes unfinished copies without restarting ended copies while others are still playing, buffering or paused. After playback ends, a blocked or unstarted copy does not prevent a fresh stagger. Pause all preserves the remaining gaps, and resuming waits for playback again. Replacing a player cancels its pending start. Leaving the page cancels the sequence. These are start times, with no continuous synchronization. Ads, buffering and browser restrictions can change the actual timing.

The [player adapters](src/video-grid/players.js) construct provider URLs from validated IDs. The grid accepts playback events only from the corresponding iframe window and provider origin. Shared controls send fixed commands to those same origins. A grid can mix YouTube, TikTok, Instagram and X. Play all and the sound controls apply to YouTube and TikTok. TikTok autoplay denial leaves Play available for a deliberate retry; a player still counts as playing only after its playback event. Instagram and X posts use their own controls and are excluded from shared playback and audio. X uses the provider iframe emitted by X Publish, without loading its widget script in the extension. A post URL does not prove that a video exists or can play. If X cannot display the post, its tile still links to Open in X. Video discovery uses observed public results, not a global ranking.

The [replacement editor](src/video-grid/replace.js) opens in a tile’s footer on user input. Submitting a direct link authorizes that embed. The editor checks the link with the same provider parser as the original grid and rejects duplicates except for the explicitly repeated source before changing the rule or loading the new player. It disposes of the old player’s timers and listeners and replaces only that tile. Other frames stay mounted as the grid adjusts the column count to the new mix of providers. Instagram links copied from profiles resolve to the same Reel or post as their shorter links. The new link stays out of Chat and saved storage.

[Grid identity](src/video-grid/identity.js) uses `declarativeNetRequestWithHostAccess` to identify Harness203 to YouTube because Chrome omits the extension origin from the Referer header. One session rule per YouTube grid matches only subframe requests initiated by the extension in that tab for the approved YouTube embed IDs. The header contains the app name and extension ID. Replacing a tile updates the rule before loading the new embed. Removing the last YouTube video or leaving the page clears the rule. The worker also handles tab closure.

#### Visual Explainer

The [Visual Explainer skill](skills/visual-explainer/SKILL.md) and Video Workspace use the same per-turn tool registration in [agent.js](src/panel/agent.js). The panel rechecks the packaged skill fingerprint at dispatch. Neither tool is offered to hooks. [The explainer tool](tools/visual-explainer/panel.js) checks E references against individual saved documents and resolves t rows before approval. References to user input and illustrative data are labeled separately. The tool shows the script, chart and source snapshot as plain text. Citing a source grants no site access.

The same one-use Video Grid channel transfers the approved plan. The tab checks the schema and note counts, then dynamically loads the [presentation player](src/explainer/player.js). One monotonic clock drives chapters, captions, chart animation and optional muted local footage. The tab can read the script aloud with an installed local voice. [Recording](src/explainer/record.js) captures a 1600×900 canvas and optional audio file through Web Audio, independently of Chrome's interface and speech output. Media files are chosen directly in the tab and stay there. The page explicitly allows local blob URLs for images and media. Video attachments must decode to a frame with positive dimensions. An audio-only container cannot replace a chapter visual. The paused player repaints when Chrome presents the first video frame, provided the chapter and attachment are still current. Recording requires a button press, stops when the tab is hidden and produces a local WebM link. The [specification](docs/features/visual-explainer.md) describes the limits.

### Skill controls

The [video workspace](skills/video-workspace/SKILL.md) adds shared playback to tiled windows. Video Grid always has its own controls. The build validates a packaged [control layout](skills/video-workspace/assets/controls.json) and includes it in the skill fingerprint. The file is visible in Skills and excluded from model resources. At layout creation, `activeViewControls` in `grants.js` matches the enabled built-in against the exact skill approved and loaded in this turn. Automatic hook runs and imported skills cannot supply controls.

[The renderer](src/panel/control-strip.js) arranges panel-owned buttons and selectors above the composer. Detach moves those same elements to a script-free extension window. Closing it restores the controls. Closing the original panel ends the controller. The skill supplies no code, target IDs or model tools.

The controller uses CSS spring curves for button feedback, docking and folding. Collapsed rows become inert immediately. After the last tab leaves, the panel disconnects the listeners before the strip folds away. A controller window that finishes opening during that exit closes immediately. Reduced motion skips the transitions. Playback and tab actions never wait for animation.

A playback click uses the existing video tool on the main document of each remaining view. [The panel](src/panel/tab.js) checks the approved origin, tab, window and document before dispatch. No player text goes to the model. Sound controls change Chrome tab muting, so a player muted by its site can stay silent.

### Optional Harness203 Cloud sign-in

The default source build omits [Cloud sign-in](docs/features/extension-sign-in.md).
The Store build selects `https://harness203.dev` in [target.js](src/panel/cloud/target.js).
Google sign-in, token exchange and sync use its `/api/harnesscloud` API. Account links use its
`/account/` page. Only the Store assigns the production extension ID. The service must allow
the exact return URL from Chrome Identity for that ID.
The [local and staging builds](DEVELOPMENT.md#load-a-build-into-chrome) share a fixed development
ID and use Google sign-in on staging. Only local exposes loopback fixtures. Use separate profiles.
Cloud tests use temporary directories and intercept service requests.
Packaging builds in an empty directory under `dist/` and checks that directory before
creating the ZIP. The unpacked extension stays in place. Trial archives have a separate name.
Restoring a saved session preserves the current view, including an open Account tab.
Only a new interactive sign-in closes Account. A beta label requires the service's explicit beta flag.
Cloud builds put Account alongside model setup after Terms. The workspace preview uses
fixed samples in the panel. Chat requires a model. A prompt-free second Google
check can connect the other client in the same profile within a minute. The
server verifies the identity independently and does not share a client bearer.
Cloud account links request this sign-in flow and preserve the requested section.
The extension passes no email, keys or session data in the link.
With file sync enabled, /snap sends a snap even though it also saves a PNG to Downloads.
When a model arrives through sync, an untouched first-connect form gives way
to Chat. A provider draft stays open. A trial or subscription deadline stops
new saves. A partial connection list never replaces local settings. An expired
upload leaves its file available for download at sign-out. Local Chat stays usable.

After sign-in, the panel sends eligible work to its configured service. A Web Lock allows one Google window across all panels. The saved session keeps the email so the header shows the account while the service is unreachable; the panel retries by itself and asks for Google again only when the service refuses the session. Failed renewals retry after one minute, doubling up to fifteen minutes, bounded by the original expiry.

What syncs has five parts (four by owner decision, 2026-12-27; snaps and files added with the owner's approval on 2026-12-28), and no other switches:

| Part | When it syncs |
|---|---|
| Workspace: chats with their tables and sources, saved documents, memory notes, skills and routines | As one unit, while signed in. **Stop syncing** keeps one chat on this device. |
| Model keys and tool servers | Only if the account turned it on, on its Cloud account page. Off by default, because the service holds the keys needed to decrypt them. |
| Runs (history and traces) | Only if the account agreed to it, described below. |
| Snaps and files harness203 saves | Only if the account turned it on, in the Account tab or on its Cloud account page. Off by default, described below. |
| This browser | **Pause sync on this browser**, in the Account tab, stops all of the above here. |

Model keys and tool servers: every sync asks `GET /v1/sync-settings`, and only a clear `connections: true`
counts. Otherwise [`connections.js`](src/panel/cloud/connections.js) does not run its exchange at all, because
it would read a partial answer as "removed in the account" and delete working keys here. Turning it off
removes nothing on either side. A request that fails, a 404 included, is not an answer: keys are
not synced in that round and it is tried again. If the choice changes after the question, the service refuses with `connections_sync_off`, which is treated as
off, not as an error. ChatGPT credentials, OAuth tool connections and grants always stay local.

The pause ([`pause.js`](src/panel/cloud/pause.js)) is saved in extension storage beside the session, for the
whole browser profile, and every open panel follows that value as it changes. Every round starts in `syncNow` in
`ui-sync.js`, which does nothing while paused, whether the leading panel, another panel's request or the
five-second fallback called it. A round already under way stops before its next request. Work waits in the
queue and goes up when the pause ends. A run started while paused is not stamped, so it is never uploaded.
Signing in and out, session renewal and the device list still work. Signing out lifts the pause; a session
that merely ends does not. A paused browser learns that its access was revoked only when a panel opens or
the session is renewed (daily), not at the next sync.

Chats begun before the account reconnects stay on this device until the user chooses **Save chat**.
The panel binds new chats and notes to their original
account and excludes raw history and traces from Google sync, including older queued uploads.
The one exception is an account that has agreed, on its Cloud account page, to save its runs. The panel
asks the service for that agreement on every sync and treats anything but a clear yes as a no. A run is
stamped with the account and sign-in when it starts, and is uploaded only if it was stamped for this account
in this sign-in after the agreement began; nothing older is picked up. A queued upload is dropped before
sending if the sign-in or the agreement has changed since. Full run details (tool input and output, model
words, questions asked) need a second agreement and pass the same redaction. The service refuses both
without the agreement. Uploads are also off for the whole service unless it sets `ACTIVITY_UPLOAD`.
Each uploaded trace names the history entry of the same run, so the account never has to guess which
question a trace belongs to. Each also carries the run’s token counts, summed over its model replies, and the
model service’s host name, so the account can total tokens per day and per model. These are numbers and a host
name: the per-reply counts, like every other detail, go up only with the second agreement.
For a model of Anthropic, OpenAI or Google at its own address, the trace also carries Pi’s list price per million
tokens (`listPrice` in `engine.js`), so the account can show an estimated cost. Any other model carries none.

Snaps and files: a snap is a picture `look` took; a file is one the extension put in Downloads (`save_images`,
`save_screenshot` and `/snap`, a table's CSV from the card or its window, a SKILL.md, a routine). Whatever makes one hands it to
[`saved-file.js`](src/panel/saved-file.js) after it succeeded, which returns at once and never throws, so the
person's action neither waits nor fails. Tools get this as `saved` in the sdk. `ui-files.js` keeps it only if
the account's last answer to `GET /v1/file-consent` was a clear yes, the browser is not paused, and the chat
is one that syncs; anything else is never picked up later. It waits in an IndexedDB queue of its own
([`file-queue.js`](src/panel/cloud/file-queue.js), at most 100 files or 64 MB), until the run ends so the
account can tell which chat it belongs to, and is sent beside the sync round, never inside it. Failed sends
back off from 30 seconds to an hour and stop after three days. Page addresses lose their query and text files
pass the same redaction as chats. CSV redaction works one cell at a time to preserve neighboring columns.
An older consent reply cannot remove files queued under a newer agreement. The account menu shows the
waiting file count separately from workspace sync. Sign-out lists waiting downloads
and rechecks the queue under the same lock that guards new files before discarding them. Pictures are sent as
they are. Exports of history and traces, and downloads of what the account already holds, are not sent.

One panel syncs for each account in a browser profile. The panels share one saved queue, so the panel
holding a Web Lock ([`coordinator.js`](src/panel/cloud/coordinator.js)) leads: it alone runs the
30-second timer and talks to the service. The others ask it to sync and are told the outcome, and when it
closes the next panel takes over. A panel that hears nothing from the leader for five seconds syncs once
by itself. A round skips runs the cache already accounts for before reading or cleaning their text.
The cache is still one stored value for each account, read whole.

The panel's Cloud code is joined in [`cloud/ui.js`](src/panel/cloud/ui.js) from one file per job:
`ui-auth.js` (signing in and staying signed in), `ui-account.js` (signing out, devices), `ui-sync.js`
(when to sync and what is said about it), `ui-chat.js` (saving the open chat), `ui-files.js` (snaps and files) and `ui-saved.js` (the Saved
work section, its dialogs and messages).

The Harness203 Cloud backend and architecture are maintained in [`harness203-website` → `cloud/ARCHITECTURE.md`](https://github.com/mathaix/harness203-website/blob/devin/1798230489-harness-cloud-local/cloud/ARCHITECTURE.md).

### Attached tabs

From one pricing page, use **+ Tabs** to attach two others. The model can compare all three plans. It can restyle only the page that owns the chat.

You can attach up to eight other tabs in the same window. The model sees only the source and attached tabs. Attaching allows reads. Actions follow the destination site’s [approval rules](#what-the-user-has-allowed).

<details>
<summary>Which tools can target another tab?</summary>

[`tab.js`](src/panel/tab.js) checks the live tab and its origin against the attachment. [`grants.js`](src/panel/grants.js) limits the optional `tab` argument to these calls.

- **Read** · `read_page`, `read_text`, `search_page`, `page_map`, `find_lists`, `find`, `query`, `extract`
- **Interact** · `click`, `type`, `press_key`, `hover`, `scroll`, `wait`
- **Navigate** · `open_page`, `go_back`

A cross-site click or Back action detaches the tab and withholds the new page’s title and URL. An approved `open_page` can keep the attachment only if it lands on the approved origin. Closing the tab, removing its chip or starting a new chat clears the attachment.

</details>

<a id="matching-the-page"></a>
<a id="the-border-light"></a>
<a id="panel-navigation"></a>
<details>
<summary>Panel navigation and appearance</summary>

- [Navigation](src/panel/views.js) remembers the previous section and scroll position. Back cancels an open editor first. Returning to Chat clears the path.
- Leaving first-time model setup discards the draft and restores the full Settings view.
- [Match the page](src/panel/theme.js) uses parsed colors and a local font. The panel adjusts contrast and never imports a page stylesheet.
- [The border light](src/glow.js) pauses when hidden or when the user requests reduced motion.

</details>

<a id="google-gemini"></a>
## Providers and models

Each saved connection has a model list. When you switch models, the next request sends the conversation to the selected provider. Setup and Settings share [one provider form](src/panel/providers-ui.js).

Chat and Settings share a [model picker](src/panel/model-picker.js). Setup and both pickers show the [newest recognizable release](src/panel/model-releases.js) of each family within each provider. The filter runs before search and keeps distinct sizes, publishers and routing tags. Unrecognized IDs remain available. When several providers are connected, Chat folds lists of nine or more choices under the provider name. Search matches words across the provider name, model ID and display name. OpenRouter’s publisher filter uses the part of the ID before the slash. Filtering runs locally and leaves the saved catalog and active model unchanged.

| Connection | How it works |
|---|---|
| OpenRouter | Sign in with PKCE or paste a key. Auto stays available during catalog outages. |
| Anthropic | A Claude API key connects to the Messages API. |
| OpenAI and compatible servers | The same Chat Completions adapter handles hosted endpoints, Ollama, LM Studio and llama.cpp. |
| [ChatGPT subscription on macOS](docs/local-model-bridge.md#connect-chatgpt-on-macos) | Chrome launches a local companion for sign-in and Keychain access. Pi streams Responses directly from OpenAI using the selected plan. |
| Apple Intelligence | The [Apple adapter](src/panel/apple-model.js) connects to a separate on-device [macOS helper](scripts/bridge/mac/Apple.swift) in the Store build. |
| Gemini Nano | The [Chrome Prompt API adapter](src/panel/chrome-model.js) runs in the browser. Only a setup click can request the model download. |
| Google Gemini | An AI Studio key connects to the native Gemini API. Google Docs and Sheets use separate authorization. |

[`providers.js`](src/panel/providers.js) loads the model list. [`engine.js`](src/panel/engine.js) loads the selected Pi adapter on demand. Adding a provider checks just the selected model, unless **Test connection** already checked it. Both paths send a fixed prompt with one inert tool declaration and no page or chat data. The check never executes a tool. It verifies acceptance of that request. Other models are checked on use. Model servers must use HTTPS except on this computer. Tool servers follow the same rule, including saved connections. Requests that carry a key [refuse redirects](src/panel/destinations.js). [Provider setup →](docs/setup.md#5-connect-a-model)

The Store setup guide uses the per-user ChatGPT source installer. A separate developer test package builds both helpers with distinct receipts. Its ChatGPT callback accepts up to 64 KiB of HTTP headers, verifies the full Host header list and sign-in state, and rejects larger requests with HTTP 431 while keeping the listener available. It offers Apple Intelligence only on Apple silicon with macOS 26 or later. Apple Intelligence uses a separate native host, `com.claramap.harness203.apple`. A setup click requests the existing optional native messaging permission and checks model availability. Each generation starts a fresh on-device session. The helper accepts only status and generation requests from the Store ID. It has no credential or action interface. To fit the smaller context, ordinary chat offers up to six page tools and can omit older turns. The panel validates the selected tool and arguments before normal approval and execution. Neither on-device provider syncs as a connection or falls back to a hosted model on failure.

Gemini Nano is a text provider. Each call builds a fresh Chrome session and destroys it after the response or cancellation. Chrome receives a structured transcript, a shorter chat introduction with the trust rules intact and the available tool descriptions. When space runs low the adapter shortens tool descriptions and discards older complete turns from the outgoing copy. A structured tool request must name a current tool. Pi validates the original arguments and the existing executor handles approvals. A missing model stops the request. Its provider registration stays local, independently of the user’s Cloud chat and tool settings.

[Request compatibility](src/panel/model-compat.js) sits inside the selected provider’s transport. Only a structured HTTP 400 that identifies a supported format change can trigger one corrected POST before streaming. The endpoint, credentials, model, history, tool schemas, local validation and approvals stay the same. A single initial tool group can move to the top level. A sequence of tool changes cannot. Optional settings and token-limit field names are adjusted only when the provider rejects them. No error text is used as an instruction. A stopped stream, network error, authentication failure or quota refusal never starts a format correction. For API-key providers the adapter separately allows up to two transient retries by default before streaming, with cancellable backoff. A retry hint cannot make HTTP 400, 401 or 403 transient. ChatGPT subscription requests keep transient retries off. The panel identifies rejected tools from the body of the final request.

The browser remembers accepted corrections for seven days, up to 64 entries. Each entry contains a format name, expiry and a digest scoped to the local provider ID, endpoint, protocol and model. The cache stays local. Only a rejection of the cached format itself clears the correction. Unrelated bad requests leave the entry intact. New models start with their adapter defaults.

<details>
<summary>Sign-in, model discovery and connection failures</summary>

- **OpenRouter.** [PKCE](src/panel/pkce.js) ties each callback to the sign-in attempt. The panel exchanges the code directly with OpenRouter. Leaving Settings cancels the attempt. A failed reconnect preserves the saved key. A rejected new manual key removes the Auto fallback.
- **ChatGPT subscription.** The Store build offers this provider on macOS. The ChatGPT sign-in button requests the optional `nativeMessaging` permission through `grants.js`. When Chrome grants access but leaves the existing panel without native messaging methods, the panel creates a private, script-free extension frame for that operation. It checks the extension ID and removes the frame when the port closes or the Keychain call settles. The panel keeps progress and failures in view while Chrome asks for permission and connects to the companion. If Chrome refuses a different extension ID, the panel directs the user to the Store version. The Store companion allows the exact installed extension ID and registers separately from the unpacked development host. The [standalone Mac package](scripts/bridge/mac/README.md) registers a system-wide Swift executable for the official Store ID only. Chrome runs it as the current user. It shares the source installer’s Keychain implementation and accepts a single callback on IPv4 loopback. After Chrome grants access, [the panel](src/panel/chatgpt-auth.js) exchanges the code, verifies the signed account identity and loads visible models. Storage keeps a host ID, account and client identifiers, and the model catalog. The panel and the [companion](scripts/bridge/chatgpt.mjs) allow ten minutes for sign-in, including passkey verification. Closing the sign-in window cancels the attempt. The companion stores tokens in macOS Keychain. Panels share a lookup ID and refresh under a Web Lock. Sign-out removes the credentials across tabs. Pi keeps developer messages and omits the reasoning effort so each plan model uses its own default. All ChatGPT subscription models receive explicit non-strict tool definitions so optional arguments stay optional. Local validation and approval still apply. HTTP errors use known error codes and parameter names to select local messages. Tool positions are resolved against the outgoing request, with server tool names kept private. Raw provider error bodies stay out of chat and traces. Losing the selected plan never switches billing to a saved API key.
- **Local servers.** The API address determines the default name and whether to show Ollama restart instructions. Changing the address clears the optional key. The picker never scans ports.
- **Refresh.** The picker keeps the selected model if it remains available. Refreshing or changing the endpoint clears the previous test result and discards late responses.

</details>

<a id="reading-a-page"></a>
<a id="files-and-browser-controls"></a>
<a id="page-edits-and-actions"></a>
## Page tools

A tool is a function the model can call. The panel [describes its arguments](src/panel/tools.js). The [page script](src/content/tools.js) runs DOM operations one at a time.

[Action approvals](#what-an-approval-covers) · [Frames](#frames-and-references) · [Tables](#extracting-lists) · [Diagnostics](#real-input-and-diagnostics)

| Task | Approval |
|---|---|
| Read text or find a control | No extra prompt for `read_text`, `find` or `search_page` on a tab in scope. |
| Save a screenshot | `/snap` saves the visible part of the tab as a PNG in Downloads, with no model call and no question. With something selected, it saves only that part, as **Snap** in the question box does. The model’s `save_screenshot` tool does the same after asking, and gets the file name, not the picture. |
| Read a chart | `look` sends the visible part of the source tab to a vision model without a separate prompt. `/look` with something selected sends only that part. |
| Edit the page | `edit`, `insert_html` and `insert_css` ask before loading resources from another origin. |
| Click or type | `click`, `type` and `press_key` ask by default. Suspected purchases, sends and deletions also ask in Auto. Full access covers them. A saved hook asks nothing and is refused links, forms and frames that lead off its sites. |
| Save images, upload files or click by coordinates | Ask by default. Auto covers saving and ordinary clicks. Full access covers all three. The user always chooses files in Chrome’s file picker. |
| Share diagnostics | `read_console`, `read_network` and `read_security` ask every time, except in Full access. They are available only while watching the tab, and never to a hook. |

### The page index

[`pageindex.js`](src/content/pageindex.js) builds a fresh index of visible text, headings and controls for each read. The index stays in the tab. The model receives the requested entries. Chat suggests extracting products, job listings or stories using the detected count. Other lists get a fixed example that asks for six YouTube time-lapses in one Video Grid tab. “What can Harness203 do?” asks the model for examples suited to the page, including a side-by-side view.

By default, `read_text` omits skip links without splitting headings, list items or sentences. Use `all: true` to keep the link text in place. Full-page search includes it by default. A read rooted at a non-heading indexes just that subtree; a heading root still reads through the next heading at the same or a higher level.

### Frames and references

An element reference such as `e12` lasts until the document reloads. The script traverses open shadow roots and same-origin frames directly. It injects a script into eligible cross-origin frames on demand. A reference such as `f42:e12` identifies both the frame and the element. The frame’s own site determines trust.

Real input uses the frame’s scaled content box, not its outer border, and rechecks the dispatch point after moving the pointer. For frames Chromium runs in separate processes, the debugger reads their frame trees through child sessions and verifies each frame owner in its parent. Clicks and the focus clicks for typing or file uploads stop if the frame cannot be resolved unambiguously or the point hits a different or unreadable frame. A coordinate-only click cannot act inside an unreadable frame; Chat can target a control inside a reachable frame through that frame’s own approval rules. Turning off ordinary approval questions does not by itself grant that frame.

### Selecting an area

The picker highlights one page item under the pointer. A click selects that item without activating the underlying page control. The optional drag gesture picks up to 40 elements at least 60% inside the rectangle, falling back to the element at its center. A drag along one line takes each item it passes over. A click takes the paragraph or control under the pointer. A link or a few words take the line or small block they belong to, except in a menu. **Less** and **More** step through the blocks around that point and capture the selection again. While the question box is open the rest of the page is dimmed, and the box covers the selection only when it fills the window. It takes a whole table only when the table has headings or a caption, and a whole product only when it is a small card. The picker captures the label, text and up to 12 element outlines with references on release. Scrolling before Send cannot change that snapshot. Selecting an image gives the model its page description. A later `look` still captures the full visible viewport.

Translate, Summarize and Explain prepare editable questions for text selections. They run locally until the user sends the question. Add to chat attaches the selection. Sending from the page preserves an unsent question or skill draft in the panel.

<details>
<summary>How the extension distinguishes its controls from page content</summary>

[`dom.js`](src/content/dom.js) recognizes its own host by object identity. A page can copy its tag or class without gaining the same treatment. The selection box lives in a closed shadow root. If the page removes the host, the script clears it and cancels the selection.

The panel supplies enabled skill names to the picker. A selection sends `areaSelect:done` to the source panel. Choosing a skill authorizes that skill once for the turn.

</details>

### Real input and diagnostics

Two features share [Chrome DevTools Protocol access](src/panel/cdp.js). Both are off by default.

- **Real mouse and keyboard** applies per site. The panel checks that the target is unobstructed before sending input. This also enables coordinate clicks and the native file picker.
- **[Watching a tab](src/panel/watch.js)** starts with `/watch`. It records redacted console messages and network metadata, plus security headers and cookie names and protections, never cookie values. [`read_security`](tools/security/panel.js) runs fixed checks on those, on the page’s forms, hidden fields and links, and on the scripts Chrome already loaded. For the site’s own scripts it sends a rule and line numbers, never the code. Other scripts are used only to recognise a library and look up its version in a [bundled list](src/panel/library-flaws.json), which needs no request. Stop, closing the panel or leaving the site ends the watch.

The security report is read-only. The dispatcher checks the current turn at each call. Only the security skill and its references, the approved report read and the local results table are available. The skill cannot run as an automatic hook. The Watch buffer for security checks stores selected header facts, redacted paths and relevant parameter names. It omits query values, fragments and reporting endpoints. The report uses the top frame and its current document loader. A missing recording requires a reload. The read checks the original Watch session before and after each debugger command and discards the result if the document changes. It never attaches the debugger.

### Sanitizing edits

[`edits.js`](src/content/edits.js) sanitizes model HTML before inserting it. Its nodes join the page’s document only after the check for external loads, because Chrome fetches a picture as soon as they do, shown or not. [`loads.js`](src/content/loads.js) checks HTML and CSS for external resources. Only the panel can authorize the named origins.

The worker and content script share a [CSS resource check](src/content/css-resources.js) built on `@csstools/css-tokenizer`. It reads source tokens before Chrome can discard rules such as imports. For attributes, the CSS check covers inline styles and SVG presentation attributes that can reference resources. Each step of an SVG animation is checked separately, both as CSS and as a plain address. The content script also checks rules and declarations Chrome parsed off the page. Within an image set, every quoted string at any depth is checked as a potential address. Literal resource functions have a dedicated reader. Only reviewed gradient, color and type functions can be nested. The check rejects other functions before applying the style, including functions defined by the page. Automatic styles reject resource addresses even on the current site.

For a visit hook covering loads and path changes, the [editor](src/panel/hook-editor.js) recognizes a self-contained CSS theme in a backtick or tilde fence, or a tested script consisting solely of one fixed stylesheet. For a skill containing prose, the builder can reference the sheet during a test. The runner expands that reference before validation and execution. A multi-step script, a final model instruction or delivery keeps the regular runner. The [converter](src/panel/skill-style.js) recognizes the [bundled photo filter](src/pixel-filter.js) and replaces the main-container marker with a CSS selector. The content script installs its own SVG with a fresh ID and journals it with the stylesheet. No HTML from the skill is persisted as a style.

A local theme stays in its original skill hook. Saving binds the exact CSS, site, path, trigger and source to a revision with no tool grants. The worker rechecks the active skill and grant before returning the matching sheet through the saved-style path. The panel skips these hooks, so a style never falls back to the model. A paused or changed rule, disabled skill or changed skill removes the sheet from open pages. Existing rules retain their original execution mode until explicitly saved.

### Undo and peek

**Hold to see original** temporarily reverses the page’s edit journal. **Undo changes** reverses it and clears the journal. Neither reverses a form submission.

### Skill hooks

[Hooks](src/panel/skill-hooks-ui.js) lists saved rules for the site on screen, then other sites. Its [editor](src/panel/hook-editor.js) makes a site-wide rule from an event and a prompt or skill without a model. The Chat command `/hook` followed by a request uses [one isolated model turn](src/panel/hook-chat.js) and opens the same editor filled in. A section or a skill button starts there. Its only tool is [draft_hook](tools/draft-hook/tool.json). It sees the request, current site origin, enabled skill names and eligibility flags. [The compiler](src/panel/hook-plan.js) accepts an exact web origin, a section, a supported event and an action. A user may name another site. The panel checks the starting tab and document again before saving a draft prepared on a web page.

Version 2 skill rules separate the trigger from the action. [Grants](src/panel/grants.js) binds the trigger, scope, action, source and every target skill to the approved revision. Only `run` binds a model. A `run` rule names one skill or carries its own instructions, which the compiler drafts from the request and the user can edit. The binding and the revision fingerprint cover their name and text. They run with the same tools and never count as a completed skill. A rule can instead name one tool from `calls`, such as Snap, which runs with no model. The editor saves version 2 and still reads version 1. The load checkbox maps to `both` when checked and `page:load` otherwise. A navigation-only rule stays `page:navigate`. Turning an unchanged rule back on saves it again through the same grant. If its skill or model changed, the editor opens instead. The panel validates both formats locally. A `suggest` rule fills the composer on selection. Sending uses ordinary chat and approvals. A `style` proposal goes through the existing CSS grant.

For `skill:complete`, Chat captures actual skill loads before clearing turn permissions. A successful final response with no failed steps produces a completion for each loaded skill. An automatic run can recover from a failed read by preparing a valid send and finishing successfully. Follow-ups recheck the exact document, source fingerprint and destination grant. The queue tracks every skill already run, including the starting skill. No answer or transcript is passed along. Follow-up shortcuts expire on a new turn, a new chat or navigation.

1. **Enable.** [The editor](src/panel/hook-editor.js) shows the event, site, path, instructions and model. [Grants](src/panel/grants.js) binds them to a saved revision under `skillHooks`. Saving starts no model call. If the skill or model changes while the editor is open, the draft stays, the editor shows what changed and only a save after that counts. An edit leaves a hook that is off turned off. It is refused if it widens the scope or turns a button into an automatic run. **Test on this page** goes through the same [runner](src/panel/hook-run.js) as step 3 with an unsaved rule. Its styles carry the test’s run ID and are removed from the page’s journal when the test does not finish, the rule changes or the person leaves the editor.

   Testing a typed prompt or a named page skill without delivery can build a replay script. A named script is bound to the tested skill, model, event, site, path and added instructions. Editing any of them requires review. Live visits cannot rewrite the script. The [builder prompt](src/panel/hook-prompt.js) explains the extension, how pages behave and how a script runs. The model gets 40 replies, [ask_user](tools/ask-user/tool.json) for questions the editor shows, and [run_script](tools/run-script/tool.json) to try a script for real and debug it. A script is data: a goal, up to 20 calls to the built-in tools, rows to show and an optional last instruction for the model. No model-written code is evaluated. `checkScript` in [hook-plan.js](src/panel/hook-plan.js) refuses references that end with the visit. The last script that ran to its end is shown under **How it does this**, saved with the rule as text and covered by its fingerprint. **What should change?** starts another test that is told what happened before. Changing the prompt drops the script.
2. **Match.** The manifest saves only the opening path in the isolated world at [document start](static/document-start.js). At idle, [document-load.js](static/document-load.js) hands it to the top document’s watcher. If the page already rewrote its path, a single navigation event carries both paths. A lazy injection runs only `content.js`, so attaching the panel can refresh CSS without emitting a load. A prerender waits for activation. A trusted persisted `pageshow` counts as a load. A same-document path change counts as navigation. The [panel pinned to that tab](src/panel/skill-hooks.js) waits for 750 ms of quiet and for any cancelled run to settle. It checks the live URL, document ID, event and grant. For a load followed by immediate path changes, a load rule must cover both the original and final paths. The latest visit wins. An active chat or recording takes priority.
3. **Run.** [One count of starts](src/panel/hook-activity.js), shared by all panels under a lock, allows five per minute. A fresh Pi agent receives the selected skill body, the [built-in tools](src/panel/agent.js) and any explicitly approved delivery capability. [Grants](src/panel/grants.js) answers each approval for the run, because saving the hook was the yes. Two things nobody agreed to are refused, never asked: leaving the hook’s sites, and adding anything to a page that loads from another website. Its sites are the one it was made on and any the user names in the prompt or extra instructions, with or without `www`. A site named only inside a skill’s own text does not count. The page script reports where a click or Enter would lead (`leads`), so an outside link, form or embedded frame is refused before the click. A site written after a word such as “never” or “except” in the same clause is not named, nor are others listed straight after it, and neither is a file name such as `summary.md`. An embedded frame counts as another site when its document cannot be read, whatever address it started with. A real click is also refused when what it would land on is such a frame, even inside the box it was aimed at. A page can still move the tab by script. The runner checks the address before and after every step, reads nothing there, and offers only the way back. The yes covers named, frozen tool lists that are saved with the hook and part of its fingerprint: `automation-v2`, and `delivery-v1` with a destination. The model, the script and a repair all work from that one filtered list. Hooks saved before version 3 keep `read-v1`: reading and restyling only. Opening and saving a hook gives it the current lists, and the editor shows them under **What this hook can do**. A tool added later joins no list, and a unit check fails, until someone adds a new version. Clicks still bind to the control that was looked at. A hook cannot read a table made before its run, by Chat or by another hook. Each call targets the run’s current document. That document changes only when one of the hook’s own actions moves the tab: a page change during such an action or 1.5 seconds after it belongs to the hook, and starts no other page hook. Any other new document or path ends the run. A query or fragment the site changes by itself does not. `insert_css` cannot load resources. A run cannot use attached tabs, conversation history or memory, or invoke other skills or servers. The existing chat renderer and traces show results. Hook reads bypass chat evidence storage. A read returns at most 6,000 characters and can use the page’s own continuation offset. The original conversation and unsent draft stay intact. CSS ownership uses panel-supplied hook and run IDs in the isolated edit journal. A valid new sheet replaces only that hook’s previous runs, preserving same-run sheets and unrelated edits. The outcome is kept under `hookRuns`: time, a random run ID that ties it to its answer in Chat, outcome, a fixed reason, requests, tokens and seconds, at most ten for each hook. It never holds an address, a title or page text. Deleting the hook deletes it.
   A hook with a script runs its steps directly in [hook-script.js](src/panel/hook-script.js), through the same tools and checks. Each step first waits up to eight seconds for its selector. If nothing is left to judge, no model is called. On a schedule, the result is news when its fingerprint, taken over the whole answer, differs from the last one. The message kept with it is cut to 300 characters. The rows are kept beside it, up to 200 rows or 20,000 characters, for Hooks to show as a table. If a step fails, the model does the job for that run from the goal, activity says so, and the saved script stays as it was. A run never gets `ask_user` or `run_script`.
4. **Stop.** Closing the panel ends the run. A running hook has **Stop** beside it in Hooks. For a scheduled check it closes the runner tab, and the worker records the stop. Stop cancels the current request and ends the visit’s queue. A failed or incomplete skill emits no completion event. Independent rules remain eligible, including queued follow-ups from earlier successes. For each visit, the panel skips added, changed or deleted rules, including edits from other tabs. Revoking a running rule aborts just that run. Changes to the skill catalog or model configuration cancel the visit. Each panel limits automatic starts to five per minute and each run to 20 model replies, or 40 when a test works out a typed prompt. Tools in the last reply run before the limit is checked, so a final report still counts.

**Schedules.** The worker keeps one [alarm](src/panel/schedule.js) for each scheduled hook that is on, named after the hook and its fingerprint, and sets them again after an edit, an update or a restart. If there is no regular, non-incognito window, the worker records a skipped check and keeps one pending alarm name per hook in `hookWaiting`. The next regular window resumes the pending checks under the same lock as alarm delivery. Disabling, deleting or editing a hook invalidates its pending alarm.

The worker opens `panel.html?hook=<id>&revision=<fingerprint>` in a background tab because the model loop needs a page that Chrome does not stop. The runner checks the revision again after waiting its turn. [That page](src/panel/scheduled-run.js) runs one hook at a time across tabs. It checks the grant and takes a place in the shared limit before it opens the saved address, then checks that the page is still on the approved site. The run has the built-in tools and [report_result](tools/report-result/tool.json), plus delivery if approved. It stops on the report. It stops after four minutes, when the hook, skill or model changes, or when the person closes the page. The [tab tracker](src/panel/scheduled-tabs.js) keeps hook, revision, run and tab identifiers in session storage. The worker opens the saved address only for the associated runner and serializes opening and cleanup under a per-tab lock. The message supplies no address or tab ID. If the runner tab closes, the worker records the stop and closes the background page. Both cleanup paths leave active and pinned pages open, and any page the person brought to the front, which the runner notes in session storage. Bringing a page forward for a picture does not count. Once a page is taken over, another document or address in it ends the check, unless the hook’s own step caused it. If the person goes to another page in the runner’s own tab, the check stops and that tab stays open. A page that answers with an HTTP error other than 404 fails the check before any model is asked. The run ID prevents a second activity record if the runner already saved its result. Results are kept with the hook’s activity. Up to five results with the same binding are given to the next run or a test on the same page as labelled, tamed text. One of the ten activity slots and one of the five comparison slots keep the latest confirmed send for that binding. Clearing activity or changing the binding starts a fresh comparison.

The toolbar counts unread results. A pause alerts once even if the previous check stopped by request or because its configuration changed. A hook’s visible news line acknowledges the unread run IDs for that hook from the rendered list. The list must be visible in an active tab of the focused window. Opening the editor, collapsing a section or switching tabs leaves hidden news unread. Results that arrive after the list was drawn keep their badge.

**Automatic delivery.** A skill requests `send_data` in `allowed-tools`. Only the editor can supply the destination ID. [Grants](src/panel/grants.js) binds the selected destination, address, headers, format and tool definition to the reviewed hook. Existing grants without a destination continue without delivery. A [tool call](tools/send-data/panel.js) prepares one object in memory. The [delivery code](src/panel/hook-delivery.js) checks the document and revalidates the grant against storage, then hands the prepared body to the worker. The [journal](src/panel/hook-delivery-journal.js) there checks the saved hook, its delivery capability and the destination’s fingerprint again, writes the delivery down as pending under `hookDeliveries`, and makes a single POST without cookies or redirects. Closing the panel or pressing Stop does not cut it short, and the worker corrects the activity entry with how it ended. Each delivery is pending, sent, failed or unknown. A worker that starts and finds one pending marks it unknown, because only the worker sends. While a delivery is unknown, the same data to the same destination is held back, however many others went out since. At 100 unanswered ones nothing more goes out. In Activity, also after it is cleared, the person can say it did not arrive, and the next run may send it under the same ID, or that it arrived, and the same data later is a new delivery. That ID goes in an `Idempotency-Key` header, so a destination that supports it can reject a copy. The journal keeps the last 20 answered entries for each hook and every unanswered one, with a fingerprint of the data, never the data. The fingerprint includes the destination’s headers. Without a secret header, someone who can read the profile could test guesses of a short value against it. Without a connection nothing is sent and nothing is held. The model receives neither the configured address nor the response. A test requires a separate click on **Send this once** to post the exact preview. Hook activity stores the outcome, including unconfirmed delivery, without the payload. A failed read followed by a valid report without a send counts as a skip. A failed preparation without a valid payload counts as a delivery failure. Changes to a different destination leave the running hook and its queue alone. A change to the selected destination stops only the affected hook.

[Try the summary example →](docs/guide.md#run-a-skill-automatically) · [Develop and test a hook](docs/hooks.md)

### Saved styles

1. **Review.** **Keep on this site** in Chat opens [the style editor](src/panel/styles-ui.js) with the original `insert_css` entries from the top document’s isolated journal. The page can rewrite style nodes, so the editor never reads them back. **Save and apply** checks the document and URL before saving the chosen site or section. A `/hook` request that compiles to CSS opens the same editor and leaves temporary sheets alone. The isolated journal identifies contributing automatic hooks by revision. The editor defaults to the narrowest contributing path. Each time the scope changes it selects only the automatic hooks with that exact scope to turn off. The user can override each choice before saving. The panel rechecks the CSS and source revisions. Both hook editors share one lock in `grants.js` so the new style and selected disabled revisions are written in one storage update. If a selected hook has changed, neither list is saved.
2. **Match.** On load or a path change, the [page script](src/content/style-hooks.js) requests styles from the worker. A prerendered page waits for activation. The worker checks Chrome’s sender, top frame, origin and live tab URL. If Chrome still reports the previous path, it checks again after 30, 120 and 350 ms, then returns an unconfirmed result if the paths still disagree. The page keeps matching styles in place and retries once after a second. Each match includes its CSS, path and revision hash. A path matches itself and descendants at a slash boundary. If the site rebuilds its head, the page puts missing styles back, at most five times for each path. Chat styles return too. A site that keeps removing them wins, and the panel stops reporting the style as applied.
3. **Apply.** While waiting, the page removes styles that no longer match and leaves matching styles in place. It checks incoming CSS again before adding it to the undo journal. A path change or Undo invalidates pending replies. Undo lasts until a different path or reload. Query and fragment changes preserve it. Storage changes refresh open tabs on affected sites.

The page can appear briefly before the style takes effect at `document_idle`. No model, open panel or extra Chrome permission is required.

<a id="table-tools"></a>
### Extracting lists

`find_lists` ranks repeated groups by how much text their rows contain. It returns up to 12 lists. A table row can itself look like a list of cells, so the script waits until ranking to build individual selector paths. It checks combined selectors earlier when deciding whether to merge groups.

The model specifies row and column selectors. The page script copies the matching values directly into the table. The panel gets the full table. The model gets a count and the first three rows.

For `img@src`, the extractor prefers a regular image URL. When it finds a placeholder such as `spacer.gif`, it checks lazy-loading attributes first, then picks the largest usable width or pixel density from the source set. Inline data URLs stay out of the table.

<details>
<summary>Scrolling, table limits and follow-up calls</summary>

With scrolling enabled, the script collects distinct rows and restores the scroll position. It stops at the requested limit (2,000 rows by default, 10,000 maximum) or after 45 seconds.

- `read_table` returns 50 rows by default, up to 200 per call.
- `extract` with `append_to` aligns columns by name and updates the original card. Each earlier row can match one incoming row by its original values, even after `add_columns` edits it. The model gets the counts and up to three new rows.
- `add_columns` updates the panel’s copy. Each new cell is capped at 500 characters.
- `make_table` builds a table from model results, up to 200 rows and 30 columns.

The chat card previews four rows and up to three columns. User pins take priority, then the active skill’s column hints, then the model’s. The [local fallback](src/panel/table-view.js) fills remaining spaces. The original table and row indexes stay intact.

**View table** opens [a packaged extension window](src/panel/table-page.js). A fresh, randomly named BroadcastChannel on the extension origin carries the table and updates from its card, and column choices back. The window renders 50 rows at a time. The table lives in memory and the card disconnects its window on replacement, New chat or panel close.

Copy and CSV guard against spreadsheet formulas. In the table window they export all matching rows in view order. In chat, **Copy**, **CSV** and **Send** use the full table, including added rows and columns. [Extraction details →](DEVELOPMENT.md#extracting-lists)

</details>

## Core and tools

- **Teach a task** with a [skill](#agent-skills) that uses existing tools.
- **Connect a service** by adding a compatible [MCP server](#tool-servers) over HTTP.
- **Run new code in Chrome** by adding a [JavaScript tool](tools/README.md) and rebuilding the extension.

The [build](build.mjs) reads each tool’s `tool.json` and bundles its page or panel code. The tool can declare when it applies. For example, the [video tool](tools/video/) appears only on pages with video.

## Agent skills

A skill starts with [`SKILL.md`](docs/skills.md). The model sees the name and description first. When it calls `use_skill`, the panel checks required servers and asks for approval unless an existing grant applies.

**Use in chat** prepares a [skill draft](src/panel/skill-draft.js) in panel memory. Choosing a skill or adding an example makes no model or server call. Send checks that the enabled skill and connected accounts still match the selection, then uses the same one-turn approval as an explicit skill command. Removing the chip keeps the text. A slash command missing a required connection opens Skills with the request text preserved.

An approved skill can use its declared servers for that turn, except a copy imported from shared work, which keeps local server approvals separate. It cannot approve a click, install code or override a safety rule.

**History → Share skill or routine** in the local prototype previews one text-only definition. Only its name, description, instructions or steps and server aliases transfer. No recorded selectors, parameter defaults, schedules, trust, packaged files or live connections are included. Review compares local and shared text and resolves aliases locally. Import creates a separate, disabled skill with a new approval fingerprint or a manual routine with no recorded origins. Publishing a new revision and deleting the shared definition never modify an installed copy.

<details>
<summary>What ships in a skill package?</summary>

- **Instructions.** [The parser](src/panel/skill-file.js) reads YAML and Markdown. Skill Builder and the build use strict YAML. File imports also accept older headers.
- **Files.** Built-in skills can supply references and assets. The panel checks their hashes against the approved package before returning text. Only reviewed JavaScript bundled with the extension can run.
- **Cards.** [The renderer](src/panel/skill-panel.js) binds table columns to a [validated layout](src/panel/panel-spec.js). Imported layouts can describe text fields but cannot supply scripts, HTML, images or actions.

[Package format and limits →](DEVELOPMENT.md#agent-skills)

</details>

<details>
<summary>Example · How Find creators uses Firecrawl and Tavily</summary>

For a Joshua Tree rental, the audience might be weekend travelers from Los Angeles. The [skill](skills/find-creators/SKILL.md) separates the target market from the creator’s location and posting language. It asks the model to search for original posts, then use the format of a strong match to find more candidates. Public posts can show coverage of a place. They cannot establish where followers live.

1. [The queue](src/panel/creator-search.js) runs up to three independent searches at once. The [connection resolver](src/panel/creator-servers.js) checks endpoints and tool names. A turn needs at least one service. Both share ten searches with up to 20 results each. Tavily can extract two batches of eight observed URLs. Firecrawl can scrape four observed URLs individually. A quota or authentication error stops that service. Retries count toward the budget. The skill starts with up to six searches and reserves four for missing profiles, original posts and gaps in the market.
2. [Discovery](skills/find-creators/scripts/discovery.js) gives each result URL a short reference for this turn. The model sees compact, quoted excerpts and can use those references in table cells. After each batch the panel points out other authors in the results using their source numbers. [The results code](skills/find-creators/scripts/creator-results.js) resolves the references, merges leads and updates up to 20 creator cards. A link built from a handle lets you visit the profile. Extraction and export require a link observed during the run.
3. A creator needs a market, a valid sample and two distinct supporting posts to qualify for export. The panel rejects conflicting known authors and treats Instagram profiles that identify themselves as nonprofits as partners. Other classifications and the interpretation of posts depend on the model.
4. [Profile analysis](skills/find-creators/scripts/score-creators.js) prefers the follower count in a matching Instagram profile header when available. Otherwise it uses the model’s reported count. Median views use a complete set of counts for two or three cited posts from the same platform. Neither metric changes the ranking.
5. [Filters and comparison](src/panel/creator-filters.js) run in the panel. They track creators by card key as new batches arrive. The shared renderer applies filters before refreshing photo previews. The export keeps its original columns and all qualifying rows.

[Read the creator cards →](docs/workflows/find-creators.md)

</details>

## Local research in a chat

The [evidence store](src/panel/evidence.js) keeps successful text reads from the page and results from connected tool servers in panel memory. Page snapshots carry the read tool and site. A saved result has an ID such as `E3`. Repeated complete results from the same source reuse their ID. The model gets a short preview, up to 6,000 characters for page or server results and 1,200 for structured server previews. For longer page reads, the preview names the saved ID and omitted character range. Follow the zero-based offsets from `read_evidence` to reach the page’s own continuation hint. The `max_chars` argument controls how much to collect for that read. Page actions, screenshots, approvals and diagnostics stay out of this store.

[Local queries](src/panel/datasets.js) also read the chat’s live tables (`t1`, `t2` and so on). Appending rows and adding columns takes effect on the next call. The panel offers these read tools from the first step, even before there is data, so the same skill can collect and query data in one turn. They are not added partway through: newer Claude models refuse a request whose tools changed since their saved reasoning. When a skill loads with data already in the chat, [the panel](src/panel/agentskills-ui.js) suggests `list_datasets` after the installed instructions. No saved text enters the skill body. Skill Builder teaches generated workflows to name the facts to look up and the conditions that justify another request.

Find creators shows the first leads promptly. Its first batch result reminds the model to check missing facts in saved passages before spending more credits. A similar passage can suggest a lead. Only sources observed during the current run can support verification and export. The model decides whether to request more evidence.

The local tools receive read functions only. They cannot call a server, read another tab or change the data. Results are untrusted text. Excerpts returned to the chat model can appear in traces.

| Tool | What it returns |
|---|---|
| `list_datasets` | IDs and sources, plus row counts and columns for structured data |
| `read_evidence` | A page of text by character offset or live table rows by zero-based row offset |
| `search_evidence` | Ranked passages across E results, within one E result or in a specified table |
| `find_similar` | Passages like an example from an E result, or similar rows in one table |
| `query_data` | Filtered rows (a value requires a filter column), selected columns, numeric sorting within each unit, natural text sorting, counts, sums, averages, minima and maxima with optional grouping |
| `compare_data` | Shared and unmatched nonblank keys by exact text, including duplicate counts and sample row numbers |

[Ranking](src/panel/ranking.js) uses sparse term vectors built on demand. Direct matches come first. A second pass scores shared vocabulary from matching passages and marks indirect matches as related. A query needs some vocabulary in the data. No embedding model or outside search service runs during retrieval. The panel quotes excerpts with their source and position. Search hits never span two creator posts. A lookup never adds a link to the creator skill’s approved sources. The skill’s `S` references last one turn.

The panel holds up to two million characters with no separate result count limit, evicting the least recently saved result first. A result gets up to 256,000 characters shared across up to 20 creator sources or 1,000 complete flat records. MCP arrays of objects can be at the top level or under `rows`, `items`, `results` or `data`. Nested documents stay searchable as text. Table similarity and keyword searches sample up to 1,000 rows, 640 characters per row and 256,000 characters in total. Local aggregations use all retained rows. The tools flag partial coverage. Starting a new chat or closing the panel clears the store and live tables.

## Tool servers

One Model Context Protocol (MCP) server can offer several tools. [The client](src/panel/mcp.js) lists them and gives each a name such as `tavily__tavily_search`. Calls go directly from the panel to the configured server.

Browsing the [app library](src/panel/integrations.js) makes no requests to suggested services. Saved connections can reconnect when the panel starts. [Connect an app →](docs/guide.md#connect-an-app)

<details>
<summary>Authentication, credentials and failed requests</summary>

| Connection | Who handles access |
|---|---|
| Manual key | The panel sends the configured token or headers to the saved endpoint. |
| Hosted OAuth | [The OAuth client](src/panel/mcp-auth.js) checks callback state and uses PKCE. Refreshes are serialized per connection. |
| Firecrawl | Sign-in uses `/v2/mcp-oauth`. Keyless and API key connections use `/v2/mcp`. The panel checks the tool list before saving either manual option. [Connect Firecrawl →](docs/guide.md#connect-firecrawl) |
| Google Docs or Sheets | Chrome manages tokens. A configured build requests the scope for the selected service. |
| Notion | [The direct adapter](src/panel/notion.js) checks the API token before replacing a connection. Appending asks, except in Full access. |

MCP and OAuth POST requests omit cookies and refuse redirects. Failed calls do not replay automatically. Disconnecting removes local access. Revoking a provider grant is a separate step.

</details>

## Routines

A [routine](docs/guide.md#routines-repeating-a-task) replays actions you demonstrated.

- **Record.** [The recorder](src/content/recorder.js) captures clicks, field changes and selections. It replaces recognized private inputs with a placeholder.
- **Review.** The panel turns events into editable steps. One model call suggests a name and clearer wording. The original steps remain available if that call fails.
- **Replay.** [The runner](src/panel/routines-ui.js) uses DOM input, even on sites with real input enabled. Supported steps need no model call. If it cannot match a step, the model can continue with the completed steps as context.

Stop, a declined action or a stale target ends replay without a model handoff.

## What the user has allowed

**Test usage** in the opt-in local build is separate from chat. Only the explicit simulation sends a fixture model name and opaque identifiers to the loopback service. It displays synthetic credit, holds, a shared monthly cap and recent receipts. No chat, personal-provider request or scheduled run uses the simulated wallet or changes provider on failure.

[`grants.js`](src/panel/grants.js) makes every permission decision. An approval applies only to the target and scope it describes.

| Grant | Boundary |
|---|---|
| Automatic skill hook | A SHA-256 fingerprint binds the event, origin, path, action, trigger and target skill content, provider, endpoint, model, enabled state, optional delivery configuration and hook identity. Each run has a separate, restricted tool list. Local themes bind the CSS in place of a model and have an empty tool list. |
| Saved style | A SHA-256 fingerprint covers the ID, name, version, type, events, exact origin, path, CSS and enabled state. Saved CSS cannot include imports or resource addresses. |
| Trusted site | Covers ordinary clicks and typing on that origin. A cross-origin frame uses its own site. |
| Auto | The saved `autoApprove` setting. Covers ordinary clicks and typing, browser searches, and saving pictures and screenshots. |
| Full access | Held in memory for one chat. `workSites` contains the exact origins the user asked about, attached or approved with **Allow with Full access**. Links and forms add only destinations named on the card. Auto and trusted sites cannot skip that check. **Allow once**, redirects and outside resource loads add nothing. Turning off Full access or starting a new chat clears the set. Browser searches are covered too, as in Auto. A cross-origin frame counts as its own site. Tool servers and skills are covered while the chat’s own tab is on one of those sites. A site the user only chose to always open is not covered. Saving a note for every site still asks. |
| Always allow | Saved in `settings.always` by exact ID: a search engine, a kind of save, a site to open, or a button by its site, risk and words. A saved button must stay on its site. Never offered for payments, passwords or cards. |
| Skill | A SHA-256 fingerprint covers its instructions, servers, metadata, layout and packaged files. Changes require fresh approval. Choosing a skill allows it for one turn, for the text and connections it had when the message was sent. Find creators also binds saved grants to the selected connections and their tool fingerprints. |
| Tool server | A changed tool list resets approval. Destructive hints and recognized high-risk actions prompt every time, except in Full access. |
| Routine | Covers ordinary steps on its recorded sites. An imported routine starts with only the site shown on its approval card. The active tab, attached tabs and frames keep the same origin restrictions when the model continues replay. |

Every model request to `open_page` goes through the navigation rule in [grants.js](src/panel/grants.js). It compares the resolved destination to the bound tab’s origin, including for attached tabs. Ordinary same-origin navigation and ordinary destinations in an approved routine’s recorded origins can proceed. Recognized commands must match a complete path segment, command value, switch or route such as `/order/place`. An article slug, search term or sharing destination alone does not count. A routine with a potentially consequential starting address shows the full address on the run card and leaves opening it unchecked. These checks are heuristic. The address alone cannot establish what a server will do.

A site or routine grant never skips a suspected purchase, send or deletion. A packaged tool writes its own question, and the `tool` rule in `grants.js` decides whether it appears.

The content script checks the full text of buttons and labels and limits link text to 60 characters. For a custom target inside a larger click handler, it checks the target’s own words before the handler’s text. When an edit changes a recognized action, the edit journal remembers its risk category on the control, the rewritten region or the form whose submit button changed. A removal marks the container. Only content the extension added inherits these warnings. The page’s own content, including anything it adds later, is judged on its own words. Enter in a field, and a submit button the extension added, take the warning of any submit button in the form, including buttons associated with the form from outside it. Preview and undo remove the edit’s marks. Redo restores them. This check stores no field values. Recognition still depends on the control’s semantics and wording.

<a id="chat-cards"></a>
## Trust boundaries

**Page text and server results are evidence.** [The panel](src/panel/tame.js) labels them as untrusted and removes text that could imitate its own markers. A page cannot grant permission by calling an action safe.

Model-written HTML goes through separate cleaners for [page edits](#sanitizing-edits) and [chat cards](src/panel/cards.js). The card renderer blocks scripts and remote loads. A model can prepare a table, but only you can send it to a [destination](#destinations).

[Data flows, risks and safeguards →](docs/security.md)

## Destinations

- **[Webhook](src/panel/destinations.js)** · **Send** posts the table as JSON to the saved address. It leaves out cookies and refuses redirects. The source URL comes from the page where the table was created.
- **[Google Sheets](src/panel/sheets.js)** · **Read sheet & compare** skips matching links. **Append** sends the rows you reviewed. A concurrent edit between those steps can introduce duplicates.

## Storage

[`store.js`](src/panel/store.js) serializes local writes across panels and the worker. [`seal.js`](src/panel/seal.js) uses a non-exportable AES-256-GCM key in the profile’s IndexedDB. It encrypts credentials, the session email, webhook and tool server addresses, custom headers and site permissions. It compresses history, traces, notes, feedback, routines, added skills, saved styles, hook definitions and results before encryption to limit quota overhead. Each content record is bound to its storage name. The worker migrates older records on update and startup. A failed conversion leaves the original in place for retry.

[`cloud/store.js`](src/panel/cloud/store.js) encrypts the local cache per account. A separate Web Lock covers the read, asynchronous crypto and write. The sign-out epoch keeps a suspended panel from restoring cleared data. [`cloud/file-queue.js`](src/panel/cloud/file-queue.js) encrypts file contents and descriptive metadata separately, bound to the account, file ID and consent version. Old caches and waiting files migrate on first access. Identifiers and retry fields stay available for cleanup.

Web pages cannot read extension storage. Someone with access to the whole Chrome profile may still read the saved content. If the profile key is lost, credentials must be entered again and encrypted local content may be unrecoverable. An unreadable content record raises an error so a read-modify-write cannot silently replace it with an empty list.

If loading the panel fails, [recovery.js](src/panel/recovery.js) offers a retry before Chat or Cloud starts. Scheduled checks close instead. Only an authenticated decryption failure on local content offers **Set aside and reopen**. The panel lists affected categories. On request, the store rechecks the exact ciphertext under its write lock, saves those encrypted originals under a unique `recovery:` key and initializes only those categories in the same write. Changes in another panel stop the operation. These copies occupy local storage until the extension’s data is cleared. Recovery does not restore a lost key or reset credentials, Cloud caches or queued uploads.

The live conversation, attached tabs and tables stay in panel memory. Page edits and element references belong to the current document. History and traces can retain text from a run after it ends.

## Memory

[Notes](src/panel/memory.js) give the model context across chats. A site note belongs to the exact web origin the model was last told it is on. Opening a page, going back or following a link in the main tab moves it. A move the user makes while the model is responding does not. After routine replay, the panel checks the page again before handing work to the model. If the page cannot be identified, only global notes are available. A model-suggested global note always requires approval.

The panel reads notes once per user turn. [The model interface](src/panel/engine.js) adds them to the outgoing copy of the current message and keeps that copy stable during tool calls. It quotes site notes as untrusted data and neutralizes context markers. On the next turn it omits the text of earlier `remember` calls and reloads the applicable notes. This preserves messages the user wrote, including literal memory markers. Changes apply to the next turn. They cannot retract past requests or remove words already repeated in conversation, history or traces.

The `remember` tool can suggest a site note while the task continues. Chat shows the origin and text. Only **Save for this site** writes the note, even when ordinary action prompts are off. The button keeps the displayed text and origin together across navigation. **Dismiss**, switching memory off and clearing chat discard pending suggestions. Trace and history entries for a suggestion record the step without copying its text from tool arguments or summaries.

Each new save offers Undo tied to its ID. Duplicates get no new Undo action. All panels use the same Web Lock for additions and removals so a concurrent save cannot restore a deleted note. Each list holds 30 notes of up to 300 characters.

## History

[History](src/panel/history.js) keeps up to 500 user-initiated exchanges. Visiting a page alone creates no entry. History and trace recording have separate switches. New chat shows up to three local answers from the current site while history is on. Expanding one only reads the saved text. Adjacent completed tool steps share a disclosure in chat. Running steps, attached-tab steps, failures and approvals remain separate.

## Traces

History tells you what the assistant answered. A trace shows the tool calls, decisions and timing behind that answer.

<picture>
  <source media="(max-width: 740px)" srcset="docs/images/trace-timing-narrow.svg">
  <img src="docs/images/trace-timing.svg" width="100%" alt="Example ten-second run. The model took five seconds and the tools took two. Three seconds waiting for approval fall inside the second click. The first click failed.">
</picture>

In this scripted run the first click failed, but a later click succeeded. The run ended with `outcome: "ok"` and `failedSteps: 1`. [Inspect the failed step in the viewer →](docs/tracing.md#inspect-a-failed-step)

### How the timeline accounts for time

[The viewer](src/panel/trace-view.js) counts each moment once. It assigns overlapping time to approval waits first, then tools, then the model. Remaining gaps appear as **Other**. The three-second approval above is part of the second click.

### What the recorder keeps

[The recorder](src/panel/traces.js) keeps up to 50 runs, evicting older ones above three million serialized characters. Each chat trace includes the prompt, page, model, selection labels, steps and outcome. Review it before sharing.

<details>
<summary>Step fields and time units</summary>

Times are milliseconds from the start of the run.

| Step | Timing | Content |
|---|---|---|
| Model reply | `at` marks the end | Reply, stop reason, reported usage and error |
| Tool call | `at` marks the start, `ms` includes any wait | Name, arguments, output, summary and success |
| Approval | `asked` to `at` | Question, answer and permission scope |

Arguments are clipped at 2,000 characters, outputs and replies at 4,000. [Chat](src/panel/trace-chat.js) and Settings use the same viewer. Feedback links to a run by its ID.

</details>

## Limits that follow from the design

- Closing the panel stops the run. Saved traces cannot resume it.
- Chrome blocks scripting on internal pages, the Web Store and some sandboxed frames. Closed shadow roots are accessible only where Chrome exposes them.
- Screenshots show one visible viewport. The panel cannot capture a background tab or read an image with a text-only model.
- Some sites ignore synthetic input. Real input requires Chrome’s debugger and can conflict with DevTools.

## Build and test

Run `npm run build` before `npm test`. The build generates `extension/` from the source, static assets, skills and tools. The browser suite uses Chromium with a scripted model. [Build instructions](DEVELOPMENT.md#build-from-source) · [Tests](DEVELOPMENT.md#test) · [Benchmark](DEVELOPMENT.md#the-benchmark)

The browser benchmark runs the extension against live sites with a real model. `npm run bench:report` reads the saved runs offline and writes a [Markdown comparison](bench/report.md) and [HTML traces](bench/report.html) from the same scores.
