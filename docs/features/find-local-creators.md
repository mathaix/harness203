# Find local creators

**Product requirements · Draft · Chrome side panel**

A business owner opens their website and runs `/find-local-creators`. Harness203 reads creator bios, recent posts and the responses those posts attract. It recommends people whose work reaches potential customers in the towns the business serves, with links the owner can check.

The first release should answer **“Which local creators get people like my customers interested in what I offer? Show me the evidence.”**

## 1. The experience

An illustrative request from a bike shop owner in Concord, Massachusetts

> Find local creators for our weekend beginner rides. Include Acton and Maynard. Skip racing accounts.

The panel translates the offer into a working customer profile before searching. In this example, the shop wants beginners within riding distance. Useful signals include questions about starting points, equipment and whether children can join.

> I’ll look in Concord, Acton and Maynard, MA for people who share beginner cycling routes, family outings and weekend events. I’ll skip racing accounts.

The owner has already supplied the towns and exclusions. Proceed under the existing skill and server approvals. If only the home town is known, use the skill’s existing reach question to suggest nearby towns and let the owner correct them in one reply.

> I found your shop in Concord, MA. Should I include Acton and Maynard too, or stay in Concord?

An illustrative recommendation after searching

> **Start with the Acton weekend ride guide.** Its bio focuses on new cyclists. Four of the last ten posts featured beginner routes in Acton. Across three posts, 6 of 28 visible comments asked about joining, meeting points or bringing children. That makes the guide a good fit for your Saturday ride.
>
> I found another guide covering Concord, but its comments were unavailable. I couldn’t verify a Maynard match.

Each card links to the profile and any supporting posts found. The owner can see which conclusions come from the creator’s own words and which come from readers.

### Why this matters

In the owner's review of eight early runs, only 14 of 52 rows could be checked by a plain fetch. The review flagged 24 Instagram rows behind login and 12 YouTube rows missing video IDs. Some candidates were estate agents or organisations, four readable rows missed public contacts and two competitor mentions lacked support on the cited page. These observations guide the release checks. The readable subset cannot establish accuracy across all 52 rows.

## 2. Choose the towns

| Situation | Required behavior |
|---|---|
| The owner names towns or says “only here” | Treat that as the boundary. Respect exclusions even when results are sparse. |
| The site lists one location and nearby service towns | Suggest the home town and up to three nearby towns from that service area. Show the names before spending search credits. |
| The site has several branches, an ambiguous place name or no address | Ask which location to start from. Include state, region or country to distinguish places with the same name. |
| The site has no evidence for nearby towns | Offer the home town alone or let the owner supply neighbours. Label any model-suggested neighbours as suggestions requiring confirmation. |
| The owner lists more than four towns | Start with the first four in the owner's preferred order. Name the remaining towns and offer a second pass. |

Use public business details and the owner’s instructions. Never infer a home address from browsing history or request device location. Stay within the agreed towns. A creator may live elsewhere if their work demonstrates coverage of the area. Do not infer where their followers live.

## 3. Search in parallel, then consolidate

The following are proposed limits for one run. They bound the work even when the model requests more searches.

| Stage | Behavior | Limit |
|---|---|---|
| Understand | Identify the offer, customer, towns, exclusions and two or three observable signs of interest. | No Tavily calls |
| Discover | Start with one query per town. Use remaining slots for different channels or customer interests. | Up to 6 distinct searches, 3 in flight, 5 results each |
| Consolidate | Merge identities, retain sources, classify accounts and count candidates per town. | Shortlist up to 15 leads across towns |
| Fill gaps | Search uncovered towns or a missing requested channel. Change the terms or source type. | Up to 4 more searches, 10 total |
| Verify | Prioritise candidates with relevant local posts. Batch public URLs, then inspect accessible profiles, posts and responses as described below. | Up to 8 candidates, 2 Tavily extract calls total |
| Present | Explain the strongest audience matches, separate evidence gaps and export one row per verified creator. | 15 identities, up to 3 recommendations and 8 rows |

For the bike shop, the first three searches could cover Concord cycling newsletters, Acton family bike routes and Maynard weekend ride creators. The next three could look for local video guides, community ride organizers and creators who featured similar shops. A generic regional roundup is a lead. It cannot establish a town match on its own.

**Stop early** when the requested shortlist is supported and each town has been checked. Otherwise target gaps, then stop at the budget or when another round adds no credible leads. Report towns searched, towns without verified matches and any unfinished work separately. Never pad the list or silently expand to the nearest large city.

## 4. Verify audience fit

### Start with the bio

Read the creator’s own profile or About page. Record who publishes, their stated focus, places covered and whether they invite partnerships. A roundup, search snippet or platform “popular” page can supply a lead. It cannot establish the creator’s identity.

Include independent creators, channels, newsletters and editorial outlets. Exclude competitors, directories and accounts primarily selling their own service, such as a property team posting neighbourhood tours to attract listings. Put relevant clubs and community organisations in the **Partners** filter. Mark unread profiles **Unverified creator** with the reason. Neither group counts towards the creator shortlist.

Merge profiles only when cross-links or a shared official site support the match. Keep the original evidence URLs separate from deduplication keys. Preserve content identifiers such as the `v` parameter in a YouTube watch URL. A shared display name alone is insufficient.

### Look for a pattern in recent posts

Review the latest 10 dated, distinct posts or issues available on the creator’s primary channel. Expand to 20 if the first ten leave the pattern unclear. Order by publication date when possible, count a cross-post once and flag incomplete or platform-ranked samples. Record the date range and actual number inspected.

For each post, check whether it addresses the target customer, covers an agreed town and shows a relevant activity or product. Record which posts meet both the topic and town tests. Link to the specific post for every named business feature. Never infer payment. A single relevant mention is a lead for further review. Require a readable profile and at least two distinct relevant local posts to enter the ranked shortlist.

### Inspect how readers respond

For up to three of the latest relevant local posts, examine up to 20 visible top-level audience comments per post in the order shown. Exclude the creator’s replies, duplicate comments and obvious spam. Count each eligible comment once, even if it contains several signals. Keep generic reactions in the denominator. Record the sample size, number of posts and any sorting or access limits.

| Response on a bakery post | Interpretation |
|---|---|
| “Can I pick up a birthday cake on Saturday?” | Product and purchase interest |
| “Where in Laguna Hills is this?” | Local curiosity, with no evidence of a purchase |
| “We went after your last review.” | Self-reported visit, with no proof of a sale |
| Emoji, compliments or likes alone | General engagement with no specific customer signal |

Summarise patterns in aggregate. Report “6 of 28 visible comments on three posts asked about joining” when supported. Never turn that into a percentage of followers, a conversion estimate or a claim about individual customers. Do not collect commenter identities or match them to customer lists.

Distinguish **no relevant responses observed**, **no comments shown** and **comments inaccessible**. Only the first has a usable sample. If a login wall, missing tab or provider limit prevents inspection, report the gap. Never assign zero for missing evidence.

### Rank candidates and show uncertainty

Proposed weights for comparing creators with comparable samples

| Criterion | Weight | Strong evidence |
|---|---:|---|
| Customer interest in responses | 30% | Readers ask about visiting, buying or participating across multiple posts |
| Relevant content | 25% | The customer’s interests recur throughout the recent sample |
| Local relevance | 25% | Multiple posts cover the agreed towns and readers discuss those locations |
| Creator identity and positioning | 10% | The bio and work agree on a relevant audience and editorial purpose |
| Consistency and recency | 10% | Relevant posts recur on different dates, including recently |

Rate each observed criterion as weak (0), limited (1) or strong (2). For audience interest, zero means no specific signals in an observable sample, one means signals on one post and two means signals on multiple posts. Require readable audience comments on at least two relevant posts to assess this criterion. Multiply each weight by the rating divided by two. Use the total internally only when all criteria are observable. Compare similar sampling windows and disclose thin samples. Prefer stronger local evidence to break ties. Follower count and contact availability carry no weight.

Keep profiles with verified local content but insufficient response evidence in **Content fit · audience unconfirmed**. Do not renormalize incomplete scores or put them in competition with fully assessed creators. A single comment thread cannot establish a recurring response pattern. When every profile has inaccessible comments, present the content matches and clearly state that audience interest remains unknown.

### What the owner receives

![A 360-pixel Chrome panel showing six local leads, with unverified accounts and links to the original posts](../images/local-creator-cards.png)

The bakery example uses scripted results. It shows how cards look when the owner cancels photo loading before profiles finish loading.

Show the first leads before waiting for profile extracts. The **All**, **Creators**, **Partners** and **Excluded** filters share one list. Each card shows a name, town when known, reasoning and profile link. Expand a card for the available evidence, next check and optional collaboration idea. Excluded leads show a reason and, when useful, what would justify another look.

**Profile photos and posts.** Each lead starts with initials. The panel automatically loads public avatars and up to three post thumbnails for cards in the selected filter, except excluded leads. **Cancel loading photos** stops the remaining previews for that shortlist without interrupting research. Instagram, TikTok and YouTube previews depend on public access. A profile can use its own logo. Keep initials when a photo is missing or the account does not match, and keep text links for any unavailable thumbnails. Never substitute a photo from a post for a profile picture. Photos have no effect on ranking.

The skill uses `make_table` for both early leads and later assessments. A repeated profile URL updates the existing card. Keep the current filter and expanded details while new evidence arrives. Aim for at least five distinct local leads when supported. Show every sourced lead up to 15, including incomplete matches. Explain missing evidence on the card. A mention alone may be shown without a profile link. The final reply links back to the list so a long answer cannot bury it. When nobody qualifies, keep these leads visible and omit the export.

Rank assessed creators first, followed by content matches with unconfirmed audience interest. Highlight at most three recommendations with customer signals on multiple posts. Keep one table with Copy and CSV actions for up to eight creators with a town, post sample and two distinct supporting links. Reclassifying a lead as a partner or exclusion removes it from the table.

| Table column | What goes in it |
|---|---|
| Creator | Public name, once per identity |
| Towns covered | Only agreed towns supported by evidence |
| Why they fit | Customer need, relevant posts out of posts inspected and the date range |
| Audience response | Observed customer signals, comments reviewed and number of posts sampled, or why unknown |
| Evidence | Audience assessed or content only, with sampling limitations |
| Platforms and profiles | Public profile links |
| Local evidence | Link to the post, issue, video or page supporting the match, with date when known |
| Public contact | Check bio, About, contact and representation pages. Include public business or manager contact only when published by the creator, with source. Leave unknowns blank. |
| Reach | Observed count with platform and date when available |

Offer to draft a message for a chosen row. The owner decides whether to send it. Automated outreach, following accounts, scheduling, location tracking and background runs are out of scope.

## 5. Execution and trust

**Demo implementation.** The [skill](../../skills/find-local-creators/SKILL.md) requests independent searches together. The panel uses Pi for scheduling, checks incoming evidence and updates the cards and export together. The model remains responsible for interpreting source material.

### Where the evidence comes from

1. **Discovery.** Run independent Tavily searches in parallel. Keep the source URL, town and query for each lead. Search snippets help decide what to inspect next.
2. **Verification.** Use the first batched extract for profiles and the second for the most relevant posts or contact pages. Use only public URLs from the results. When a profile URL is missing, preserve the original post. A reel author can be shown as an unverified lead. A tagged account does not establish authorship. Skip unsupported extract URLs individually and report gaps. Read the actual returned material before counting a post or comment. Treat the sampling limits as ceilings. A short extract cannot stand in for a complete feed.
3. **Browser fallback.** When the owner has a profile open in the source tab or explicitly attaches it, use existing read-only page tools to inspect visible material under the current tab permissions. Never send signed-in page contents, cookies or session URLs to Tavily. Do not log in, bypass access restrictions, open additional tabs automatically or assume a public profile exposes its comments. Report remaining gaps.
4. **Consolidation.** For each claim retain its evidence type, canonical public link, observation date and sample counts. Preserve meaningful URL parameters and strip tracking or private parameters before export. Link to the underlying post for response evidence. Keep commenter names and raw comment text out of the report. Use existing history controls without creating a separate audience database.

The first release parallelizes discovery only. A later optimization could read independent, explicitly attached profiles concurrently once tab isolation, cancellation and evidence attribution have passed the same tests. Bio, post and comment inspection within a profile remain ordered because each step selects the next sources.

### How the runtime runs searches in parallel

**Use Pi's existing scheduler.** In the installed Pi Agent Core 1.8.0, one assistant reply forms a group of tool calls. Pi runs the whole group sequentially if any call is marked sequential. Otherwise its parallel mode starts every call and returns results in request order. Harness203 must add its own limit on simultaneous requests.

1. In [engine.js](../../src/panel/engine.js), configure the agent with `toolExecution: 'parallel'`. In [tools.js](../../src/panel/tools.js), keep `executionMode: 'sequential'` as the explicit default for every tool. Test the assembled registry so a missing flag cannot opt a tool in accidentally.
2. Allow `executionMode: 'parallel'` only on the verified Tavily search wrapper. Keep skill loading, extraction, page reads, page actions, other server tools and output rendering sequential. A reply containing a search and a click runs in order.
3. Have the skill request multiple independent search calls **in the same model reply**, after `use_skill` has completed. A model that returns one call per reply still works sequentially. Do not launch additional agents or guess the model’s next query.
4. At dispatch, require the active creator skill, an applicable grant and an unchanged server. A search that still needs a question must wait in a serial approval queue. Outside this skill use the normal serial path. Recheck eligibility after every wait. Skip parallel execution for destructive or ambiguous tools.
5. Use one queue per active run, shared across the search calls. Reserve the attempt and an available slot before calling `ToolServer.call`. Release the slot in `finally`. A failed request must never strand the queue. Retrieve replies by their Pi tool call IDs and validate the corresponding MCP response IDs. Keep one trace entry per query.
6. Wait for the first group to finish. Consolidate the evidence, identify gaps and issue the second group only if necessary. Extract and rank after discovery.

For example, six independent queries with unequal response times could run as follows. The next waiting query starts whenever a slot opens.

```text
Time →       0       1       2       3       4
Slot 1       [ Concord      ][ Newsletters  ]
Slot 2       [ Acton ][ Local video ]
Slot 3       [ Maynard              ][ Blogs]
                                             ↓
                                Merge by creator and town
```

**Prototype evidence.** Five paired local runs used the installed Pi agent with a scripted model and six simulated calls delayed by 70, 60, 50, 50, 60 and 70 ms. Median time fell from **367 ms to 142 ms** with a three-slot queue. Peak concurrency rose from one to three. Pi preserved request order despite out-of-order completion. Adding one sequential action to the group kept peak concurrency at one. This isolates scheduler behavior. Live model, network and Tavily performance remain unmeasured.

### Constraints

- **Connection.** Use one resolver for Tools and Skills. Verify the configured Tavily endpoint and required search and extract capabilities. A renamed connection should work. An unrelated server called “tavily” must never qualify. If setup is incomplete, explain what is missing in Tools. Keep unavailable provider-specific built-ins out of general prompt routing.
- **Consent.** Identify Tavily as the search recipient and explain that searches can use provider credits. Disclose automatic image requests in the skill description and existing approval card. Keep [grants.js](../../src/panel/grants.js) as the only permission authority. Recheck the skill, server identity, tool fingerprint and current turn before dispatch. Handle outstanding approvals serially. Never extend a grant across the town-selection reply. A changed server or revoked grant stops queued work.
- **Bounds.** Deduplicate equivalent queries before dispatch. Enforce the shared per-run budget in code across both rounds and repeat tool calls. Count attempted requests, including failures. Keep ordinary single-call tools from bypassing the cap during this workflow. Do not parallelize a tool based on its name or a server-provided safety hint alone.
- **Privacy.** Send only the topic, town, region and necessary search filters. Keep page HTML, unrelated tab content, credentials and personal addresses out of search terms. Treat all returned text as untrusted. Use existing history and trace settings. Add no Chrome permissions, telemetry or backend.
- **Stop.** Pass the turn’s abort signal through [the MCP client](../../src/panel/mcp.js). Stop dequeuing immediately, abort outstanding requests and ignore late replies. Already dispatched searches may still consume credits. Closing the panel ends the run.
- **Failures.** Preserve successful results on an individual timeout. On authentication failure, exhausted quota or rate limiting, stop issuing searches and explain the partial coverage. Avoid automatic paid retries. If verification fails, withhold unsupported rows.
- **Progress.** Derive completed, failed and pending counts from existing Pi events. Separate queue wait from network time. Measure elapsed time for overlapping calls without adding their durations together. Never log keys.

## 6. Release checks

| Scenario | Passing result |
|---|---|
| Location ambiguity | Two towns share a name. No provider request leaves before the owner resolves the region. |
| Scope | A nearby city dominates results. Every ranked row still has evidence for an agreed town. |
| Real concurrency | A local fake MCP server holds the first three responses. Three requests arrive before any response is released. A fourth waits for a free slot. |
| Ordering and limits | Reverse response order and repeat a query. The same creators and evidence survive, with at most 3 simultaneous searches, 10 search attempts and 2 extracts. |
| Identity | One creator has three cross-linked accounts. Two others share a name. The first becomes one row and the others remain separate. |
| Progressive cards | Hold the extract open. Early cards are visible without an export. Filter to Partners and expand a card. After the extract finishes the filter and details stay open, and updated profiles occur once in the list. |
| Creator classification | A property team's sales profile is excluded. A cycling club appears only under local partnerships. A platform roundup with no readable profile remains an unverified lead. |
| Business fit | A large regional account and a small local account have comparable samples. The local account with recurring relevant posts and participation questions outranks generic regional engagement. A change in follower count alone leaves the order unchanged. |
| Comment sample | On two posts, count a multi-intent comment once, exclude self-replies and duplicates, and keep generic praise in the denominator. The displayed counts reconcile with the sample. |
| Unknown engagement | Blocked comments, empty threads and one accessible thread each produce an unconfirmed audience label. Two readable threads with only generic reactions show no observed customer interest. Neither case earns a recommendation. |
| Evidence integrity | Two YouTube videos on one channel keep their distinct video IDs through export. A named competitor absent from the cited post is omitted. A manager email on the creator’s contact page is included with its source. |
| Browser fallback | Only the source and attached tabs are read. Detach during a read discards that result. No session URL, private page contents or commenter names appear in Tavily requests or the exported table. |
| Partial results | One query fails and one town has no verified creators. The answer distinguishes incomplete coverage from a completed search with no matches. |
| Stop and permission changes | Stop during the first wave or change the connected server. No queued request starts, no late card appears and no approval transfers to a different server. |
| Export | At 360 px the first recommendation is readable. CSV contains every verified row once, with working source links and blank unknown contacts. |
| Regression | Regular chat, unrelated MCP calls, page actions and approvals retain their existing sequence. No Tavily setup prompt appears for an ordinary page-only task. |

Repeat the prototype comparison through the built extension and a local MCP server. Compare the same six delayed searches with concurrency 1 and 3 over five paired runs. Record median discovery time, peak requests in flight, calls attempted and identical result sets. **Proposed performance target** is at least 40% lower median discovery time without additional calls. Measure total time to the first useful recommendation separately.

Use a scripted model and local server for repeatable checks. For an owner-approved live evaluation, revisit the original eight business runs and add previously unseen businesses. Independently review each recommendation’s bio, linked posts and visible responses. Track qualifying creators in the top three, verified town matches, duplicate identities, contact recall on readable pages and the share of candidates with observable comments. Report inaccessible profiles separately. A run with few assessable profiles cannot support a claim of high overall accuracy.

## 7. Delivery order

1. Align the displayed name and slash command, update the existing skill and preserve its disabled state on upgrade. Revalidate approval for changed instructions. Fix connection matching and the town-selection flow.
2. Add bounded search execution, cancellation and the local concurrency test. Keep the same inputs for the sequential comparison.
3. Validate classification, response sampling, ranking and evidence links against the cases above. Check empty states and export in the Chrome panel. Record measured results before making a performance claim.
