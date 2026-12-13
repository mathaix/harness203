# Tracing

[← Architecture](../ARCHITECTURE.md#traces) · [User guide](guide.md) · [README](../README.md)

**Why did a ten-second run finish with a failed step?** A trace lets you see what the model tried, what the page returned and when Harness203 waited for you.

In **Chat**, select the timing bar beside **Copy** under a recorded reply. For an earlier run, open **Settings → Extras → Traces** and select the request.

## Read the timeline

**“Open the customer reviews.”** In this scripted example, the first click failed because the page changed. The model found the button again and asked for a new click.

<picture>
  <source media="(max-width: 740px)" srcset="images/trace-timing-narrow.svg">
  <img src="images/trace-timing.svg" width="100%" alt="Ten-second example. The first click failed at 1.5 seconds. A second click started at 5 seconds and took 3.5 seconds, including 3 seconds waiting for approval.">
</picture>

**5 seconds with the model + 2 seconds running tools + 3 seconds waiting for you = 10 seconds.** The second click includes the approval wait. Counting it again would inflate the total.

## Inspect a failed step

Select the **striped segment** in the expanded timeline to open the failed step. With a keyboard, tab to the bar, move with the arrow keys and press Enter.

<p>
  <img src="images/trace-summary.png" width="402" alt="Run summary showing three actions, one failed step, four model calls and 72% input token reuse." align="top">
  <img src="images/trace-steps.png" width="377" alt="The first click targeted e12. The button changed. The agent found Reviews again, got approval for a new click and reported the reviews were open." align="top">
</p>

| Start time | What to look for |
|---|---|
| **1.5 s** | The first click targeted `e12`. **Output** says the button changed. That reference is stale. |
| **3.5 s** | The model used `find` to locate Reviews again. Expand this step to see the new reference. |
| **5.0 s** | The new click targeted `e18`. Open the approval to see the exact question and how far the permission applied. |
| **8.5 s** | The final model reply began. Check the page to confirm the reviews opened. |

**Finished** describes how the run ended. The failed click stays visible even after recovery. If there is no later successful action, use the failed step’s **Arguments** and **Output** to work out what still needs attention.

## Check time and token usage

- **Time** · Each step shows its start relative to the run, then its duration. Parallel tools can overlap. The [timeline calculation](../ARCHITECTURE.md#how-the-timeline-accounts-for-time) counts each moment once.
- **Calls** · The summary counts tool calls as actions. This example has three actions, four model replies and one approval.
- **Tokens** · The sample shows 10,000 input tokens across the four calls, including 7,200 read from cache, and 150 output tokens. The 72% reuse figure describes input tokens. Your provider determines the cost.

## Check a saved style

The original chat trace shows the `insert_css` step that restyled the page. Open **Arguments** to inspect what the model proposed. If you edited the CSS before saving, **Settings → Saved styles → Edit** shows the version you kept.

On later visits, the extension applies matching styles locally without starting a chat, calling a model or creating a trace. Select the saved style count below the message box to see which rules say **Applied to this page**. If a style is missing, check its site, path and whether it’s on. **Undo changes** suppresses it until you navigate or reload.

[Keep a style on one site →](guide.md#keep-a-style-on-one-site)

## Find a previous run

<img src="images/trace-settings.png" width="370" alt="Settings shows Record each run, four filters, a saved request, Download all and Clear.">

| Filter | Runs it includes |
|---|---|
| **Failed** | Runs with a failed step, an error or a stopped outcome. Declining an approval alone does not count as a failure. |
| **Slow** | Runs longer than 20 seconds. |
| **Asked you** | Runs that recorded an approval question. |

The list starts with the five newest matches. Choose **Show all** to see the rest. Use **Record each run** to control future recording. **Clear** removes saved traces and their feedback.

## Save or share a trace

**Review the contents before sharing.** A trace can contain your prompt, page address, tool arguments, page text and model replies. Recording is local and separate from chat history.

- **Copy as text** gives you a short report for a bug description.
- **Copy JSON** or **Download** exports one run with its linked feedback. Use `/feedback` in Chat to add a note about what went wrong.
- **Download all** exports the saved runs and feedback together.

[See what the recorder keeps →](../ARCHITECTURE.md#what-the-recorder-keeps)
