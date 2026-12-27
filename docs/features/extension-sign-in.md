# HarnessCloud first cut — extension sign-in

For the invited staging build, run `node build.mjs --cloud-staging` and load `extension/` in Chrome.

**Success means I sign in once and carry on where I was.** The only window that opens is Google’s. No welcome tab, account dashboard, separate registration or success screen.

## Two ways in

**First use.** After the existing terms step, if there’s no model or saved session, show the following directly in the side panel. One click starts Google sign-in.

> **Pick up where you left off**
>
> Bring your chats and model connections to this browser.
>
> Signing in syncs new chats, tables, sources, saved documents and new notes with staging.harness203.dev. HarnessCloud can decrypt your existing and new API keys and tool server credentials to sync them.
>
> **Continue with Google**
>
> Connect a model without an account

**Already working.** Keep **Sign in** visible in the header. It opens the same disclosure and Google button in a small menu over the current view. Use **Keep working locally** to dismiss it. Escape and clicking outside do the same. Never open History or Settings as part of sign-in.

## Coming back from Google

| Outcome | Panel behavior |
|---|---|
| Signed in | Close the menu automatically. Replace **Sign in** with the account initial. Show the email and **Sign out** when clicked. Restore the draft, cursor, selection and scroll position. A chat started locally stays local unless explicitly saved. |
| First use, model available | Go straight to Chat with the composer focused. |
| First use, no model | Wait for connection sync to finish. Offer **Connect a model** once, only if needed. |
| Cancelled | Return to the prior view. Keep local use available. No error banner or automatic retry. |
| Failed | Keep one short reason and **Try again** beside the Google button. For an uninvited account, offer **Choose another account**. |
| Returning user | Restore the session quietly across panels and Chrome restarts. A temporary network failure keeps local work available. Only ask for Google again when the session has ended. |

While Google is open, show **Waiting for Google…** and prevent duplicate launches. Announce status to screen readers. Never send work or credentials before the account is verified. Keep login success separate from sync status.

## Manual checks

- [ ] Fresh profile reaches Google in one click after terms. Existing users reach Google in two clicks from any panel view.
- [ ] Cancel, fail and retry with a half-written message. The draft survives and nothing is sent twice.
- [ ] Successful login closes the menu. No extra tab opens. A second panel and a Chrome restart restore the same account without a prompt.
- [ ] Local setup works without contacting HarnessCloud. Sign-out updates every panel and explains whether synced keys remain usable in this profile.
