# Build a skill

[← Back to the README](../README.md) · [Using existing skills](guide.md#skills-know-how-for-one-kind-of-task)

A skill gives the model instructions it can reuse on different pages. For example, you can turn recipes from different sites into ingredient cards with the same layout.

## Turn a recipe into cards

1. Open a recipe in Chrome. Choose **Skills → Skill builder → Use in chat**. Enter the request below and press **Send**. You can also start from Chat by typing `/skill-builder` before the request.

   > Turn each ingredient into a card. Show the amount, let me filter by pantry or produce, and put substitutions under Details.

2. Review the instructions, card layout and any tool servers the skill would use. Choose **Keep this skill** to save it or **Discard** to ask for changes.
3. Open another recipe. Type `/` in **Chat**, select the skill you saved and press Enter. Check the amounts against the original recipe.

<img src="images/build-skill.png" width="320" alt="Skill Builder shows the proposed recipe instructions and card layout for review before saving.">

If the skill shows a table alongside the cards, filters only change which cards you see. **Copy**, **CSV** and **Send** use all rows in the table.

## Reuse data from the same chat

A skill run manually in Chat can reuse page reads, connected tool results and tables. When the chat already contains data, Harness203 tells the model how to find it as the skill loads. Existing skills get this reminder automatically.

Skill Builder can add steps for checking saved results. Tell it which information is safe to reuse and when to refresh it. For example, a shopping skill could use this instruction.

> Call `list_datasets` to find the price table. Use `query_data` to count items below £20 and group them by category. If a second table is available, use `compare_data` to check which product IDs appear in both. Mention any partial data.

Use `search_evidence` to find text in saved results or a particular table. Use `find_similar` with an example passage or row to find related material. Check the source with `read_evidence` before relying on a match. A saved page may have changed since the skill read it.

These lookups run in the panel. Your model receives the selected results. Starting a new chat or closing the panel clears the data. [Local tools and limits →](../ARCHITECTURE.md#local-research-in-a-chat)

## Run a skill on page visits

Use [Hooks](hooks.md) to [suggest a skill in Chat](guide.md#suggest-a-skill-on-matching-pages) or run a single-file skill automatically on a trusted site. An automatic run gets a fresh conversation for each visit. It can read the current page and apply local CSS. It cannot use the chat’s evidence, other tabs or connected apps. [Try the job listing example](examples/hooks/job-brief/SKILL.md).

You can also offer a skill after another skill finishes successfully. In **Hooks**, enter “Summarize page finishes on this site” under **When** and “Suggest Translate” under **Do**. Choose **Review hook**, check the site and save it. The [follow-up shortcut](images/hook-follow-up.png) appears after a successful summary. You can send it with extra instructions such as “Translate the article into Spanish”.

## Share or update a skill

Choose **Download SKILL.md** on a skill you added to save the current version.
The file includes instructions and layout metadata. Approvals and older
versions stay on your device. Harness203 imports one Markdown file at a time.
Only built-in packages can run bundled helpers.

The file uses the [Agent Skills format](https://agentskills.io/specification).
Harness203 stores card layout and tool server names in optional metadata.
Other apps may ignore those fields. To change a layout, update the file
and use **Add or update a skill from a file**. Review what changed before
saving the new version. The importer also accepts older files with
capitalized names such as `Name:`, a colon in a one-line description,
or a list under `allowed-tools`. Download the skill to get a copy in the
current format. Listing a tool never grants permission to run it.

For built-in skills with JavaScript helpers, see [Authoring skill packages](../DEVELOPMENT.md#agent-skills).
