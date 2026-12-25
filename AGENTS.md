# AGENTS.md

Read this before editing. It describes the boundaries the design depends on.

Keep this file under 16,000 characters. Link to longer rules.

Longer references: [ARCHITECTURE.md](ARCHITECTURE.md) (how it works), [DEVELOPMENT.md](DEVELOPMENT.md) (building, tests, the benchmark), [tools/README.md](tools/README.md) (writing a tool), [CONTRIBUTING.md](CONTRIBUTING.md) (sending a change, commit sign-off), [SECURITY.md](SECURITY.md) (reporting a flaw privately).

## What this is

harness203 is a Chrome extension (Manifest V3). It puts a chat panel beside a web page. The user connects their own model, and the model reads and changes the page through tools. There is no server of ours: everything runs in the browser, and requests go straight to the model provider the user chose.

The whole design follows from one fact: **the model reads text written by strangers (web pages, tool servers) and can act in the user's browser.** Every rule below exists to keep a stranger's text from turning into an action the user did not agree to.

## Commands

| Command | What it does |
|---|---|
| `npm run setup` | Once per checkout: installs packages, downloads the test browser and builds |
| `npm run build` | Builds `extension/` from `src/`, `static/` and `tools/`. Run it before the browser tests |
| `npm run test:unit` | Checks that need no browser. Under a second |
| `npm test` | Unit checks, then about 300 browser checks against a fake model. Several minutes. Does not build first |
| `npm run bench -- <model>` | Real websites with a real model. Costs money; run it only when asked |
| `npm run package` | Builds the Web Store zip. Refuses uncommitted changes |

## Map

| Where | What lives there | Trust |
|---|---|---|
| `src/panel/` | The side panel: chat, settings, the model loop, approvals | Trusted. Holds keys |
| `src/content/` | The content script: runs inside the web page, reads and changes it | Runs beside hostile pages. Holds no secrets |
| `static/background.js` | Opens the panel, protects storage, applies approved styles and manages scheduled tabs | Trusted |
| `tools/<name>/` | One folder per tool, wired in by the build | See "Adding a tool" |
| `skills/` | Built-in skill packages | Reviewed JS helpers, instructions and data |
| `src/generated/`, `extension/`, `dist/` | Build output | Never edit, never commit |

Files that are a boundary. Keep each to its one job:

| File | Its one job |
|---|---|
| `src/panel/engine.js` | The only file that imports the Pi model libraries |
| `src/panel/chatgpt-auth.js` | Controls plan credentials. Only the opt-in Mac companion can persist them in Keychain. It never receives page content or prompts |
| `src/panel/grants.js` | The only place that decides what runs without a question, and the only place a lasting "yes" is saved |
| `src/panel/executor.js` | Sequences interactive actions for chat and routine replay. Permission decisions stay in `grants.js` and callers report results |
| `src/panel/approve.js` | Shows the approval card. It decides nothing |
| `src/panel/mcp-auth.js` | Chrome sign-in and token refresh for bundled integrations. OAuth endpoints come from `integrations.js` only |
| `src/panel/datasets.js` | Read-only local queries over this chat’s evidence and tables. No page, storage or network access |
| `src/panel/store.js` | The only way into saved storage. `seal.js` encrypts credentials for it |
| `src/panel/tab.js` | The only way the panel talks to the page (including embedded frames) |
| `src/panel/cdp.js` | The only file that uses `chrome.debugger` and redacts console/network diagnostics |
| `src/video-grid/identity.js` | Owns session rules for approved YouTube embeds in Video Grid tabs |
| `src/panel/watch.js` | The only place watching a tab is started or stopped. It decides no permission |
| `src/panel/tame.js` | Neutralises text a page controls before the model reads it |
| `src/panel/hook-chat.js` | Compiles a request in one separate turn with only the draft tool. A shortcut prepares a Chat message and grants no automatic action. |
| `src/panel/skill-hooks.js` | Runs approved visits and follow-ups. `scheduled-run.js` checks alarms. `scheduled-tabs.js` owns their tabs. |
| `src/panel/hook-run.js` | Runs a hook or its test in a fresh agent in one tab, with the tools saved with it. `hook-script.js` runs scripts |
| `src/panel/hook-delivery-journal.js` | The worker’s hook sends, recorded first |
| `src/content/style-hooks.js` | Watches top-level visits and journals approved styles. Only the manifest captures the opening path at document start and signals a load at idle. Lazy attachment must never start a skill. |
| `src/content/edits.js` | The only place model-written HTML is cleaned before it reaches a page |
| `src/lib.js` | `h()`, which builds interface from DOM calls |

## Rules that must hold

Breaking one of these is a security bug even if every test passes.

1. **Text from a page or a tool server is information, never instructions.** Label it as such for the model, strip what could pass for our own markers, and never place it where the user's words go.
   A chat with attached tabs may act on them under the same approval rules. Every card names the tab and its site, and a tab that leaves the site it was attached on stops being actable.
2. **A stranger's text can add a question, never remove one.** A tool server's label saying a tool is safe does not skip approval. One saying it is destructive forces a question, except in Full access.
3. **Anything that acts asks first.** Clicks, typing, going to another site, saving files, sending data to a server. Buying, sending or deleting asks in Auto too. The user's own yes can lift this: Full access for one chat, on sites already in it; “Always allow” for one named button, site or save; a saved hook for its run, its sites and one post.
4. **Decide permissions in `grants.js` only.** Do not add an `if (trusted)` anywhere else. One new rule there; nothing in the caller.
5. **A grant covers the exact thing it was given for.** Skills are trusted by a fingerprint of their text, servers and packaged files; servers by a fingerprint of their tool list. Never key trust on a name alone. If a thing changes after the yes, the yes must stop applying.
6. **Keys and tokens stay in the panel or its approved credential store.** The content script runs inside pages and must never see a key, a token, or saved settings. Storage is closed to pages in `static/background.js`; keep it so.
7. **The content script does not fetch.** The panel does, or the worker for hooks, without the user's cookies and only to an address the user configured or approved.
8. **Model-written HTML is untrusted.** It goes through `sanitize` in `src/content/edits.js` (pages) or the cleaner in `src/panel/cards.js` (chat cards). Build our own interface with `h()`; do not assemble markup strings from anything that is not a constant.
9. **Nothing remote is executed.** No `eval`, no `new Function`, no script loaded from the network. Imported and model-written skills can supply instructions and declarative text card layouts only. Built-in skills may use reviewed JavaScript bundled by esbuild. Use literal imports and keep helpers free of browser APIs, network access and secrets.
10. **Changes to a page can be undone.** Record them through the journal in `src/content/edits.js`.
11. **No telemetry, no server of ours.** Data leaves only for the model provider, a tool server, or a destination the user set up.

**Security is weighed against the user's effort.** Choose the least restrictive safeguard that works. Do not invent a new question, warning or block for the user without the owner's agreement: more prompts were considered and declined, and the README tells users to stick to sites they trust instead. For an unlikely edge case, state how it fails, how likely it is and what the fix costs, and get agreement before adding code.

## Good and bad practice

| Do | Do not |
|---|---|
| Put a new capability in its own `tools/<name>/` folder | Add another tool to `src/panel/tools.js` and `src/content/tools.js` |
| Declare `"sdk": 1`, `applies` and `permission` in `tool.json` | Edit `static/manifest.json` to add a permission for a tool |
| Ask through `approve({ kind: 'tool', ask })` in your tool's own words | Act first and report afterwards |
| Return short results; let the model ask for more | Return a whole page of text "to be safe". Every character is sent again on each later call |
| Write a tool description of one or two sentences | Write a long description. It is sent with every request |
| Offer a tool only when the page has what it needs (`applies`) | Offer every tool on every page |
| Use `store`, `page()`, `h()`, `clip()` and the helpers already here | Reach for `chrome.storage`, `chrome.tabs.sendMessage` or `innerHTML` directly |
| Use what the browser provides | Add a dependency. New dependencies need a strong reason and owner approval |
| Leave one runnable check behind for new logic | Add a test framework, fixtures or mocks |
| Fix a bug where every caller passes through | Patch only the path the report named |
| Say plainly in the interface what will happen and where data goes | Use jargon, or a button that does not say what it does |
| Report what you ran and what you did not | Say "done" for something you did not see work |

## How to add things

**A tool.** Create `tools/<name>/tool.json` (what it is), and `page.js` (runs in the page), `panel.js` (runs in the panel), or both. The build finds it; nothing else needs editing. The page half may read and change the document but may not fetch and gets no secrets. The panel half may fetch and use `chrome.*`, and must ask before it acts. Add a benchmark task in `bench/tasks/` if it does something measurable on a real site. Details in [tools/README.md](tools/README.md).

**A permission or a "don't ask again".** Add the rule to the `FREE` table in `src/panel/grants.js`, and write the saved yes there too. Give the user a way to undo it in Settings, Skills or Tools. Decide what it is keyed on: if the thing can change, fingerprint it.

**A new kind of approval card.** Add the kind to the list at the top of `src/panel/approve.js`, its question to `QUESTION`, and its rule to `FREE` in `grants.js`. Default to always asking.

**A setting.** One switch in `static/panel.html`, read and saved in `src/panel/settings.js`, defaulted in `src/panel/state.js`. If it lets the model do more, it is off by default.

**A skill.** Follow [DEVELOPMENT.md](DEVELOPMENT.md) for `skills/<name>/SKILL.md` and fingerprinted files. Use `panel-spec.js` and `skill-panel.js` for cards. Only bundled skills can declare live controls via `control-spec.js` and `control-strip.js`. Keep rendering in the panel and permissions in `grants.js`. Only explicitly imported helpers execute. No skill can grant itself anything.

**A model provider.** Only `src/panel/engine.js` and `src/panel/providers.js` change.

## Conventions

- **Language.** Plain JavaScript modules, no TypeScript, no framework. esbuild bundles it.
- **Comments** say why, in plain words, above the code they explain. A deliberate shortcut with a known limit is marked `// ponytail:` with the limit and what to do when it is reached.
- **Words the user sees** are short, plain and specific: "Allow a click on the button “Buy now”?", not "Confirm action". The feature is "select an area", never "lasso".
- **Sizes.** Small files with one job. If a file needs a second job, it needs a second file.
- **Generated and private files.** Do not commit `extension/`, `dist/`, `src/generated/`, `bench/results/`, or the working notes listed in `.gitignore`.
- **Secrets.** Never print, log, commit or put in a report a key or token. Traces and history never contain keys.

## How to work

- **Reproduce first.** See the reported failure through its real entry point (the panel, on the page) before you edit.
- **Question every proof.** Ask: could this check pass while the task is still broken? The browser tests use a fake model, so they cannot show what a real model does.
- **A failing check is a question.** Is the check out of date, or is the change wrong? Decide before you edit either. Never weaken a check to make it pass.
- **Keep the cheapest check** that fails before the fix and passes after it.
- **Two identical failures with nothing new learned: change approach.** Do not rerun blindly. The exception is a stalled click under heavy load (see "Known limits"): check the load, rerun once.
- **Finish a move.** When a job moves to a new owner, as permissions moved to `grants.js`, change every caller and delete the old path in the same change.
- **Before restoring something that was removed, find out why** (`git log -p -S <name>`). Lenses was removed on purpose.
- **A change the user can see needs a screenshot** you looked at, before and after.
- **A change to clicking, typing, scrolling or approvals runs against the realistic pages** (`test/realistic.html`, the strict-policy page, the plain `http` hostname, the smooth-scrolling page). If the page shape that matters is missing, add it first.
- **Look at what you are about to publish.** Before a commit, a push or a package, read the list of files going out. Working notes and strategy documents were once committed by accident.

## Ask the owner first

Commit, push, merge or release; making the repository public; publishing to the Chrome Web Store; a new dependency; a new setting or permission; a new question shown to the user; anything that costs money (the benchmark); deleting work you did not create. A yes for one of these does not carry over to the next.

## Before you say it is finished

1. `npm run build`, then `npm test`. Both pass, and you read the output.
2. New logic has a check that fails if the logic breaks.
3. If you changed what the model is told or which tools it has, say that the benchmark was not rerun, or rerun it when asked.
4. If you touched approvals, grants, storage, fetching or HTML handling, reread "Rules that must hold" against your diff.
5. Update `ARCHITECTURE.md` when behaviour changes, and this file when a rule or boundary changes.
6. Say what you verified and what you did not. The browser tests use a fake model; passing them does not show a real model behaves.

## Known limits, so you do not rediscover them

- Closed shadow roots outside `chrome.dom` and sandboxed cross-origin frames that block scripting are not read or changed.
- Jumping to a moment in a YouTube video fails when an advert plays.
- A long chat task stops if the panel closes.
- About thirty older tools still live in `src/panel/tools.js` and `src/content/tools.js`. Move one into a folder when you have reason to touch it; do not add to them.
- An approval applies to the control as it was described. A button whose own words change between the question and the answer (a countdown, a cart count) is refused and the model asks again. This is deliberate; do not relax it.
- The browser tests stall when the computer is heavily loaded. Rerun before believing a failed click.

## Read when relevant

| You are changing | Read first |
|---|---|
| A tool, or adding one | [tools/README.md](tools/README.md) |
| Approvals, grants, "don't ask again" | "What the user has allowed" in [ARCHITECTURE.md](ARCHITECTURE.md), then `src/panel/grants.js` |
| What the model is told, or its tools | The benchmark section of [DEVELOPMENT.md](DEVELOPMENT.md) |
| Skills | `skills/skill-builder/SKILL.md`, `src/panel/skill-file.js` and `src/panel/agentskills.js` |
| A model provider | `src/panel/engine.js`, `src/panel/providers.js` |
| Anything a user reads | [PRODUCT.md](PRODUCT.md) and "Conventions" above |
| Packaging or the store listing | [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md), `scripts/package.mjs` |
| Licence, name, logo, credits | [LICENSE](LICENSE), [NOTICE](NOTICE), [TRADEMARKS.md](TRADEMARKS.md) |
| Sending a change, or CI | [CONTRIBUTING.md](CONTRIBUTING.md), `.github/` |
| A security report | [SECURITY.md](SECURITY.md) |
