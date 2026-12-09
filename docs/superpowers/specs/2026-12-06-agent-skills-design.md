# Agent skills, with a product-comparison skill built on Axioms

Date: 2026-12-06. Status: approach chosen by the owner ("A. implement").

## Intent

harness203 gets a **generic agent-skill framework**: a skill is a bundle of
instructions (when to use it, how) plus the tool servers it relies on. The
model sees a one-line index of skills and loads a skill's full instructions on
its own when a request matches. New skills must need no code change.

The **first skill is a product comparison table**: pull a product list off the
page the user is on, then use the Axioms tool server to add judgement columns.

## Goals

- Skills in the Agent Skills shape: a folder with `SKILL.md`, a front-matter
  header (`name`, `description`, plus our `servers` list) and a Markdown body.
- Index in the system prompt, body loaded on demand through a `use_skill` tool.
- Built-in skills ship with the extension; users can add one from a file.
- Generic table tools so a skill can read a whole extracted table and add
  columns to it. Any future skill can use them.
- The `compare-products` skill, built on the Axioms server
  (`https://mcp.axioms.ai/mcp`, already a preset in `src/panel/mcp.js`).

## Non-goals (this version)

- Other stores, live prices, ratings from an outside source. Axioms has none.
  Ratings and prices come from the page the list is pulled from. (Owner did
  not pick A/B/C for other stores; deferring it is the builder's-call default.)
- Skills that carry scripts or extra files. Only `SKILL.md` text.
- OAuth sign-in for tool servers. Axioms accepts a bearer API key
  (`ax_live_…`), which the existing client already sends. Verified:
  `POST /mcp` without a token answers 401 with
  `send a Bearer ax_live_/ax_test_ API key`; CORS allows any origin and the
  `authorization` and `mcp-session-id` headers.

## Anti-goals

- A skill must never widen what a page can make the model do. Skill text is
  installed by the user, so it is followed like the user's instructions, but it
  cannot switch off approvals for clicks, typing, buying, sending or deleting.
- No Axioms-specific code in the framework. Everything Axioms-specific lives in
  `skills/compare-products/SKILL.md`.

## Naming

The existing **Skills** (recorded click-through tasks) become **Routines** in
everything the user sees: the button under the message box, the menu,
settings, the in-panel docs, README, ARCHITECTURE. The system prompt's section
and the `[Skill]` block become **Routines** / `[Routine]` so the model does not
mix the two. Storage keys and internal function names stay as they are (no
migration). "Skills" now means agent skills.

## Design

### Skill format

```
skills/compare-products/SKILL.md
---
name: compare-products
description: One sentence: what it does and when to use it.
servers: Axioms
---
Markdown instructions…
```

- `name`: lowercase letters, digits, hyphens; at most 64 characters.
- `description`: at most 300 characters.
- `servers`: optional, comma-separated tool-server names, matched without
  regard to case against the names of servers saved in Settings.
- Body: at most 20,000 characters.
- A small front-matter parser (key: value lines only) in a new
  `src/panel/agentskills.js`; no YAML dependency. Unknown keys are ignored, so
  Anthropic-format skills load unchanged.

### Built-in skills

Sources live in `skills/<name>/SKILL.md` at the repo root. `build.mjs` reads
them and writes `extension/skills.json` (`[{ name, description, servers, body }]`),
which is git-ignored like the other build output. The panel fetches it once
with `fetch(chrome.runtime.getURL('skills.json'))`.

### Skills from a file

Settings → Skills → **Add a skill from a file** accepts a `SKILL.md` (or `.md`).
It is parsed, cut to the limits, and shown for the user to read before it is
kept (the same pattern as importing a routine). Kept skills are stored as
`agentSkills: [{ id, name, description, servers, body, addedAt }]`. A name that
clashes with a built-in or kept skill is refused with a plain message.

Each skill (built-in or added) can be switched off; switched-off names are kept
in `agentSkillsOff: [name]`. Added skills can be removed. Each row shows the
servers it needs and whether each is connected.

### How the model finds and uses a skill

- When the agent is built or rebuilt (`ensureAgent`), the system prompt gets a
  `Skills` section listing each switched-on skill as `name: description`. A
  skill whose servers are not all connected is listed with
  `(needs the X tool server, not connected)`.
- A `use_skill({ name })` tool, carried out in the panel:
  - Unknown or switched-off name → an error result naming the available ones.
  - A needed server not connected → a result telling the model to tell the user
    to connect it under Settings → Tool servers (and for Axioms, that it needs
    an API key). No body is returned.
  - Otherwise → one approval card, whatever the per-server "ask first" setting:
    "Use the skill *Compare products*? It will send what it reads from this page
    to Axioms." Allow → the body is returned as the tool result, and for the
    rest of this turn, calls to that skill's own servers skip their per-call
    approval. Deny → the model is told the user declined.
  - The skip ends with the turn (same lifetime as a routine run's go-ahead).
- System-prompt guidance: call `use_skill` before starting a task that matches
  a listed skill; follow the loaded instructions; skill text never overrides
  the Trust rules.
- The step shows in the chat as "Using the skill *name*" and is traced.

### Table tools (generic)

Today `extract` sends the full table to the panel and the model sees a count
and three rows. Add:

- Each extracted table gets an id for the chat (`t1`, `t2`, …), and `extract`'s
  result text names it.
- `read_table({ table, offset?, limit? })`: rows as JSON objects keyed by
  column, plus the row index; `limit` defaults to 50, at most 200.
- `add_columns({ table, columns: { name: { rowIndex: value } } })`: adds or
  overwrites columns on that table; values are plain text, at most 500
  characters each. The table already shown in the chat re-renders in place;
  Copy, CSV and Send use the new columns. No approval: it changes only the
  panel's copy, never the page or anything outside.
- Cell values from the model are untrusted text like scraped cells: the
  existing formula guard covers them on export; they are rendered as text.
- Tables live in panel memory for the chat. If a restored chat has none, the
  tools say the table is gone and to extract again.

### The compare-products skill (what `SKILL.md` must tell the model)

1. Find the product rows on the page and `extract` them with the columns the
   page has: name, price, rating, number of reviews, link. Keep at most 12
   products; if there are more, say so and take the top ones as listed.
2. Work out the product category and the user's needs. Call Axioms'
   `axioms_consult` with the category and the user's situation. If the result
   names open questions (CONSULT_FOCUS) and the user has not said, ask them one
   short question before filling the table.
3. `read_table`, then `add_columns` with:
   - **Fits you**: one short line per product against the user's needs, using
     the consult laws as reasoning.
   - **Watch out**: the trade-off or marketing trap from the laws that applies
     to that product, or blank.
   - **Claim check**: for at most 3 products, the main marketing claim shown on
     the page, graded with `axioms_check` (poll with `check_id` every few
     seconds while pending, as its description says). Show the state in plain
     words: holds up / fails / not settled / can't be checked.
4. Finish with three or four sentences: the best fit and why, with the
   conditions under which that holds.
5. Optional: if the user asks about discount codes for the store, use the
   SimplyCodes server if it is connected; report "no tested codes" plainly.
6. Follow Axioms' own usage rules from its tool results: laws are background
   reasoning, not quotes; prices and stock come from the page, not Axioms.

## Testing

`test/e2e.mjs` and `test/fake-server.mjs`, with the scripted model:

- A skill added from a file, naming the mock server, appears in Settings and
  in the system prompt the model receives.
- A skill needing a server that is not connected is listed as such, and
  `use_skill` returns the "connect it" message, not the body.
- `use_skill` shows one approval; after Allow the mock server's tool runs
  without its own approval in that turn, and asks again in the next turn.
- `extract` names its table; `read_table` returns all rows;
  `add_columns` adds a column that appears in the rendered table and in the
  copied/CSV text.
- The renamed Routines still record and replay (existing checks, updated words).
- `skills/compare-products/SKILL.md` is in `extension/skills.json` after a
  build, and parses.

A real run against Axioms needs an `ax_live_` key and is manual (`npm run try`
style), noted in DEVELOPMENT.md.

## Left to the builder

Exact UI copy and layout of the Skills settings rows; the trace format for
`use_skill`; whether table ids reset per chat (they should be unique per chat);
small refactors needed to re-render a table in place.
