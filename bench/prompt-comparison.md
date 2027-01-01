# How much instruction does a tab comparison need?

January 1, 2027 · Harness203 at `52a7e54` plus the benchmark changes here · 96 scored attempts

**Keep the current default.** The shorter prompt with tab guidance matched the baseline at 22/24 and used 23% fewer input tokens per task. It missed two table requirements the baseline met. The next experiment should keep the tab guidance and test whether one sentence about exportable tables fixes those misses.

[Follow-up on eight browser tasks](browser-comparison.md) covers editing, navigation, skill use, Video Grid and approvals.

## Six tasks, two repetitions, two models

| Measure | Current | Short with tab guidance |
|---|---:|---:|
| System words sent with skills | 1,884 | 645 |
| Haiku 5.5 | 10/12 | 11/12 |
| Sonnet 5.5 | 12/12 | 11/12 |
| Mean calls per task | 7.71 | 6.96 |
| Mean time to finish | 10.68 s | 9.37 s |
| Mean input tokens including cache | 131,033 | 101,496 |
| Of those, cache reads | 126,787 | 98,380 |
| Mean output tokens | 1,318 | 1,181 |
| Approval cards across 24 tasks | 40 | 43 |
| Failed tool calls | 5 | 1 |
| Estimated spend for 24 attempts | $0.4084 | $0.3219 |
| Estimated spend per pass, including failures | $0.0186 | $0.0146 |

Cutting system words by 66% reduced first-request input by about 13% on the original four tasks, from 15,051 to about 13,024 tokens. The request still carried all 37 tools plus page and conversation context. Subsequent calls and cache use also affected total spend.

## What changed

All prompts kept the same trust block, approval rules and available tools. The current prompt has 1,555 words before the skills section. The [experimental prompts](../src/panel/prompt-trial.js) use a 264-word core including trust.

| Variant | Words sent | Instructions |
|---|---:|---|
| baseline | 1,884 | Current chat instructions and enabled skill index |
| minimal | 593 | Short core and the existing skill instructions |
| meter | 593 | Minimal plus elapsed time, calls, token counts and estimated spend after tool batches |
| adaptive | 514 | Short core, tool-specific hints, optional skill matching and the meter |
| guided | 645 | Minimal plus 52 words on checking every attached source, variants and search results |

The guided prompt was written after reviewing the first four variants. It adds the following only when the model can read attached tabs.

> When comparing tabs, check every source including the current one. Match the exact item and distinguish variants. A homepage or a text search on it cannot establish absence. Use the site’s search where needed, verify that results loaded, and distinguish no match from an incomplete check. Include each source in the comparison.

## First four tasks

Each task column counts passes out of two. Times and input tokens are means per attempt. Spend covers all eight attempts in each row. Follow the links to the prompts and checks.

| Model | Prompt | [Headphones](tasks/local-tabs-headphones.json) | [No match](tasks/local-tabs-no-results.json) | [Read only](tasks/local-tabs-read-only.json) | [Three stores](tasks/local-tabs-three-way.json) | Total | Time | Input | Est. spend |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Haiku | baseline | 2 | 0 | 2 | 2 | 6/8 | 11.41 s | 120,178 | $0.0196 |
| Haiku | minimal | 2 | 0 | 2 | 1 | 5/8 | 10.31 s | 116,685 | $0.0189 |
| Haiku | meter | 2 | 1 | 2 | 0 | 5/8 | 6.80 s | 73,351 | $0.0127 |
| Haiku | adaptive | 2 | 2 | 1 | 0 | 5/8 | 10.10 s | 111,858 | $0.0184 |
| Haiku | guided | 2 | 2 | 2 | 2 | 8/8 | 9.35 s | 98,148 | $0.0168 |
| Sonnet | baseline | 2 | 2 | 2 | 2 | 8/8 | 8.75 s | 112,138 | $0.2578 |
| Sonnet | minimal | 2 | 2 | 2 | 2 | 8/8 | 9.24 s | 95,535 | $0.2060 |
| Sonnet | meter | 2 | 2 | 2 | 2 | 8/8 | 8.84 s | 95,172 | $0.2134 |
| Sonnet | adaptive | 2 | 1 | 2 | 1 | 6/8 | 11.24 s | 75,000 | $0.2495 |
| Sonnet | guided | 2 | 2 | 2 | 1 | 7/8 | 8.32 s | 92,001 | $0.1983 |

- **No match.** Baseline Haiku omitted the source product from one table. In the other attempt it never navigated to the attached store’s search results. Guided Haiku passed both attempts.
- **Three stores.** Metered Haiku missed the cheaper listing twice. The recorded navigation showed neither required store search. The low time and spend came with incomplete work.
- **Output limit.** Adaptive Sonnet spent 8,192 output tokens on its first response in one three-store attempt and stopped before receiving a meter update. The runner detected the meter on 31 of 32 metered attempts.
- **Table content.** Guided Sonnet found the right prices and distinguished new from refurbished. Its table omitted the model name in each row, so the catalogue check failed.

## Two held-out tasks

The guidance was frozen before these runs. Both tasks reuse the same shops. One moves an attached tab to a different site. The other requires a search in the original tab as well as the attached tab.

| Model | Prompt | [Change sites](tasks/local-tabs-cross-site.json) | [Search both](tasks/local-tabs-source-search.json) | Total | Time | Input | Est. spend |
|---|---|---:|---:|---:|---:|---:|---:|
| Haiku | baseline | 2 | 2 | 4/4 | 14.72 s | 202,671 | $0.0141 |
| Haiku | guided | 1 | 2 | 3/4 | 11.99 s | 135,385 | $0.0102 |
| Sonnet | baseline | 2 | 2 | 4/4 | 9.01 s | 118,897 | $0.1170 |
| Sonnet | guided | 2 | 2 | 4/4 | 8.93 s | 93,295 | $0.0966 |

On the second cross-site attempt guided Haiku gave both correct prices in Chat, $249.99 and $231.99. It never called `make_table`, so there was no exportable table for the scorer. All scores above use the original checks.

## Limits and cost

Real Claude models drove Chromium against the [local shops](stores/serve.mjs). Each model and variant used a fresh browser profile per batch. The runner answered ordinary approval cards with automatic approval disabled. All 96 attempts were scored. A separate one-task pilot was excluded. Some runs overlapped on the same machine. Cache reuse, task order and machine load can affect timing and spend. Two repetitions give limited evidence about reliability. This comparison covers shopping across tabs only. It says little about skills, editing, video, safety on hostile pages or other model providers.

Estimated spend was **$1.4494** across scored attempts, plus about $0.003 for the pilot. Rates came from the installed model catalogue in [engine.js](../src/panel/engine.js). Actual billing may differ. Rates per million tokens in order of regular input, cache read, cache write and output were $0.10 / $0.01 / $0.125 / $0.50 for Haiku and $2 / $0.10 / $2.50 / $10 for Sonnet. Regular input is total input less cache reads and writes. Time runs from submitting the question through completion, excluding browser setup and scoring.

## Reproduce

Each benchmark command uses a paid provider. Run the [benchmark setup](../DEVELOPMENT.md#the-benchmark) first. Repeat the first command for each model and variant. For the second, repeat with baseline and guided on both models. Keep the two batches of JSON files in separate directories when reporting. Raw traces and screenshots stay in the ignored results directory.

```sh
npm run bench -- claude-haiku-5-5 --variant baseline --runs 2 --ask --only local-tabs-headphones,local-tabs-no-results,local-tabs-read-only,local-tabs-three-way
npm run bench -- claude-sonnet-5-5 --variant guided --runs 2 --ask --only local-tabs-cross-site,local-tabs-source-search
node bench/report.mjs bench/results/variants bench/results/variants/details.md
```
