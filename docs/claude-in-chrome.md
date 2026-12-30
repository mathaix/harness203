# Harness203 and Claude in Chrome

[Back to the README](../README.md#harness203-vs-claude-in-chrome)

**Package measurements from December 12, 2026** · Harness203 0.2.1 on [`chrome-execution` at `1dd30aa`](https://github.com/mathaix/harness203/tree/1dd30aa) and [Claude in Chrome](https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn?hl=en-US) 1.0.112.

The measurements below predate [Find creators](guide.md#find-creators) and [skill panels](../DEVELOPMENT.md#agent-skills). They describe the two specific builds above. The linked help pages describe Anthropic’s current product.

Harness203 embeds Pi in the Chrome side panel. You choose the model, can change the tools in source and can replay supported actions without asking a model. Claude in Chrome connects the browser to Claude sessions, scheduled shortcuts and desktop workflows. Both can read and act across tabs.

The package analysis uses Harness203 source and the two browser packages. The current feature ratings also use Anthropic’s product documentation. Anthropic’s original source, server logic and tests are outside the comparison.

## How we score browser features

The [README comparison](../README.md#harness203-vs-claude-in-chrome) gives each of 11 features the same weight. These are editorial judgments based on the workflows each product supports. A zero means we found no documented built-in equivalent in Claude in Chrome. It does not rule out custom code or another application.

| Feature | Harness203 | Claude in Chrome |
|---|---|---|
| Scheduling | **9.0** · [Schedule a check](guide.md#scheduling) in the browser. Run it at intervals or at a set time with the panel closed. Chrome needs to be running and the computer awake. | **8.5** · [Anthropic’s browser guide](https://academy.claude.com/tutorials/simplify-your-browsing-experience-with-claude-for-chrome) uses Claude Desktop to schedule work in Chrome. The browser workflow requires both apps open. |
| Hooks | **9.0** · [Offer or run a skill](hooks.md) on a page load, path change or successful skill run. These triggers need an open panel. Saved styles also work with it closed. | **0.0** · We found no equivalent event triggers in the [browser extension](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome). [Claude Code hooks](https://code.claude.com/docs/en/hooks) respond to events in a coding session. |
| Desktop integration | **3.0** · The [Mac companion](local-model-bridge.md) connects a ChatGPT subscription. It does not automate desktop apps. | **9.0** · Claude Desktop and [Claude Code](https://code.claude.com/docs/en/chrome) can direct work in Chrome. |
| Video Grid | **9.0** · [Arrange 2–12 videos](guide.md#watch-videos-together) in one tab. YouTube and TikTok support shared controls. Instagram uses its own controls. | **0.0** · We found no [built-in player grid](https://claude.com/claude-in-chrome) with shared playback controls. Opening multiple tabs counts under multi-tab control. |

## How the code divides the work

| Question | Harness203 | Claude in Chrome |
|---|---|---|
| Where does the work run? | [Pi runs in the panel](../src/panel/engine.js). The [worker](../static/background.js) opens per-tab panels and restricts storage access. Closing the panel stops a chat run. Current [scheduled checks](../src/panel/schedule.js) start from the worker. | The side panel and service worker reference shared shortcut and saved-prompt modules. The worker handles alarms and native messaging. The [Cowork side panel](https://support.claude.com/en/articles/12012173-get-started-with-claude-in-chrome) can continue sessions across devices. |
| How does it read a page? | A [page index](../src/content/pageindex.js) supports search and direct row extraction. The model can request a visible screenshot. | An accessibility script runs at document start in matching frames. The bundle also contains text, form, screenshot and coordinate tools. |
| What happens on a click? | Chat and routine replay call the same [executor](../src/panel/executor.js). [Grants](../src/panel/grants.js) govern approval. The [page helper](../src/content/index.js) checks the document and URL before dispatch. Real input is opt-in per site for chat. Routine replay uses DOM events. | The shortcut module includes Chrome debugger mouse and keyboard commands, screenshot capture, tab grouping and frame enumeration. The bundle contains both debugger attach and detach paths. This does not establish that every click uses the debugger. |
| How does a task repeat? | [Recorded steps](../src/panel/routines-ui.js) replay on demand. A missing control or rewritten step can require model help. Skills carry reusable instructions. | The classic panel supports workflow recording. See the [scheduling comparison](#how-we-score-browser-features) for recurring browser tasks. |

Both declare Manifest V3, `<all_urls>` host access and the `debugger` permission. Claude also declares permissions for features such as tab groups, alarms, offscreen documents and native messaging. Counting permissions cannot establish which product is safer.

## What ships

| Measurement | Harness203 | Claude in Chrome |
|---|---:|---:|
| Distribution file | 570.7 KiB ZIP | 7.77 MiB CRX |
| Same ZIP compression for both | 570.7 KiB | 7.76 MiB |
| Unpacked files | 2.57 MiB | 22.43 MiB |
| Files, excluding directories | 28 | 525 |
| JavaScript, including bundled libraries | 2.41 MiB in 12 files | 17.23 MiB in 399 files |
| CSS | 53.8 KiB | 1.19 MiB |
| Fonts | 19.4 KiB | 2.34 MiB |
| Scripts declared for all URLs, counted once each | 213.0 KiB | 66.6 KiB |
| Named permissions, excluding hosts | 5 | 19 |

**The smaller download has the larger default page script.** With identical compression, Harness203 is 92.8% smaller. Its two lazy provider bundles account for 59% of its unpacked bytes. They load on demand in the panel. Its single page script includes the DOM tools, recorder, area selector and HTML sanitizer.

Claude splits its general page scripts across accessibility, cursor motion and a visual indicator. Its accessibility script can run in multiple frames. The table excludes scripts specific to Claude and Google Meet, dynamically injected code and repeated frames. File size alone cannot predict page load time, memory use or task speed.

**First size experiment.** Enabling esbuild minification only for Harness203’s page script reduced it from 218,106 to 116,816 bytes in a trial build (46.4%). The trial retained DOMPurify. Check browser behavior and measure page startup before adopting it. The figures above use the unchanged build.

## How big is the Harness203 project?

| Scope at `1dd30aa` | Files | Physical lines |
|---|---:|---:|
| Extension JavaScript in `src/`, `static/` and `tools/` | 59 | 11,839 |
| Extension HTML and CSS | 4 | 1,392 |
| **Extension code total** | **63** | **13,231** |
| Test scripts and HTML, counted separately | 9 | 6,093 |
| Benchmark scripts and HTML, counted separately | 4 | 3,320 |

Those 63 source files occupy 652.5 KiB. The repository snapshot contains 174 tracked files totaling 37.76 MiB, including 35.97 MiB under `docs/`, mostly videos and demo images. The extension excludes those docs. Line counts include blanks and comments. Comparing these counts with lines of minified Claude JavaScript would be misleading.

The execution refactor added **1,193 bytes to the ZIP** (0.20%) and 4,312 bytes unpacked compared with `origin/main` at `f38a8d5`. Both Harness203 builds contain 28 files and use the same manifest.

## How to check the numbers

- Build each Harness203 revision with the locked dependencies and [build script](../build.mjs). Use the [packaging script’s](../scripts/package.mjs) ZIP settings. Sum file lengths, excluding directory entries. Count source from the Git tree, excluding dependency folders, generated output and Git history.
- For Claude, inspect the Google-distributed CRX for extension ID `fcoeoabgfenejglbffodgkkbkcdhcgfn`. This snapshot’s SHA-256 is `65116c390a207c852181d8014627aa13b856bb6b49dbba8330877d43586d0720`. Its entry points include `sidepanel.html` and `service-worker-loader.js`. Follow their imports to the shared `ShortcutExecutionService` and `SavedPromptsService` chunks.
- For equal compression, repackage each archive’s file contents in sorted path order with Python `zipfile`, DEFLATE level 6, excluding directory entries and the CRX signature wrapper. The resulting sizes are 584,447 and 8,141,513 bytes. A KiB is 1,024 bytes and a MiB is 1,048,576 bytes.
