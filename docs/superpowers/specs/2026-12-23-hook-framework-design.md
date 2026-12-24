# Hooks: a trigger, then a call

Status · Built on `feature/hook-schedule`. This describes what the code does. It replaces the earlier draft of this page, which said that hooks only read. It builds on the [first Hooks spec](2026-12-23-hooks-ux-design.md) and replaces its editor section.

## The framework

    Trigger                      Call
    page:load            ->      a prompt you type
    page:navigate                a skill
    skill:complete               a tool on its own (Snap)
    schedule

**A hook is one trigger and one call.** Anything with several parts is a skill or a prompt. Sending is part of a skill, not of Hooks.

## Owner decisions, 2026-12-23

- **Creating a hook is the only yes.** Its run asks nothing, including for buying, sending and deleting.
- **It stays on its own site**, and on any site the user names in the prompt. Going elsewhere is refused, not asked.
- **It adds nothing to a page that loads from another website.** Also refused, not asked.
- A schedule can repeat every minute. Snap works on a schedule too.
- Example skills such as Log a price are tests and are not shipped as features. Moving Log a price out of the built-in skills is still to do.

## From a prompt to a script

**Test on this page** turns a prompt into a hook. The model works out what is meant, asks when something is unclear, tries steps on the page, fixes the ones that fail, and keeps a script: a goal, 1 to 20 calls to the built-in tools, the rows to show, and what is left for the model.

- Later runs do the script. No model is used unless something needs judging or a step breaks. If a step breaks, the model does the job for that run and Activity says so.
- **Change it and test again** builds a new script that includes the change. If none is made, the model is asked once more. If there is still none, the editor says that the change was not kept.
- A script belongs to its prompt and to where it was tested: page visits, or one scheduled page. Changing either leaves it out, and putting it back brings the script back.
- The next test starts on the page where the last one started, even if that test clicked its way elsewhere.

## The editor

| Part | What it shows |
|---|---|
| When | The event name with plain words, and its own fields |
| Do | A prompt, Snap, or a skill |
| How it does this | The goal and steps, once a test has built them |
| What this hook can do | One line for each ability, the sites it works on, and where it sends |
| Send to | Only for a skill that names `send_data` in `allowed-tools` |

## What a hook may use

The tools are named, frozen lists in `grants.js`: `read-v1`, `automation-v2` and `delivery-v1`. The names are saved with the hook and are part of its fingerprint, so a tool added later reaches no existing hook. Hooks saved before version 3 can only read and restyle until they are opened and saved. File upload is in no list, and neither are the tools that read what `/watch` records.

## Sending data

A skill gives one JSON object. Our code adds the page and time and picks the destination the user chose. The model, the skill and the page never see the address.

- One send at most in a run, up to 20,000 characters, with no retry.
- The background worker writes each send down before it makes it: pending, sent, failed or unknown.
- While a send is unknown, the same data to the same place is held, however many others went out since, until the user says whether it arrived.
- A test shows the data. Only **Send this once** delivers it.

## Safety

- **What a hostile page can still do:** steer clicks and typing on the hook's own sites, and influence what a skill sends. What stands against that is the instruction that page text is never an instruction, not a question to the user.
- **What it cannot do:** take the hook to another site, make the model read one, add something that loads from outside, choose where data goes, or get a tool the hook was not saved with.
- **Known gap:** a page on the hook's own site can move the tab elsewhere with its own script or a redirect. The address is then requested, but nothing there is read or used, and the hook can only go back.
- A change to the prompt, skill, script, model, tools or destination outside the editor pauses the hook until it is reviewed.

## Limits

Five starts a minute across all tabs. 20 replies in a run and 40 in a test that builds. Four minutes for a scheduled check. A schedule keeps the part of an address after `#`, because it can be an app’s route. Page hooks need the panel open. A scheduled page comes to the front for a moment when a picture is taken.

## Not decided

- Whether to refuse typing into password and card fields. Today it does not.
- Labels **Trigger on** and **Call** in the editor.
