# Build a skill

[← Back to the README](../README.md) · [Using existing skills](guide.md#skills-know-how-for-one-kind-of-task)

A skill gives the model instructions it can reuse on different pages. For example, you can turn recipes from different sites into ingredient cards with the same layout.

## Turn a recipe into cards

1. Open a recipe in Chrome. In **Chat**, enter the request below. You can also open **Skills → Build a skill in the chat** to start.

   > /skill-builder Turn each ingredient into a card. Show the amount, let me filter by pantry or produce, and put substitutions under Details.

2. Review the instructions, card layout and any tool servers the skill would use. Choose **Keep this skill** to save it or **Discard** to ask for changes.
3. Open another recipe. Type `/` in **Chat**, select the skill you saved and press Enter. Check the amounts against the original recipe.

<img src="images/build-skill.png" width="320" alt="Skill Builder shows the proposed recipe instructions and card layout for review before saving.">

If the skill shows a table alongside the cards, filters only change which cards you see. **Copy**, **CSV** and **Send** use all rows in the table.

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
