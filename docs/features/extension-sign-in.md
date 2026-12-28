# HarnessCloud first cut — extension sign-in

For the invited staging build, run `node build.mjs --cloud-staging` and load `extension/` in Chrome.

**Success means I sign in once, see what my account holds, and get back to where I was in one click.** After Google's window closes, the Cloud account opens in a tab beside the page I was on (owner decision, 2026-12-27; this replaces the earlier "no account tab" rule). Someone with no model yet lands on model setup; everyone else lands on the overview. "Back to Harness203" on that page brings the original tab, and the panel with it, to the front. A panel that only picks its saved session back up opens nothing.

The account page signs in on its own, so Google's account chooser appears a second time there. See "Known gaps".

## Two ways in

**First use.** After the existing terms step, if there’s no model or saved session, show the following directly in the side panel. One click starts Google sign-in.

> **Harness203 Cloud**
>
> Sync your chats and saved work across browsers. Free for 14 days.
>
> What’s synced? *(expands to the full list, the staging host, and what stays on this device)*
>
> **Continue with Google**
>
> Use without an account

**Already working.** Keep **Sign in** visible in the header. It opens the same disclosure and Google button in a small menu over the current view. Use **Not now** to dismiss it. Escape and clicking outside do the same. Never open History or Settings as part of sign-in.

## What syncs

Five parts, and no other switches (owner decisions, 2026-12-27 and 2026-12-28):

1. **Workspace.** Chats with their tables and sources, saved documents, memory notes, skills and routines sync as one unit while signed in. **Stop syncing** keeps a single chat on this device.
2. **Model keys and tool servers.** Off until the person turns them on under **Sync & privacy** on the account page, because the service can decrypt them. While off, the account menu says **Model keys and tool servers are not synced.** with a link there. Keys already in this browser or the account stay where they are.
3. **Activity runs.** Off until the person agrees on the account page.
4. **Snaps and files harness203 saves.** Off until the person turns on **Also save snaps and files harness203 saves** in the account menu or agrees on the account page. One choice for the account. It says that a snap can show anything on the screen.
5. **Pause sync on this browser.** One switch in the account menu, for every panel of this browser profile. Nothing is sent or fetched; new work waits here and goes up when the switch is turned off. Runs started while paused stay on this device for good. The pause survives a restart and is lifted by signing out.

The account menu link opens `/account/?section=sync`.

## Coming back from Google

| Outcome | Panel behavior |
|---|---|
| Signed in | Close the menu automatically. Replace **Sign in** with the account initial. Show the email and **Sign out** when clicked. Restore the draft, cursor, selection and scroll position. A chat started locally stays local unless explicitly saved. |
| First use, model available | Go straight to Chat with the composer focused. |
| First use, no model | Wait for the first sync to finish. Offer **Connect a model** once, only if needed. |
| Cancelled | Return to the prior view. Keep local use available. No error banner or automatic retry. |
| Failed | Keep one short reason and **Try again** beside the Google button. For an uninvited account, offer **Use another account**. |
| Returning user | Restore the session quietly across panels and Chrome restarts. The header shows the account initial from the first moment, never **Sign in**. |
| Returning user, service unreachable | Keep the initial and local work. The menu shows the email, says that sync resumes by itself, and offers **Retry** and **Sign out**. Retry in the background. Never offer Google. |
| Session ended | Show **Sign in** again with one reason and **Sign in again** in the menu. No sales text. |

While Google is open, show **Finish in the Google window.** in the menu and **Signing in…** in the header, and prevent duplicate launches, in this panel and in every other one. A second panel says that a Google window is already open and signs in by itself when the first finishes. After a first sign-in, say who signed in and that saved work is arriving until Chat is ready. Announce status to screen readers. Never send work or credentials before the account is verified. Keep login success separate from sync status.

## Manual checks

- [ ] Fresh profile reaches Google in one click after terms. Existing users reach Google in two clicks from any panel view.
- [ ] Cancel, fail and retry with a half-written message. The draft survives and nothing is sent twice.
- [ ] Successful login closes the menu and opens the Cloud account in a tab beside the page; “Back to Harness203” returns to that page. A second panel and a Chrome restart restore the same account without a prompt.
- [ ] Local setup works without contacting HarnessCloud. Sign-out updates every panel and explains that keys in this profile stay usable.
- [ ] With keys off, a second browser gets chats but no keys, and the menu says so. Turn them on under **Sync & privacy**: they arrive. Turn them off: both browsers keep theirs.
- [ ] Pause with two panels open: both say so at once. Save a document, restart Chrome, turn the pause off: it syncs once.

## Known gaps

- **Second Google chooser.** The extension's session is not handed to the account page, so the page asks Google again. Nothing here passes a session between the two.
- **The way back needs the panel alive.** `src/panel/cloud/account-tab.js` listens from the panel that opened the tab. If that panel was closed, the page says to close the tab instead.
