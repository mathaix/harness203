# Skills from the lasso, Check claims, and the Savings card skill

Date: 2026-12-06. Builds on `2026-12-06-agent-skills-design.md`. Owner said
"build" after the walkthrough in chat; choices below marked *call* are the
seat's defaults, stated to the owner.

## 1. Skills in the lasso menu (framework, generic)

- The lasso prompt box (page script, shadow root, `src/content.js` ~line 961)
  gets a third action, **Skills ▾**, listing the switched-on agent skills by
  title (`skillTitle`). The page script cannot read storage, so the panel sends
  `[{ name, title }]` in the `lasso:start` message. No skills → no button.
- Picking one sends `lasso:done` with `action: 'skill'`, `skill: name`, the
  selection, and any typed text. The panel submits a chat message scoped to the
  selection, as Ask does, with a first line `[Use skill] <name>` followed by the
  typed text (or "Run it on the selection." when empty). The system prompt says
  a `[Use skill]` line means: call `use_skill` with that name first.
- *Call:* picking a skill from the menu counts as **Allow once** for that skill
  for this turn: the user chose it explicitly. Its servers get the usual
  per-turn skip. The menu item shows which servers it uses
  ("Check claims → Axioms").
- Keyboard: the menu is reachable by Tab and arrow keys; Escape closes it.

## 2. Optional servers (framework, generic)

`servers:` accepts a trailing `?` for an optional server:
`servers: Axioms, SimplyCodes?`. Required ones gate `use_skill` as today.
Optional ones never block; when connected they get the same per-turn skip and
are named in the approval card; the skill body is told which optional servers
are connected (one line appended to the tool result:
"Connected optional servers: SimplyCodes" or "none").

## 3. `make_table` tool (framework, generic)

`make_table({ columns: [name], rows: [[value]] })`: the model builds a table
from its own results (at most 200 rows, 30 columns, cells capped at 500
characters, rendered as text). It gets an id like extracted tables, shows in
the chat with Copy, CSV and Send, and works with `read_table` /
`add_columns`. No approval: it changes only the panel. Cells are untrusted
text: formula guard on export, as today.

## 4. Check claims skill — `skills/check-claims/SKILL.md`

`servers: Axioms`. For a selection (or the page's main text when there is
none): pick at most 5 checkable factual claims, grade each with
`axioms_check` (start all, then poll each `check_id` every 3–5 s while
pending), then:
- **In the chat:** a short list, claim → holds up / fails / not settled /
  can't be checked / not covered, with a few words why, and "Checked by Axioms".
- **On the page** (*call:* both, as proposed to the owner): a small badge
  inserted right after each claim's element with `insert_html`, plain text and
  inline style only, coloured by state, `title` holding the reason. Undo
  removes them like any change.
- Opinions ("best for beginners") are skipped, or reported as can't be checked.
- Off-topic for Axioms (not shopping) → say "not covered" plainly.

## 5. Savings card skill — `skills/savings-card/SKILL.md`

For an editor building a publisher savings card (the format of
`~/productai-publisher-card/src/cards.ts`). `servers: Axioms, SimplyCodes?`.
The card project's product rules apply to everything shown
(`~/productai-publisher-card/docs/product-rules.md`): read them and carry the
relevant ones into the skill text.

Flow:
1. Start from a selection on the manufacturer/source page: claim = the
   selected text (trimmed, one or two sentences; the editor may reword);
   productName from the page title/heading; sourceUrl = the current page's
   exact address from the `[Page]` line.
2. Grade the claim with `axioms_check` (poll while pending). Show the state and
   reason. On fails / not settled, suggest a narrower wording; the editor can
   reword and ask for a re-check.
3. Ask: "Which store? Paste the retailer's product link or name the store."
   With a link, `open_page` it; with a store name, ask for the product link
   rather than guessing. Read the page to confirm it is the same product.
   retailerUrl = the page's exact address; merchant = its exact host without
   `www.` (never guessed, never shortened beyond that).
4. If SimplyCodes is connected: `get_merchant_verification` for the merchant
   (one call). Show tested count, working count, last test date as given,
   freshness, and always the scope sentence: it covers the store, not this
   product. If access is refused or the store is unknown, say so plainly. If
   SimplyCodes is not connected, say the store check was skipped.
5. `make_table` with one row and columns
   `id, productName, claim, sourceUrl, retailerUrl, merchant, claimCheck, storeCheck`.
   `id` is a lowercase-hyphen slug of the product name.
6. Then a fenced `ts` code block with the exact `cards.ts` entry (only the six
   card fields), so the editor can copy it.
7. Never show a coupon code, a price or a savings total. Keep any SimplyCodes
   link exactly as returned and add "SimplyCodes may earn a commission" next to
   it. Never invent a test date.

## 6. Compare products: discount step follows the same rules

Edit step 5 of `skills/compare-products/SKILL.md`: one lookup only on the
user's request, for the exact store domain; name SimplyCodes; say it covers the
store, not the product; keep links exactly as returned with the commission
note; show test dates as given; never a code, price or savings total. Make its
`servers` line `Axioms, SimplyCodes?`.

## Testing

e2e with the scripted model and mock server:
- Lasso shows Skills ▾ with switched-on skills; none → no button; picking one
  submits with `[Use skill]` and the selection, no approval card for the skill
  that turn, the skill's server unasked that turn.
- Optional server: a skill whose optional server is missing still loads and
  is told "none"; when connected it is named and skipped-for-approval.
- `make_table` renders, copies, downloads (formula guard), and works with
  `add_columns`.
- `skills.json` contains check-claims, savings-card, compare-products,
  product-guide, all parse.
