# Write a page hook

A hook connects a browser event to a task. With the panel open, a page load, a change of path or a successful skill run can offer a shortcut or start an approved task. A saved style can apply with the panel closed.

For a time-based check, use [Scheduling](guide.md#scheduling). The same editor saves the page and the time. Chrome can start the check with the panel closed. Sharing a skill file never shares an approval.

| When I open… | I want to… | What to write |
| --- | --- | --- |
| A job listing | See location, pay and deadline, including missing details | [Job brief](examples/hooks/job-brief/SKILL.md) |
| A support ticket in a single-page app | Get the customer's request, last reply and outstanding question | A skill on path changes under `/tickets` |
| A pull request | Identify the proposed change, test evidence and unresolved questions | A skill scoped to one repository’s pull requests |
| A public tender | Flag mandatory documents, dates and eligibility from this notice | A skill that quotes the relevant passages |
| A newspaper | Read the article in a narrower column | [Reading CSS](examples/hooks/reading.css) |
| A dashboard | Highlight overdue rows that already have a stable attribute | CSS such as `tr[data-status="overdue"] { outline: 2px solid currentColor }` |

Pick CSS when the page already marks what matters. It runs locally even with the panel closed. Pick a skill when interpretation is needed. It can send page text to the chosen model and use credits on each visit.

## Offer a skill without running it

Any enabled skill can appear as a button on matching pages, including skills with MCP tools. For example, after importing Job brief, open a listing and send `/hook Suggest Job brief on listings under /jobs`. Check the site, path and skill before saving. Selecting the shortcut fills the composer. The user sends the message and the normal Chat approvals apply. This leaves the skill available through the slash menu on other sites.

## What gets compiled

The editor in Hooks needs no compiling: what is typed there is the prompt. A request sent with `/hook` in Chat goes through a [setup tool](../tools/draft-hook/panel.js). One model turn translates the request into a proposal. The tool SDK cannot read the page, change storage or activate a hook. The [compiler](../src/panel/hook-plan.js) validates the proposal against the enabled skills. Only the user can save the reviewed rule.

For “When a New York Times page loads, suggest Summarize page and Translate” the proposal looks like this.

```json
{
  "origin": "https://www.nytimes.com",
  "path": "/",
  "event": "page:load",
  "action": "suggest",
  "skills": ["summarize-page", "translate"]
}
```

For “After Summarize page finishes on this site, suggest Translate” the action has a skill trigger.

```json
{
  "origin": "https://www.nytimes.com",
  "path": "/",
  "event": "skill:complete",
  "source": "summarize-page",
  "action": "suggest",
  "skills": ["translate"]
}
```

## Scheduling

A schedule names the page to open. Use `every` with 1, 5, 15, 30, 60, 180, 360 or 720 minutes, or `at` with `days`, where 0 is Sunday.

```json
{
  "event": "schedule",
  "page": "https://shop.example/kettle",
  "every": 60,
  "action": "run",
  "skills": ["my-price-skill"]
}
```

A scheduled skill gets the built-in tools, up to five earlier results, and [report_result](../tools/report-result/tool.json). When the hook sends data, those results include the last successful send for the same approved setup. Clearing activity clears that comparison. It ends by calling the tool with a short message, the value it saw and whether it is news. So a skill that watches a price says how to find it and what counts as news: “Tell the user when the price is lower than in the newest earlier result”.

## Run a prompt or skill

When no skill covers the request, `run` carries its own instructions. For “When a job listing opens, tell me the pay and the deadline” the proposal looks like this.

```json
{
  "path": "/",
  "event": "both",
  "action": "run",
  "name": "Show pay and deadline",
  "instructions": "1. Read the page. If it is not a job listing, reply \"Nothing to do here.\"\n2. Give the pay and the deadline, or say which is missing."
}
```

The instructions are at most 4,000 characters, shown in full before saving, and part of the approved fingerprint. They get the same tools as an automatic skill, and finishing them never counts as a skill finishing.

Use `run` with `skills` for one eligible automatic skill. `instructions` beside a skill are added to it, and then there is no `name`. A `style` proposal takes CSS and uses both page events. The editor stores approved styles separately so they still work with the panel closed. A saved rule never needs its original prompt to match a visit.

## Try a job brief

1. Save [SKILL.md](examples/hooks/job-brief/SKILL.md) or edit a copy. Keep the instructions self-contained. State the evidence to read, the format to return and what to do if data is missing.
2. On a listing you trust, choose **Hooks → New hook → Do → Add a skill from a file**. Review it in Skills and choose **Keep this skill**. You can try the skill manually in Chat first.
3. With a model connected, open a listing and send `/hook Run Job brief on pages under /jobs`. Check the path in the editor. Opening a page and moving to one without reloading are both covered.
4. Choose **Test on this page**. It runs the real thing once and saves nothing. For a typed prompt or a skill that runs on page visits without delivery, the test can build a script. It may ask you a question, then it looks at how the site works, writes the steps, runs them and fixes what fails. **How it does this** shows the script. Say what should change to have it improved and tested again. Later runs use the script, and your model only for what needs judgment or when a step stops working.
5. Choose **Create hook**. Reload with this tab’s panel open. Check **View result**, the hook’s **Activity** and the [trace](tracing.md#check-a-skill-hook). Try a sibling path outside the section. Turn the hook off to stop future runs.

**For a theme**, leave page loads and path changes selected. Choose **Test on this page**, check the result and save. **Runs locally** means the browser applies the style on future visits even with the panel closed. A plain CSS skill can preview immediately. A skill with written instructions may use your model during the test to work out the steps. Check **How it does this** for the exact style or steps. Changing or disabling the skill stops its saved style.

Existing hooks keep their approved behavior until you edit and save them. A local theme can use the built-in three-pixel photo effect. External resources and custom SVG definitions are excluded.

For CSS, change something small in Chat with CSS, choose **Keep on this site**, replace the CSS with [reading.css](examples/hooks/reading.css) and choose **Save and apply**. No imports or resource links. **Undo changes** affects this visit. Edit or turn off the rule in Hooks to change future visits.

## Test scope offline

From a checkout with dependencies installed, run these commands. They never fetch a page, call a model, execute the supplied file or grant permissions.

```sh
node scripts/check-hook.mjs docs/examples/hooks/job-brief/SKILL.md \
  https://jobs.example/jobs page:navigate \
  https://jobs.example/jobs/42 https://jobs.example/jobs-board

node scripts/check-hook.mjs docs/examples/hooks/job-brief/SKILL.md \
  https://jobs.example/jobs suggest https://jobs.example/jobs/42

node scripts/check-hook.mjs docs/examples/hooks/reading.css \
  https://news.example/articles both https://news.example/articles/42
```

The first example matches only the path-change column for `/jobs/42`. The second shows a shortcut. The CSS example matches both columns. The checker tests each candidate independently against the same path boundaries used in Chrome. It checks skill structure and required servers or scans CSS for resource links. Chrome validates CSS syntax when saving. Only an actual visit tests page content, timing and model behavior.

## What fires

- `page:load` covers a new document, reload, prerender activation or a document restored from Chrome’s back/forward cache. Opening the panel on a tab that predates installation or an update restores saved styles and attaches the watcher without starting a model run.
- `page:navigate` covers a path change within the same document. Query-only changes, fragments, DOM updates and scrolling do not trigger a skill.
- `both` selects either event. Styles always use both. The exact scheme, host and port must match. A section includes its descendants at a slash boundary.
- `skill:complete` fires at the successful end of a turn that loaded the source skill. A failed tool call, a cancelled or truncated reply, or a mention without a skill load produces no completion. The source and target fingerprints must still match. A follow-up gets a fresh context on the same document. A chain never returns to a skill it has already run, so a pair of rules cannot loop.
- Automatic page runs wait 750 ms for route changes to settle. A load followed immediately by path changes stays eligible when both the original and final paths match, even if the site changes its URL before the document is ready. The final path can also trigger navigation rules. Each hook runs at most once for a visit, so two hooks can use the same skill with different instructions. A new visit cancels stale work and waits for the previous run to finish stopping. Busy chats and recordings take priority. All panels together start at most five runs per minute, and each run gets at most 20 model replies. A test that builds a script gets 40, because it works out the steps. A test started by hand does not count towards the five.

If a skill fails, its follow-ups are skipped. Other hooks matching the same event can still run. Editing or turning off one rule in another tab stops only that rule. New rules wait for their next trigger. **Stop** ends the rest of that visit’s runs.

A skill that adds CSS can add several sheets in one run. The first valid sheet of its next run replaces the earlier set for that hook. CSS from other hooks and ordinary Chat edits stays intact. CSS from a hook run is removed when a route change leaves the hook's path. A saved style stays applied when Chrome has not yet confirmed a new path; the page asks once more a second later.

**Keep on this site** combines temporary CSS from Chat and automatic runs. The editor lists only the automatic hooks that supplied those styles. It starts with the narrowest section and selects matching hooks to turn off when you save. A hook covering a broader section stays on unless you select it. Turning a hook off keeps the skill available for manual use. [Review the save dialog](images/keep-skill-style.png).

## DOM event boundaries

A site can change its own URL or DOM. A signal from the page describes what happened. Only a saved grant can authorize an action. The extension listens for a few lifecycle signals in the top document. It does not forward a general stream of DOM events to the model.

If you add another trigger, keep matching local. Forward the smallest possible match result, leaving typed values, clipboard contents, DOM nodes and event payloads in the page. Check the actual site, document and grant again before acting. A browser-generated event alone cannot prove that the user intended to share data. Avoid feedback loops when a hook changes the same page it watches.

## What a developer can use

Automatic skills and prompts have the built-in tools of Chat, such as `read_text`, `click`, `type`, `open_page`, `save_screenshot` and `insert_css`. They do not have attached tabs, saved evidence, memory, other skills or tool servers. Nothing asks at run time, because the person agreed when they saved the hook. Use `read_text` with its returned offset for a long article. Each run starts fresh in the top document. It follows a page its own click opened, and ends when the person moves away. Pages it opens itself start no other page hook. Page content is evidence. A skill cannot register itself, change its scope or grant itself tools. A changed skill or model needs review before the changed combination can run.

A hook skips a real click if it cannot verify what is under the pointer. This includes an unreadable embedded frame, even when the frame sits inside the control the hook meant to click. Use a control on the hook’s own page instead.

To request delivery in a skill, add `allowed-tools: send_data` to its header and describe which fields to send and when. See [Log a price](../skills/log-a-price/SKILL.md). The editor asks the person to choose a destination. No file or Chat proposal can select it. A saved hook needs that explicit binding to use the tool.

Call `send_data` with `{"data":{"price":"€49","in_stock":true}}` before the final answer or scheduled `report_result`. The runner keeps the first prepared object. A test previews it. A successful live run can post once, up to 20,000 characters. Batch format wraps the object in `{hook,event,time,page:{url,title},data}`. Rows format posts `[data]`. A failed request is never retried within a run. Each request carries an `Idempotency-Key` header: a random ID that stays the same if the person allows an unconfirmed delivery to be sent again. If a delivery was never confirmed, the same data is held back until they do. Leave a changing value such as the current time out of the data, or every send looks new. In ordinary Chat use a table for manual delivery.

There is no page JavaScript callback. For custom logic inside the extension, see the [packaged tool guide](../tools/README.md). A tool added there reaches new hooks once it is in a new version of the automation list in [grants.js](../src/panel/grants.js). Saved hooks keep the list they were saved with. Never change a released list. Its `approve` question is answered by the saved hook. To let a hook call a tool by itself with no model, add it to `calls` in the [plan](../src/panel/hook-plan.js), as Snap is.

## Where to extend the implementation

The [page script](../src/content/style-hooks.js) reports visits. [Grants](../src/panel/grants.js) validates the approved scope and capabilities. The [visit watcher](../src/panel/skill-hooks.js) checks the live document and handles cancellation. The [runner](../src/panel/hook-run.js) does the run itself, for real visits and for tests. [The style worker](../static/background.js) returns only approved styles for the requesting site.

For a new event, add it under its source in the [plan](../src/panel/hook-plan.js), which the **When** menu is drawn from. Define the moment it fires, which document owns it, what data it exposes and how it stops. Test a positive case, another site, the wrong path, a rapid redirect, a disabled rule and a changed grant. Never pass an entire transcript or arbitrary page events to an external handler.
