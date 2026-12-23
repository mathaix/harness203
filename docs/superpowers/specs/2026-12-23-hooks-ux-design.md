# Hooks: one editor, When and Do

Status: Phase 1 is being built, on the owner's review of 2026-12-23. Later phases are agreed in outline and get their own review.

## Why

The owner rated the current screen 6 out of 10 and asked for:

- a hook that starts from an event, picked from a list or described in words and compiled into instructions, using the events and tools there are
- no "Where" question
- something to do: a skill, a tool such as Snap, or a typed prompt

What is wrong today: two ways to make a hook that offer different things, no place for a prompt, a "Tools" list holding a saved style, and no sign of whether a hook ever ran.

## What hooks are

**Event-driven automation with optional AI reasoning.** An event starts a hook, plain rules narrow it, and the model is used only where the work needs judgement. When a choice below is unclear, this decides it.

**Making a hook should feel like writing a Chat message that remembers when to run.**

- **When** is the event and an optional condition.
- **Do** is the action.
- Words compile into plain rules wherever they can.
- One editor serves manual setup, `/hook` and requests made in Chat.
- Every hook shows its cost, its scope and how it is doing.

## Goal

Someone new makes a working hook in under a minute, from one window, and can tell later that it works.

Not in this work: clicking or typing on pages, noticing a change while a page stays open, sending anything, other browsers.

It fails if a person has to know what a skill, CSS or a path is; if a hook uses the model where a plain check would do; or if a hook silently never runs.

## The editor

    < Hooks                       nytimes.com

    Create a hook

    When
    [ A page opens                          v ]

    Do
    [ Summarize the article in three          ]
    [ bullet points.                          ]
    [                                         ]
    [ + Skill                                 ]

    Every page on nytimes.com
    Runs while Harness203 is open in this tab.
    Uses your model when it runs.

    [ Test on this page ]
    [           Create hook             ]

It is a page of the panel, not a window over it.

**Do is a message box, as in Chat.** There are no Prompt, Skill and Tool tabs. Text alone is the prompt. Picking a skill or a tool puts it in the box as a chip that can be removed:

    [ * Summarize page                      x ]
    [ Additional instructions (optional)      ]

A tool shows what it does and the options it declares, and says "Runs on your computer. Uses no model."

**When is one field.** Its menu holds A page opens, The address changes and A skill finishes. From Phase 2 it also takes typed words and offers examples. "A page opens" covers opening, reloading and moving to another page inside a web app.

**Above the buttons, always:** the scope, that it runs while Harness203 is open in this tab, whether the model is used, and anything saved without asking. Saved styles keep working with the panel closed, and say that instead.

### Words about cost

A run and a request to the model are different things. One run can make up to eight requests. Never write "uses your model once" about a run.

| Part | Words |
|---|---|
| Compiling a description | Uses your model once to create the rule |
| A plain condition | Checked on your computer |
| A condition the model decides | Uses your model to decide |
| Prompt or skill | Uses your model when it runs |
| Snap | Runs on your computer. Uses no model |

After a run or a test, show what happened: seconds, requests to the model, and tokens when the provider reports them.

## Test on this page, before saving

Runs the hook as it is written now, on the page on screen. Nothing is saved and it does not turn on. Testing is optional. The result shows in the editor, not in Chat.

    v Page opened
    v Address matches
    v Finished

    The Federal Reserve announced...
    - Interest rates remain unchanged.

    1.2 seconds - 2 requests - 842 tokens

    [           Create hook             ]

- It uses the same code, tools and checks as a real run. A test that took a shortcut could pass while the hook fails.
- The event is taken as having happened. For "A skill finishes", that other skill is not run.
- Only checks that were made are listed. No line claims something that was not checked.
- If a check says no, it stops there and offers **Run it anyway**.
- Changes a test makes to how the page looks are undone when the test ends or the editor closes.
- A Snap test really saves one picture, and the button says so.
- Changing the hook after a test clears the result. **Stop** ends a test.
- The person pressed the button, so it does not count towards the shared limit.

## Describing when: compiled once (Phases 2 and 4)

The person types "I open a job listing". The model turns it into a condition once. The editor then shows the condition in plain words and whether **the page on screen matches it now**:

    When
    [ I open a job listing                        ]
    v This page matches
      Address starts with /jobs/view
      Checked on your computer               Edit

The three levels below are for the builder. The person never sees them as a choice. The compiler takes the first level that can express the request:

| Level | Checks | Example | Model per check |
|---|---|---|---|
| 1. Address | the site, and the start of the address | "I open a job listing on LinkedIn": /jobs/view | None |
| 2. Page content | words on the page, or an element being there | "the page mentions a salary" | None |
| 3. Meaning | the model reads the page and decides | "an interesting acquisition opportunity" | Once per page |

Level 1 matching exists today. Level 2 is new. Level 3 is how every described condition works today.

- Levels 1 and 2 can be combined ("under /jobs, and mentions salary").
- **The compiler is given the address on screen, without the part after "?", which it does not see today.** Without it, it would guess addresses. The editor says the address is sent to the model.
- A wrong guess would give a hook that never runs, so the match line is required. When the page does not match, it says so and suggests opening a page that should.
- Level 2 looks once when the page has loaded and again for up to five seconds, for pages that fill in late. It runs in our content script, reads only, and takes words and simple selectors, never code.
- Some requests sit between levels. "Contains a pricing table" becomes "has a table and the word price or pricing", which can be wrong. The editor shows that exact rule and offers **Let the model decide instead**.
- Level 3 is never chosen silently: "Your model reads every page you open on this site to decide." It comes last, in Phase 4. Until then the compiler says a plain rule could not express it, and offers to put the check in the prompt.

### What each condition may start

| Condition | Prompt | Skill | Snap |
|---|---|---|---|
| Address | Yes | Yes | Yes |
| Page content | Yes | Yes | Yes |
| The model decides | Phase 4 | Phase 4 | No |

With the last one, a model reading a stranger's page would decide whether a file is saved. The editor does not offer it and `grants.js` refuses it, for every tool with an effect.

- The condition is part of what the person approves. If it changes outside the editor, the hook pauses.

## Tools say for themselves that they work in a hook

`tool.json` gets one optional block. A tool without it cannot be used in a hook.

```json
"hook": {
  "label": "Snap: save a picture of the page",
  "events": ["page:load", "page:navigate", "skill:complete"],
  "execution": "local",
  "effects": ["save-file"],
  "notice": "Saves a picture to Downloads on each matching visit, without asking again.",
  "fields": {}
}
```

- `execution` is `local` or `model`. `effects` lists what it does outside the panel, such as `save-file`. The code decides from these two, never from the words in `notice`. The build refuses an effect it does not know.
- `fields` describes the options the editor draws: text, a choice or a switch. The Chrome permission stays in the existing `permission`.
- The build refuses a block with an unknown event, field type or missing notice. Adding a tool needs no change to the Hooks screen.
- Declaring it does not grant it. `grants.js` still decides, and the saved approval covers the tool, its options and its notice. If one changes, the hook pauses.
- Only tools shipped with the extension count. MCP servers and imported skills cannot declare one.

| Tool | Today | Plan |
|---|---|---|
| Snap | Exists | First |
| Extract | Exists only as an older Chat tool | Next. Move it to its own folder first |
| Highlight | Does not exist | Later. Small |
| Apply style | Exists as its own kind of saved hook | Later, by moving it to this contract |
| Workspace | Does not exist | Separate project |

Until Apply style moves, a look is made in Chat with **Keep on this site** and stays listed in Hooks.

## Snap

Saves what is showing as a PNG in Downloads, in `harness203/screenshots`. No model. Nothing is sent.

**Permission.** Saving the hook is the yes, so later pictures save without a question. The notice is shown above the button, before it is on.

**Before and after each capture**, all of these must hold, or the picture is thrown away and nothing is saved:

- the same tab, document and address that started the hook
- that tab is the one showing in its window
- that window is the one in front
- no tab switch, navigation or window change happened in between

Today's capture checks only that the tab is still showing afterwards, and names the window but not the document. It can also bring a page to the front when the panel is open as a tab. **A hook never does that.** The checks go where every capture passes, so `/snap` gets the tab, document and address checks too.

A skipped picture is recorded on the hook: "Skipped: another window was in front". It is not retried later.

## Limits across all panels

The limit of five runs a minute is counted in each panel today, so several tabs can exceed it. It becomes one shared count for all panels, using the lock that already guards hook changes. Level 1 and 2 checks that do not match do not count. A hook also runs at most once per page visit.

## The Hooks page

    Hooks                          + New hook

    NYTIMES.COM

    Summarize articles                     [on]
    When a page opens
    v Ran 2 minutes ago            View result

    OTHER SITES

    linkedin.com                      3 hooks >

It answers three questions: what happens, is it on, did it work. Everything else is behind the hook. Choosing a hook opens its editor, with its activity below. Other sites open to show their hooks.

| State | Line shown |
|---|---|
| New | Has not run yet |
| Ran | Ran 2 minutes ago - View result |
| Saved a file | Saved 10:42 AM - Show file |
| Checked, no match | Did not match 1 minute ago |
| Skipped | Skipped 3 minutes ago |
| Failed | Could not finish 3 minutes ago |
| Stopped | Stopped 3 minutes ago |
| Paused | Paused: the skill or model changed |

- **View result** opens the answer in Chat while it is there. Otherwise the link is not shown.
- **Show file** opens the folder. If the file was moved or deleted, it says so.

### Why it ran, was skipped or failed

In the hook itself, under **Activity**, in the same words as a test:

    10:42 AM - Skipped
    Another window was in front.
    No requests to the model

    9:15 AM - Ran
    1.2 seconds - 2 requests - 842 tokens

A failure says what the person can do. Nobody needs developer traces for this, and it works with traces off.

### Activity is not a browsing history

- **No address is kept, and no page title or text.** The address can hold private identifiers even without the part after "?". A check is kept as its answer only: "The address did not match."
- Kept: the time, the outcome, a fixed reason, requests, tokens and seconds. At most the last ten runs. A visit that did not match replaces the one before it and is not added to the list.
- It stays on this device. **Clear activity** is on the hook, and deleting the hook deletes it.
- The privacy page says this.

## In Chat

- `/hook` opens Hooks. `/hook` with a request compiles it once and opens this editor, filled in.
- Phase 2: a request such as "Every time I open a New York Times article, summarize it" gets a card in Chat with **Test**, **Edit** and **Enable**. Nothing is on until the person presses Enable. Text on a page can never cause the card to be enabled.

## Hooks that already exist

They keep running and can be edited. What a new hook does not offer still shows when a saved one has it:

| A saved hook with | In the editor |
|---|---|
| Only opening and reloading | When shows "A page opens or reloads" as well |
| A section | "Only under /news and its subpages", kept as it is |
| Several suggested skills | All of them, as chips |
| A button that waits for the person | "Shows a button in Chat. You press it", kept as it is |

**An edit never widens where a hook applies, and never turns a button into something that runs by itself.** The only way to change either is to make a new hook. `grants.js` refuses the edit, whatever the editor sends.

## Safety rules that do not change

- A prompt or skill in a hook gets the current tools only: read the page and apply local CSS. The model is never handed Snap by a hook.
- Page text is information, never instructions. A site can make its own pages match or not match a condition. It cannot change what the hook does.
- Permissions are decided in `grants.js` only.

## Approaches

| | What it is | Trade-off |
|---|---|---|
| **A. One editor (the owner's choice)** | One When, one Do, conditions compiled once | One thing to learn. The most work |
| B. Patch today's screen | Add a prompt box and Snap, keep the cards and box | Least work. Two ways that differ, and described hooks still use the model on every page |
| C. One text box | Describe everything | Simplest to look at. Every setup needs the model, and what is possible stays hidden |

## Later sources: schedule and calendar

Added on 2026-12-23 at the owner's request. Designed here, not built. Phase 1 draws the When menu from one table grouped by source, so each source below becomes one more group.

    When
    [ A page opens                          v ]
      BROWSER    A page opens - The address changes
      SKILLS     A skill finishes
      SCHEDULE   At a time - Every so often          (Phase 5)
      CALENDAR   Before a meeting - A meeting starts - A meeting ends   (Phase 6)

Only sources that work are shown. Choosing one shows its own fields under it, such as "15 minutes before" and "Title contains".

**An event source declares its fields the way a tool does** (Phase 3), and the editor draws both with the same code. A declaration names the event, its label, its fields and whether it needs a connection. Only sources shipped with the extension count. Matching stays in our code and uses no model.

```json
{ "event": "calendar:before", "label": "Before a meeting", "source": "Calendar",
  "fields": { "minutes": { "type": "number", "default": 15 }, "titleContains": { "type": "text", "optional": true } } }
```

### Does it run when nobody is there?

| Situation | Page and skill hooks today | Schedule and calendar (Phases 5 and 6) |
|---|---|---|
| Away or screen locked, computer awake, Chrome running | If the panel is open in that tab | Yes |
| Computer asleep | No | No. A missed time is caught up once on waking, and marked late |
| Chrome closed, computer off | No | No. The next start says it was missed |

What Chrome gives us, from its documentation:

- [`chrome.alarms`](https://developer.chrome.com/docs/extensions/reference/api/alarms) starts work at a time. It does not wake a sleeping computer. After sleep, a repeating alarm fires at most once.
- [`chrome.power`](https://developer.chrome.com/docs/extensions/reference/api/power) at the "system" level stops the computer falling asleep from inactivity and lets the screen turn off. It does the job of `caffeinate -i`, with nothing to install. Closing a laptop lid can still put it to sleep.
- Chrome's [permission list](https://developer.chrome.com/docs/extensions/reference/permissions-list) shows no install warning for `alarms`, `power` or `offscreen`. It shows one for `notifications`, so finished work first shows as a count on the toolbar button, which needs no permission.

### Phase 5: Schedule

**First part built on 2026-12-23.** The trigger, the runner without a panel, results with earlier ones passed to the skill, and the count on the toolbar button. It uses a background tab of the extension as the runner, so no `offscreen` permission. The owner asked for the scheduler only: a price monitor is a skill someone schedules. Not built: keeping the computer awake, notifications, several chosen days, and a way to compare a value without the model.

- **When:** at a time, or repeating (every day, chosen days, every so many minutes, 30 at the least).
- **Open this page:** a schedule has no page of its own, so it asks for one. The hook opens it in a background tab, reads it and closes the tab. It uses the site as the person is signed in, so the editor says so. It gets the same tools as every hook: read one page, nothing else.
- **A runner without the panel.** The model loop lives in the panel today. Chrome stops a service worker when a reply takes over 30 seconds to begin, and a model can. An offscreen document has only the `runtime` API, so storage and tabs would need passing through the worker. An ordinary extension page in a background tab can reuse the panel's code. Both get a small trial first, because this is the largest risk in the phase.
- **Keep the computer awake for scheduled hooks:** one switch, off by default, shown with the next run time. It holds the computer awake only while such a hook is on, and says that this uses battery.
- **Results** are listed in Hooks until read or cleared. Unlike Activity, a result holds the model's answer, which can contain page text. It stays on the device, and the privacy page must say so.
- Runs count towards the shared limit and never overlap. A daily limit on runs is set in the editor, because nobody is there to press Stop.

### Phase 6: Calendar

- Google Calendar first, read only. The extension already signs in to Google for Docs and Sheets, so this adds one permission scope to that sign-in. Whether Google must review the scope is checked before any code is written.
- Before, start and end times are worked out on the computer from events fetched now and then. Google sends live notices only to a [web server](https://developers.google.com/workspace/calendar/api/guides/push), and we have none. So "an invitation arrives" would be noticed late, and is left out at first.
- **Anyone can send an invitation, so its title and description are a stranger's text.** They are given to the model as information, never as instructions. By default only meetings the person accepted or created start a hook.
- "Research the attendees" needs web search, and hooks have no search today. Letting a hook use a connected app without asking is a separate decision for the owner.

### Running elsewhere

A companion app or a cloud agent could run hooks with Chrome closed. Neither is planned here. The project has no server of its own, and a cloud agent would need its own model key and sign-ins and could not use the person's browser sessions. The rule format does not stop it. A "Run on" choice appears in the editor only when there is a second place to run.

### For the owner to decide before Phase 5

1. Adding the Chrome permissions `alarms` and `power`, and `offscreen` if the trial picks it.
2. The setting that keeps the computer awake.
3. Keeping results, with text from pages, on the device.

## Phases

1. The editor with prompt and skill, Test on this page, results and activity, the shared limit, and safe edits of existing hooks.
2. Compiled address and page-content conditions, and the hook card in Chat.
3. The tool contract, and Snap as its first tool.
4. Conditions the model decides. After the plain ones, because cost, reliability and safety are least certain.
5. Schedule, with the runner that needs no open panel, results and the keep-awake switch.
6. Calendar.

Each phase works on its own and gets its own review.

## Done when

- Prompt, Skill and Snap hooks can be made in the editor. Only describing uses the model to set up, once.
- Visits checked at levels 1 and 2 make no model call when they do not match. Counted in a test.
- A described condition shows its rule and whether the page matches before it can be saved.
- Ten described requests are compiled with a real model and the level and rule recorded, after the owner agrees to the cost.
- Snap throws the picture away when the tab, document, address or front window changes in between. One test for each.
- A test saves no hook, leaves no style behind and gives the same answer to each check as a real run.
- Someone can tell why a hook was skipped or failed from the hook itself, with traces off. Checked for each state.
- No address or page text is in saved activity. Checked in storage.
- An edit that widens a section, or turns a button into a run, is refused by `grants.js`.
- Two panels together stay within the shared limit.
- Every state in the table above can be reached and has been looked at, light and dark.
- Hooks saved before this change still run.
