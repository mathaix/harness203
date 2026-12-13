# Using Harness203

[← Back to the README](../README.md)

Everything the panel does, feature by feature.

**Contents:** [The basics](#the-basics) · [Getting lists out of a page](#getting-lists-out-of-a-page) · [Routines](#routines-repeating-a-task) · [Skills](#skills-know-how-for-one-kind-of-task) · [Find creators](#find-creators) · [History](#history) · [Memory](#memory) · [Using it responsibly](#using-it-responsibly) · [Words used here](#words-used-here)

## The basics

Open any web page and click the Harness203 icon. The header gives you quick
tabs for **Chat**, **History**, **Skills**, and **Tools**, plus **Docs** and
**Settings** icons on the right. **Docs** explains each feature inside the
panel and has a button to try selecting an area on the page you are on.

| To do this | Do this |
|---|---|
| Ask about the page or change it | Type in the box at the bottom and press Enter |
| Open commands, skills & routines | Click **`/`** (or type `/`) in the message box |
| Ask about just one part | Press **Select area**, drag a box on the page, type your question, press Enter |
| Compare open pages | Choose **+ Tabs** below the message box or type `/tabs` |
| Get a list as a table | Ask for it, such as "get the attendee list" |
| Go to another page | Ask for it, such as "open my orders page" |
| See the page as it was | Hold **Hold to see original** |
| Put everything back | Press **Undo changes** |
| Teach it a task | Press **Routines**, then **Record a new routine** |
| Repeat a task | Press **Routines** and pick one |
| Build a skill | Ask for it, such as "build a skill", or press **Build a skill in the chat** under **Skills** |
| Switch to another model | Press the model's name in the message box |
| Start over on this website | Press **New chat** |
| Look back at what you asked | Press **History** |

Each thing it does shows as one plain line in the chat, such as "Read the
page" or "Clicked the button 'Buy now'".

Each tab has its own panel and conversation. By default, a chat works on
the tab where you opened it. Use **+ Tabs** to attach up to eight other
tabs. For example, open three pricing pages, attach the other two and ask
“Compare the monthly price and cancellation policy for each plan.” Check
the tab named on an approval before you allow a change.

The conversation follows the original tab as you browse. Closing its panel
stops the run. With History on, you can revisit past questions and answers.

It finds buttons and boxes by the words on them, and waits for the page to
finish changing after each click before it carries on.

It asks before it clicks or types on a page for you. Each question has three
answers: **Allow** for this once, **Don't ask again on this site** for
everyday clicks and typing on that one website, and **Decline**. Whatever you
choose, it always asks before anything that looks like buying, sending or
deleting, before typing into a password or card box, and before going to a
different website. It recognises these by the words on the button, in English.
Settings lists the sites you have stopped being asked on, each with an **Ask
again** button.

**Fewer questions.** When a skill or a tool server asks first, you can choose
**Allow once**, **Allow for this chat** (no more questions in this website's
conversation until you press **New chat**) or **Always allow**. To undo
"always", press **Ask again** beside the skill under **Skills**, or switch the
server's **ask first** back on under **Tools**. These choices never cover buying, sending,
deleting or going to another website.

## Getting lists out of a page

Ask in plain words: "get the attendee list", "all the search results with
prices". Rows are copied from the page exactly as they appear, not retyped by
the model, so names and numbers are not altered. Long lists that load as you
scroll are scrolled through for you.

The table appears in the chat with three buttons:

- **Copy**, to paste straight into a spreadsheet.
- **CSV**, to download a file that any spreadsheet app opens.
- **Send**, to pass the rows to another service you have set up. This is for
  people who use automation tools; see the [developer guide](../DEVELOPMENT.md).

The model can also make a table of its own results, or show a formatted card
(such as a preview) in the chat, with a button to copy its HTML. It can add
columns of its own to a table, such as a verdict per row. They appear in the same table, and Copy, CSV and Send include them.

## Routines: repeating a task

1. Go to the page where the task starts. Press **Routines**, then **Record a
   new routine**.
2. Do the steps yourself: click, type, choose from menus. A marker on the page
   shows that recording is on.
3. Press **Finish**. Harness203 names the routine and writes your steps out in
   plain words.
4. Read the steps, change anything you like, and press **Save routine**.

To repeat it, press **Routines** and pick it. A card asks for your go-ahead. If
a step has a blank, such as `<search term>`, the card has a box for it, already
filled with what you used last time. If you are on a different page from where
the routine starts, it offers to open that page first. It then carries out the
steps, stopping to ask only before buying, sending or deleting.

Steps worded the way they were recorded are repeated by Harness203 itself,
without the model, so a run is quick and costs nothing. If you rewrite a step
in your own words, or a button can no longer be found, the model takes over
from that step.

To give a routine to someone else, press **Share** beside it in Settings; it
is saved as a file, without the values you typed on your own runs. **Add a
routine from a file** shows someone else's routine for you to read before you
keep it.

What you type into password and payment boxes is never recorded.

## Skills: know-how for one kind of task

A skill is not something you record. It is a set of instructions that teaches
the model one kind of task. You ask in plain words, and when your request
matches a skill, the model asks to use it. One card asks for your go-ahead and
names the tool servers it will send page content to. Once you allow it, those
servers are not asked about call by call for the rest of that request. Clicks,
typing, buying, sending and deleting still ask as usual.

**Inspect a skill.** Open **Skills** and select the folder below the
description, such as **find-creators/**. Select a file to read it. Start
with `SKILL.md` for the header and instructions. In Find creators, open
`scripts/` for the JavaScript helpers, `references/` for the market guide
and `assets/panel.json` for the card layout. You can open several files at
once. Reading them runs no code and uses no model or Tavily credits.

Skills you create in chat or import have one `SKILL.md`. Its preview matches
the download, including any layout in the header. **View instructions**
opens just the steps the model follows.

**Skill builder** comes built in. Ask in the chat to "build a skill", or press
**Build a skill in the chat** under **Skills** at the top of the panel. It asks
what the task is and what a good result looks like, writes the skill, and
shows you the proposed instructions, servers and any card layout. Press
**Keep this skill** to save it or **Discard** to ask for changes.

Try asking the builder to “Turn recipes into ingredient cards. Show the amount
under each ingredient, filter by pantry or produce, and put substitutions
under Details.” It can show cards and a table together. Filters change which
cards you see. Copy, CSV and Send use all rows in the table.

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

**Start a skill or a routine by name:** click **`/`** (or type `/`) in the
message box. A grouped menu appears with **Commands** (**Feedback**, **New
chat**, **Look**, **Select area**, **Model**), **Skills**, and **Routines**;
keep typing to narrow it and press Enter to run one. Tab fills the name in so
you can add more after it, such as `/skill-builder a skill for tidying recipes`.
Typing a skill's name counts as your go-ahead for that request.

**Feedback:** `/feedback` followed by what went well or badly saves your note
on this device, tied to the record of the chat it is about. Nothing is sent
anywhere; download it with the traces under Settings.

**Start a skill on part of a page:** press **Select area**, drag a box, then
press **Skills ▾** in the box and pick one. Picking it counts as your go-ahead
for that request.

A skill can name a tool server as optional. It still works without it.

**Skills**, at the top of the panel, lists every skill, with the tool servers it needs and whether they
are connected. You can switch any skill off. **Add or update a skill from a file** takes
a `SKILL.md` file and shows it to you in full before you keep it; only keep
skills from people you trust.

## Find creators

Open a page for the product, service or place you want to promote.

1. Go to **Tools → Web search with Tavily → Set up**. If Tavily is already listed, open that connection instead.
2. Paste your [Tavily key](https://app.tavily.com/) into **Access token** and press **Connect**. Keep keys out of chat. The server must offer both search and extract.
3. Return to **Chat** and type `/find-creators` with your goal. For example, “Find creators who help couples in Los Angeles plan a weekend at this Joshua Tree rental. Focus on overnight stays.”
4. Read the search brief. It explains who might book and where those customers live. You can specify a different market, language, platform or number of creators.

Tavily receives the searches and public links and may charge credits.
A run can issue up to ten basic search attempts and two extraction requests.
If a search times out, the model can try it once more within that budget.
Other searches can still finish. An account, quota or rate-limit error
stops new requests.
Each search returns at most five results. The skill combines them and
aims for up to **20 distinct creators**. The number of good matches varies.

**Read the cards.** Use **Creators**, **Partners** or **Excluded** to
filter the list. Expand **Evidence and next steps** to see what still
needs checking. A link built from a handle can help you find a profile.
It does not establish who wrote a post. Check the bio, posts and contact
source before reaching out. The skill does not contact people for you.

**Check the export.** The table includes creators with a market, a usable
post sample and at least two supporting post links. A card may still say
audience interest is unconfirmed if comments were unavailable. Keep that
distinction in mind when choosing whom to contact.

Public previews load automatically from supported social sites and their
image hosts. **Cancel loading photos** stops pending previews. Initials
stand in for missing pictures. See the [privacy policy](../PRIVACY.md#skills)
and the [matching criteria](features/find-creators.md#4-verify-audience-fit).

## History

**History** lists every question you asked, with the page, what came back and
the steps taken. You can search it and download it as a file.

Only pages where you asked something are listed, not everything you browse.
You can remove entries, clear the list, or switch history off in Settings.

## Memory

Harness203 keeps short notes that carry over between chats: what worked on a
site ("the guest list only loads as you scroll") and what you prefer ("keep
answers short").

- A note about one website is saved straight away and used only there.
- A note meant for every website is shown to you first for approval.
- Settings lists every note. You can remove them, add your own, or switch
  memory off.

## Using it responsibly

- It can read anything you can see when logged in. That does not make it yours
  to collect. Follow each website's rules, and privacy law where you live,
  before gathering or storing other people's details.
- It is not built to give an unfair edge in live competition against other
  people, and the model is told not to help with that.

## Words used here

| Word | Meaning |
|---|---|
| **LLM, model** | The AI that reads your message and writes the reply. Claude and GPT are models. |
| **Provider** | The company or app that runs the model. |
| **Key** | A code, like a password, that lets Harness203 use your account with a provider. |
| **Extension** | An add-on for Chrome. |
| **Side panel** | The strip at the side of the Chrome window where Harness203 lives. |
| **Routine** | A task you showed once, saved so it can be repeated. |
| **Skill** | Instructions that teach the model one kind of task, such as comparing products. |
| **Tool server** | An outside service that gives the model extra abilities, such as searching your notes. |
