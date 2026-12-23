# Hooks: a trigger, then a call

Status · The owner approved user-controlled delivery on 2026-12-23. The first working slice covers **When**, **Do**, and **Send to** for skills that request delivery. [Log a price](../../../skills/log-a-price/SKILL.md) is the built-in example. Direct tool calls, automatic Snap, and general registration of new tools in the editor remain planned. Ordinary Chat still uses a table for manual delivery.

It builds on the [first Hooks spec](2026-12-23-hooks-ux-design.md) and replaces its parts "The editor" and "Tools say for themselves that they work in a hook". Activity, limits and described conditions stay as they are there unless this says otherwise.

## The framework

    Trigger                      Do
    page:load            ->      a skill, which can use tools
    page:navigate                a tool, on its own
    skill:complete
    schedule

**A hook is one trigger and one call.** That is all there is to learn.

In the panel: "A hook calls a skill or a tool for you when something happens, such as a page opening or a set time."

- A **trigger** is an event, by its name.
- A **call** is a skill or a tool. A typed prompt is a skill you write on the spot.
- A **tool** does one thing: read the page, save a picture, send data.
- Anything with several parts is a **skill**. "Read the price, compare it, send it to my log" is one skill that uses two tools. Hooks have no steps, no order and no conditions of their own.

So sending is not a part of Hooks. It is a tool, and a skill says it uses it. The same skill works in Chat, where each send asks first.

## Goal

A finished hook reads as one true sentence: "On `schedule`, call Log a price." Someone who can write a skill can automate anything the tools can do, and a new event or tool shows up in the editor without changing the editor.

It fails if a simple hook gets harder than it is today, or if a skill does something the person did not see when they created the hook.

## The editor

    Create a hook                    < Back to Hooks
    news.example.com

    When
    [ page:load · A page opens or reloads        v ]
    [x] Also when the page changes without a reload
        page:navigate. For sites like YouTube.

    Do
    [ A prompt                                   v ]
    | Summarize the article in three bullet points. |

    Every page on news.example.com, while Harness203
    is open in this tab.
    Uses your model each time. Page text goes to
    api.example.com.
    > More about this hook

    [ Test on this page ]   Preview only.
    [            Create hook            ]   Cancel

**Do is one menu, like When**

    A prompt
    SKILLS   Summarize page · Translate · Log a price
    TOOLS    Snap · Save a picture of the page
    Add a skill from a file...

| Choice | What shows under it |
|---|---|
| A prompt | The message box. This is where a new hook starts |
| A skill | "Additional instructions (optional)", what the skill uses, and "Read this skill" |
| A tool | What it does, and the options it declares. "Uses no model" |

### What a skill uses

A skill that only reads the page shows nothing more. One that does more shows each tool, and asks for what the tool needs:

    Do
    [ Log a price                                v ]
    | Additional instructions (optional)            |

    This skill uses
      Send data   to  [ Price log                v ]

    +-----------------------------------------------+
    | Creating this hook allows it, without asking  |
    | again, to:                                    |
    |  - send data to hooks.example.com             |
    +-----------------------------------------------+

- The box is shown only when the call saves or sends something. Most hooks never show it.
- **Send to** lists the destinations saved in Tools. **Add a destination…** opens that form and comes back to the hook as it was.
- A typed prompt can only read the page. To send or save, make it a skill. Then what it does has a name, can be read again, and can be used in Chat.

## When

| Event | Words beside it | Fields under it |
|---|---|---|
| `page:load` | A page opens or reloads | "Also when the page changes without a reload", on at first |
| `page:navigate` | Moves without a reload | None |
| `skill:complete` | A skill finishes | Which skill |
| `schedule` | At set times | Page to open, how often, at |

- The event name and plain words always appear together. "The address changes" alone was not understood.
- The tick box replaces today's "A page opens", which is both events. Saved hooks keep the events they have.
- **There is no reload action.** `schedule` opens a fresh copy of the page each time. A reload on `page:load` would start the hook again, forever.

## The three declarations

Each part says what it is. The editor, the approval and the runner read the same declaration. Adding one needs no change to the others.

**An event** says its name, its words, its fields and where the page is:

```json
{ "event": "schedule", "label": "At set times", "page": "background",
  "fields": { "page": { "type": "url" }, "every": { "type": "choice" } } }
```

**A tool** gets one optional block in `tool.json`. Without it, a hook cannot call or use the tool:

```json
"hook": { "label": "Send data", "effect": "send", "call": false,
          "needs": { "destination": { "type": "destination", "label": "to" } } }
```

- `effect` is `read`, `save-file` or `send`. The code decides from it, and the build refuses one it does not know.
- `call` says whether it makes sense on its own. Snap does. Send does not, because it needs something to send.
- `page: "front"` says it needs the page on screen. Snap does, so it does not fit `schedule`.
- Only tools shipped with the extension count.

**A skill** names the tools it uses in `allowed-tools`, a field the [Agent Skills format](https://agentskills.io/specification) already has:

```markdown
---
name: log-a-price
description: Record the price and stock of a product.
allowed-tools: send_data
---
Read the price and whether it is in stock.
If either changed since the last result, send { price, in_stock }.
```

**Naming a tool asks for it. It grants nothing.** The person grants it by creating the hook. A skill that names none can only read, as today.

## The two tools

| | Snap | Send data |
|---|---|---|
| Exists today | Yes, in Chat | No. Only a click on a table sends |
| On its own | Yes | No |
| In a skill | Yes | Yes |
| On `schedule` | No, it needs the page on screen | Yes |
| In Chat | Asks first | Asks first |

**Send data** takes one thing from the skill: the data, as JSON. Our code adds the rest and picks the address the person chose:

```json
{
  "hook": "Log a price",
  "event": "schedule",
  "time": "2026-12-23T15:00:00Z",
  "page": { "url": "https://shop.example.com/kettle", "title": "Steel kettle" },
  "data": { "price": "€49.00", "in_stock": true }
}
```

- The skill decides what to send and whether to. "Only when it changed" is a line in the skill, not a setting.
- At most one send for each run, up to 20,000 characters, one try. A second try could write a row twice.
- The skill, the model and the page never see the address and cannot choose it.

## Test on this page

**A test uses the model for prompts and skills.** It saves no hook, writes no check result and posts nothing to the destination. A test of an unchanged schedule on its saved page can compare earlier readings. The person can inspect the prepared data and explicitly send that preview once.

    v Page is open
    v Called Log a price
      The price is €49.00. In stock.
    v Would send to hooks.example.com
      > See the data            [ Send this once ]

Snap shows the picture and saves no file. **Send this once** tries the address for real and shows its answer.

## The Hooks list

    Log a price                                 [on]
    schedule · Every hour · /kettle
    Can send to Price log
    New: The price dropped to €49.00.
    Ran 2 minutes ago                      Check now

The title is the call, the next line the trigger. "Can send to" or "Can save pictures" shows only on hooks that may.

| What happened | On the hook | In Activity |
|---|---|---|
| It worked | Ran 2 minutes ago | Each tool that saved or sent |
| The skill chose not to send | Ran 2 minutes ago | "Sent nothing" |
| The address refused | Ran, not sent 2 minutes ago | "hooks.example.com answered 500." |
| Another window was in front | Ran, no picture 2 minutes ago | "Another window was in front." |
| The skill, a tool or the destination changed | Paused: the skill changed | Open the hook, check it and save it |

Activity keeps no page address, no picture and no copy of what was sent.

## In Chat

`/hook every hour, log this price` opens this editor with the trigger and the call filled in and **Send to** left to choose. Nothing is on until the person presses Create.

## Safety

- **Saving grants delivery.** The person chooses the destination. The approved skill decides when and what to send, within the saved grant. This explicitly permits a model decision for delivery. A plain prompt cannot send.
- What a hostile page can do: influence what the model sends, including page text and earlier results from this hook. It cannot pick the address, get another tool, or send more than once in a run.
- `grants.js` decides. The saved yes covers the trigger, the text of the skill, its tools and their options, and the destination's address, format and headers, by fingerprint. If one changes, the hook pauses.
- The run gets the reading tools and the ones the hook was granted, nothing else. Clicking, typing and moving to other sites stay out.
- Redirects are refused and cookies are left out. Destinations use HTTPS with the same localhost exception as tables.

## Approaches

| | What it is | Trade-off |
|---|---|---|
| **A. A trigger and one call (the owner's choice)** | Skills hold everything with several parts | One idea. Sending needs a skill, not a tick box |
| B. A trigger and steps (draft 1) | Prompt, then Snap, then Send, in the editor | Visible in the editor, but a second, weaker way to write what a skill already says |

## Order of work

Each part works on its own and gets its own review.

1. **Trigger and Call.** Event names, the tick box, the Call menu with prompts and skills, two lines of facts. No new abilities.
2. **Tools.** The `hook` block, Snap on its own, `allowed-tools` for skills, the approval box.
3. **Send data.** Approved. The first implementation uses the existing tool folders and destination form ahead of general tool registration.

Later, on the same three declarations: skills that use connected apps such as Notion or Sheets, more events, more tools. Each needs its own decision about what runs without asking.

## Done when

- A prompt hook takes no more presses to make than today.
- A test tool added in one folder shows in the Call menu with its options, with no change to the editor.
- A skill that names a tool it was not granted cannot use it, in a check.
- A page that tries to change where data goes, or to send twice, cannot, in a check.
- A test saves no file and posts nothing to a destination. Only an explicit click can deliver the prepared preview.
- Changing the skill or the destination pauses the hook, in a check.
- Every line in the table of what can happen has been reached and looked at, in light and dark, at 320 and 360 px, and with the keyboard only.

## Owner decision

Yes. Saving a hook with a destination authorizes that skill to send automatically. The user sets the instructions, skill and destination. No mandatory output schema or repeated confirmation is required. Recheck the approved configuration immediately before delivery. If it changes, pause for review.

The first implementation sends one JSON object in batch mode, including the page URL and title. In rows mode it sends a one-element array containing the data alone. A failed or uncertain delivery is recorded separately from what was observed. A later check can see that status alongside the reading. There is no automatic retry within a run.
