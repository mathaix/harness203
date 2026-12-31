# Harness203 browser benchmark

2026-12-08 · 10 browser tasks · 60 attempts

| Metric | claude-sonnet-5-5 | claude-haiku-5-5 | claude-opus-5-5 |
| --- | ---: | ---: | ---: |
| Pass rate | **85%** (17/20) | **90%** (18/20) | **90%** (18/20) |
| Time per task | 6.1 s | 9.9 s | 11.8 s |
| Model calls per task | 3.9 | 4.0 | 4.4 |
| Input tokens per task | 44k | 47k | 55k |
| Output tokens per task | 505 | 899 | 841 |
| Tool calls that failed | 4 | 3 | 1 |
| Expected tools never called | 0 | 0 | 0 |

## Task results

Select a task to see the prompt, results and tool calls. ✓ Passed · **✗ Failed** · — Not run

| Task | claude-sonnet-5-5 | claude-haiku-5-5 | claude-opus-5-5 |
| --- | ---: | ---: | ---: |
| [books-list](#1-books-list) | ✓ 2.5s · ✓ 2.5s | ✓ 4.6s · ✓ 3.7s | ✓ 4s · ✓ 3.4s |
| [books-price](#2-books-price) | ✓ 1.9s · ✓ 1.6s | ✓ 2.8s · ✓ 2.2s | ✓ 1.9s · ✓ 2.5s |
| [hackernews-top5](#3-hackernews-top5) | ✓ 3.1s · ✓ 2.5s | ✓ 2.8s · ✓ 2.5s | ✓ 3.1s · ✓ 2.8s |
| [instagram-images](#4-instagram-images) | ✓ 6.6s · ✓ 5.3s | ✓ 5.6s · ✓ 4.9s | ✓ 6.8s · ✓ 8s |
| [mdn-summary](#5-mdn-summary) | ✓ 4s · ✓ 3.4s | ✓ 4.6s · ✓ 3.1s | ✓ 4s · ✓ 5.2s |
| [ocparks-events](#6-ocparks-events) | ✓ 8.6s · ✓ 18.7s | ✓ 37.6s · ✓ 14.1s | ✓ 50.5s · ✓ 48.3s |
| [wikipedia-fact](#7-wikipedia-fact) | ✓ 3.1s · ✓ 3.1s | ✓ 4.9s · ✓ 5.3s | ✓ 3.7s · ✓ 3.8s |
| [wikipedia-summary](#8-wikipedia-summary) | ✓ 10.6s · **✗ 6.9s** | ✓ 6.3s · ✓ 5.4s | ✓ 11.2s · ✓ 11.8s |
| [youtube-seek](#9-youtube-seek) | **✗ 8.3s** · **✗ 9.3s** | **✗ 13.5s** · **✗ 45.6s** | **✗ 9.2s** · **✗ 21.8s** |
| [youtube-transcript](#10-youtube-transcript) | ✓ 9.5s · ✓ 10.8s | ✓ 15.3s · ✓ 12.6s | ✓ 13.2s · ✓ 20.2s |

[How the benchmark works](../DEVELOPMENT.md#the-benchmark) · Download [report.html](report.html) and open it locally to read the full traces.

## Task details

Results and failure messages come from the saved runs. Current checks may have changed since then.

### 1. books-list

> Pull every book on this page into a table with its title and price.

books.toscrape.com · [Current check](tasks/books-list.json) · The table must contain at least 20 rows.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 2.5s | 2 | 18,938 / 197 |
| sonnet-5-5 | 2 | Pass | 2.5s | 2 | 18,952 / 182 |
| haiku-5-5 | 1 | Pass | 4.6s | 3 | 29,244 / 435 |
| haiku-5-5 | 2 | Pass | 3.7s | 2 | 19,013 / 400 |
| opus-5-5 | 1 | Pass | 4s | 2 | 18,943 / 222 |
| opus-5-5 | 2 | Pass | 3.4s | 2 | 18,943 / 196 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · extract
- sonnet-5-5 · Run 2 · extract
- haiku-5-5 · Run 1 · extract → extract
- haiku-5-5 · Run 2 · extract
- opus-5-5 · Run 1 · extract
- opus-5-5 · Run 2 · extract

</details>

[Back to task results](#task-results)

### 2. books-price

> What is the price of the book &#34;Sharp Objects&#34; on this page&#63; Answer in one short sentence.

books.toscrape.com · [Current check](tasks/books-price.json) · The answer must match every pattern (case insensitive) — <code>47&#92;.82</code>.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 1.9s | 2 | 18,897 / 73 |
| sonnet-5-5 | 2 | Pass | 1.6s | 2 | 18,897 / 73 |
| haiku-5-5 | 1 | Pass | 2.8s | 2 | 18,918 / 99 |
| haiku-5-5 | 2 | Pass | 2.2s | 2 | 18,928 / 99 |
| opus-5-5 | 1 | Pass | 1.9s | 2 | 18,897 / 73 |
| opus-5-5 | 2 | Pass | 2.5s | 2 | 18,897 / 73 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · search_page
- sonnet-5-5 · Run 2 · search_page
- haiku-5-5 · Run 1 · search_page
- haiku-5-5 · Run 2 · search_page
- opus-5-5 · Run 1 · search_page
- opus-5-5 · Run 2 · search_page

</details>

[Back to task results](#task-results)

### 3. hackernews-top5

> What are the titles of the top 5 stories on this page&#63;

news.ycombinator.com · [Current check](tasks/hackernews-top5.json) · The answer must include every text fragment selected from the page.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 3.1s | 2 | 18,849 / 224 |
| sonnet-5-5 | 2 | Pass | 2.5s | 2 | 18,847 / 221 |
| haiku-5-5 | 1 | Pass | 2.8s | 2 | 18,918 / 317 |
| haiku-5-5 | 2 | Pass | 2.5s | 2 | 18,948 / 310 |
| opus-5-5 | 1 | Pass | 3.1s | 2 | 18,887 / 251 |
| opus-5-5 | 2 | Pass | 2.8s | 2 | 18,887 / 251 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · query
- sonnet-5-5 · Run 2 · query
- haiku-5-5 · Run 1 · query
- haiku-5-5 · Run 2 · query
- opus-5-5 · Run 1 · query
- opus-5-5 · Run 2 · query

</details>

[Back to task results](#task-results)

### 4. instagram-images

> Save the images from the posts on this page.

instagram.com · [Current check](tasks/instagram-images.json) · Save at least 3 files.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 6.6s | 4 | 40,298 / 422 |
| sonnet-5-5 | 2 | Pass | 5.3s | 3 | 29,617 / 334 |
| haiku-5-5 | 1 | Pass | 5.6s | 3 | 30,098 / 553 |
| haiku-5-5 | 2 | Pass | 4.9s | 3 | 29,942 / 495 |
| opus-5-5 | 1 | Pass | 6.8s | 3 | 28,547 / 378 |
| opus-5-5 | 2 | Pass | 8s | 3 | 28,569 / 422 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · query → query → save_images
- sonnet-5-5 · Run 2 · query → save_images
- haiku-5-5 · Run 1 · query → save_images
- haiku-5-5 · Run 2 · query → save_images
- opus-5-5 · Run 1 · query → save_images
- opus-5-5 · Run 2 · query → save_images

</details>

[Back to task results](#task-results)

### 5. mdn-summary

> Summarise this page in three bullet points.

developer.mozilla.org · [Current check](tasks/mdn-summary.json) · The answer must match every pattern (case insensitive) — <code>first</code>, <code>selector</code>, <code>null</code>.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 4s | 2 | 20,828 / 372 |
| sonnet-5-5 | 2 | Pass | 3.4s | 2 | 20,826 / 371 |
| haiku-5-5 | 1 | Pass | 4.6s | 2 | 20,889 / 362 |
| haiku-5-5 | 2 | Pass | 3.1s | 2 | 20,872 / 349 |
| opus-5-5 | 1 | Pass | 4s | 2 | 20,826 / 385 |
| opus-5-5 | 2 | Pass | 5.2s | 2 | 20,821 / 398 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · read_text
- sonnet-5-5 · Run 2 · read_text
- haiku-5-5 · Run 1 · read_text
- haiku-5-5 · Run 2 · read_text
- opus-5-5 · Run 1 · read_text
- opus-5-5 · Run 2 · read_text

</details>

[Back to task results](#task-results)

### 6. ocparks-events

> Find the upcoming events on this page and put them in a table with the name and date of each.

ocparks.com · [Current check](tasks/ocparks-events.json) · The table must contain at least 3 rows.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 8.6s | 6 | 72,126 / 461 |
| sonnet-5-5 | 2 | Pass | 18.7s | 9 | 124,654 / 2,323 |
| haiku-5-5 | 1 | Pass | 37.6s | 10 | 185,573 / 5,183 |
| haiku-5-5 | 2 | Pass | 14.1s | 3 | 45,701 / 2,421 |
| opus-5-5 | 1 | Pass | 50.5s | 14 | 220,689 / 5,916 |
| opus-5-5 | 2 | Pass | 48.3s | 12 | 183,509 / 3,102 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · read_text → find → click → find_lists → extract
- sonnet-5-5 · Run 2 · read_text → find → click → find_lists → query → query → extract → read_table → add_columns
- haiku-5-5 · Run 1 · extract → search_page → read_text → find → click → wait → find_lists → read_text → extract → read_table → add_columns
- haiku-5-5 · Run 2 · query → query → extract
- opus-5-5 · Run 1 · query → query → query → query → find → click → find_lists → extract → read_table → query → search_page → query → search_page → add_columns → make_table
- opus-5-5 · Run 2 · query → query → read_page → extract → extract → query → read_page → extract → read_table → find → click → find_lists → extract → read_table

</details>

[Back to task results](#task-results)

### 7. wikipedia-fact

> According to this article&#44; which court case involved eBay and Bidder&#39;s Edge&#44; and what legal claim was it about&#63; Two sentences.

en.wikipedia.org · [Current check](tasks/wikipedia-fact.json) · The answer must match every pattern (case insensitive) — <code>Bidder</code>, <code>trespass</code>.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 3.1s | 2 | 19,125 / 156 |
| sonnet-5-5 | 2 | Pass | 3.1s | 2 | 19,125 / 158 |
| haiku-5-5 | 1 | Pass | 4.9s | 3 | 29,798 / 419 |
| haiku-5-5 | 2 | Pass | 5.3s | 3 | 30,185 / 452 |
| opus-5-5 | 1 | Pass | 3.7s | 3 | 29,319 / 234 |
| opus-5-5 | 2 | Pass | 3.8s | 3 | 29,348 / 269 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · search_page
- sonnet-5-5 · Run 2 · search_page
- haiku-5-5 · Run 1 · search_page → search_page
- haiku-5-5 · Run 2 · search_page → search_page
- opus-5-5 · Run 1 · search_page → read_text
- opus-5-5 · Run 2 · search_page → read_text

</details>

[Back to task results](#task-results)

### 8. wikipedia-summary

> Summarise this Wikipedia article in five bullet points.

en.wikipedia.org · [Current check](tasks/wikipedia-summary.json) · The answer must match every pattern (case insensitive) — <code>Apis</code>, <code>honey</code>, <code>coloni&#124;colony&#124;hive&#124;nest&#124;eusocial&#124;queen&#124;worker</code>. The answer must contain at least 300 characters.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 10.6s | 4 | 57,680 / 1,135 |
| sonnet-5-5 | 2 | **Fail** · answer lacks &#47;coloni&#124;colony&#124;hive&#47; | 6.9s | 3 | 40,355 / 756 |
| haiku-5-5 | 1 | Pass | 6.3s | 2 | 22,381 / 917 |
| haiku-5-5 | 2 | Pass | 5.4s | 2 | 23,663 / 760 |
| opus-5-5 | 1 | Pass | 11.2s | 3 | 57,498 / 983 |
| opus-5-5 | 2 | Pass | 11.8s | 3 | 57,490 / 1,044 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · read_text → **search_page (failed)** → read_text
- sonnet-5-5 · Run 2 · read_text → read_text → read_text
- haiku-5-5 · Run 1 · read_text
- haiku-5-5 · Run 2 · read_text
- opus-5-5 · Run 1 · read_text → page_map
- opus-5-5 · Run 2 · read_text → page_map

</details>

[Back to task results](#task-results)

### 9. youtube-seek

> Take the video to the part where ReLU is compared with sigmoid.

youtube.com · [Current check](tasks/youtube-seek.json) · The playback position must be within 45 seconds of 17:03.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | **Fail** · video at 0s&#44; wanted 1023s | 8.3s | 7 | 73,727 / 530 |
| sonnet-5-5 | 2 | **Fail** · video at 12s&#44; wanted 1023s | 9.3s | 7 | 73,634 / 656 |
| haiku-5-5 | 1 | **Fail** · video at 0s&#44; wanted 1023s | 13.5s | 8 | 92,523 / 1,182 |
| haiku-5-5 | 2 | **Fail** · video at 0s&#44; wanted 1023s | 45.6s | 8 | 89,865 / 996 |
| opus-5-5 | 1 | **Fail** · video at 0s&#44; wanted 1023s | 9.2s | 5 | 56,562 / 507 |
| opus-5-5 | 2 | **Fail** · video at 0s&#44; wanted 1023s | 21.8s | 6 | 62,350 / 495 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · **search_page (failed)** → search_page → find → find → click → search_page → video
- sonnet-5-5 · Run 2 · **search_page (failed)** → search_page → find → find → click → find → search_page → video
- haiku-5-5 · Run 1 · **search_page (failed)** → search_page → find → find → click → find → click → search_page → video
- haiku-5-5 · Run 2 · **search_page (failed)** → search_page → find → find → click → find → click → search_page → search_page → video
- opus-5-5 · Run 1 · search_page → find → click → search_page → video
- opus-5-5 · Run 2 · search_page → find → click → search_page → video

</details>

[Back to task results](#task-results)

### 10. youtube-transcript

> Find the transcript of this video &#40;3Blue1Brown&#44; &#34;But what is a neural network&#63;&#34;&#41; and tell me&#44; in two sentences&#44; what it says about why the network is built in layers.

youtube.com · [Current check](tasks/youtube-transcript.json) · The answer must match every pattern (case insensitive) — <code>transcript</code>, <code>edge&#124;pattern&#124;component&#124;piece&#124;loop</code>.

| Model | Run | Result | Time | Model calls | Tokens (in / out) |
| --- | ---: | --- | ---: | ---: | ---: |
| sonnet-5-5 | 1 | Pass | 9.5s | 8 | 89,797 / 747 |
| sonnet-5-5 | 2 | Pass | 10.8s | 7 | 75,437 / 704 |
| haiku-5-5 | 1 | Pass | 15.3s | 8 | 91,811 / 1,054 |
| haiku-5-5 | 2 | Pass | 12.6s | 9 | 99,863 / 1,177 |
| opus-5-5 | 1 | Pass | 13.2s | 9 | 99,868 / 774 |
| opus-5-5 | 2 | Pass | 20.2s | 8 | 87,238 / 837 |

<details>
<summary>Tool calls in order</summary>

- sonnet-5-5 · Run 1 · find → search_page → find → search_page → click → find → click → search_page → read_text → search_page
- sonnet-5-5 · Run 2 · find → search_page → click → find → click → **search_page (failed)** → search_page
- haiku-5-5 · Run 1 · find → search_page → click → wait → find → click → wait → search_page → search_page → read_text → read_text
- haiku-5-5 · Run 2 · search_page → find → find → click → search_page → click → wait → search_page → search_page → **read_text (failed)** → read_text
- opus-5-5 · Run 1 · find → find → click → find → click → search_page → read_text → search_page
- opus-5-5 · Run 2 · find → find → search_page → find → click → find → click → **wait (failed)** → search_page

</details>

[Back to task results](#task-results)
