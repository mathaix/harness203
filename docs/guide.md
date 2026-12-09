# Using Harness203

[← Back to the README](../README.md)

Everything the panel does, feature by feature.

**Contents:** [The basics](#the-basics) · [Getting lists out of a page](#getting-lists-out-of-a-page) · [Routines](#routines-repeating-a-task) · [Skills](#skills-know-how-for-one-kind-of-task) · [History](#history) · [Memory](#memory) · [Using it responsibly](#using-it-responsibly) · [Words used here](#words-used-here)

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

Each tab has its own panel and its own conversation. Press the Harness203
button on a tab to open a panel for it. That panel works only on that tab, and
carries on there while you look at another one. The conversation stays with the
tab from page to page. It lasts while that tab's panel stays open; History
keeps your questions and answers after that.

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

**Skill builder** comes built in. Ask in the chat to "build a skill", or press
**Build a skill in the chat** under **Skills** at the top of the panel. It asks
what the task is and what a good result looks like, writes the skill, and
shows you all of it. Nothing is kept until you press **Keep this skill**;
**Discard** lets you say what to change.

**It reads only what it needs.** The assistant keeps an index of the page in
your browser and has the model search it, the way a programmer searches code,
so the model is sent the matching lines and not the whole page. Lists go
straight into a table without passing through the model. This costs several
times fewer tokens; [ARCHITECTURE.md](../ARCHITECTURE.md) explains how it works.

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
are connected. You can switch any skill off. **Add a skill from a file** takes
a `SKILL.md` file and shows it to you in full before you keep it; only keep
skills from people you trust.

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
