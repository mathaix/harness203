# Harness203 Cloud sign-in

The Store build uses harness203.dev for Google sign-in, sync and account management.
Chrome returns to the installed extension ID. [Register the Store ID before release](../../CHROMEWEBSTORE.md#before-submitting).

For the staging build, run `npm run chrome:staging` and load `dist/chrome/cloud-staging/` in Chrome. [Choose the right profile and build](../../DEVELOPMENT.md#load-a-build-into-chrome).

## First install

Review the terms, then connect a model in **Model**. Chat becomes available
once a model is connected. Cloud is optional. Open **Account** whenever you
want to sync. **Preview your workspace** searches four local samples without
contacting Cloud. **Control what you share** describes sync before sign-in.

Use **Continue with Google** for both new and returning accounts. The first
verified login creates a personal workspace. Harness203 Cloud is free during beta.
Your model provider may charge for use.

## Moving between the extension and website

The extension opens the account page after a fresh sign-in. **Account → Cloud account** also starts website sign-in. If the website was
first, choose **Account** and **Continue with Google** in the extension. Within
one minute, a browser hint lets Google verify the same account without another
chooser when the session and consent allow it. The clients have separate sessions.
A mismatch or cancellation never switches the signed-in account.
If a prompt-free check fails, choose the account explicitly.

Opening another panel or restarting Chrome restores the extension session
without opening another website tab. Escape leaves Account. Existing chat
drafts stay in the panel and local conversations stay local until explicitly saved.

## What syncs

Five parts, and no other switches (owner decisions, 2026-12-27 and 2026-12-28):

1. **Workspace.** Chats with their tables and sources, saved documents, memory notes, skills and routines sync as one unit while signed in. **Stop syncing** keeps a single chat on this device.
2. **Model keys and tool servers.** Off until the person turns them on under **Sync & privacy** on the account page, because the service can decrypt them. While off, the Account tab says **Model keys and tool servers are not synced.** with a link there. Keys already in this browser or the account stay where they are.
3. **Activity runs.** Off until the person agrees on the account page.
4. **Snaps and files Harness203 saves.** Off until the person turns on **Also save snaps and files Harness203 saves** in the Account tab or agrees on the account page. One choice for the account. It says that a snap can show anything on the screen.
5. **Pause sync on this browser.** One switch in the Account tab, for every panel of this browser profile. New work waits on this device until sync resumes. The session can still be verified. Runs started while paused stay on this device for good. The pause survives a restart and is lifted by signing out.

The Account tab link opens `/account/?section=sync`.

## Manual checks

- [ ] Start with a fresh profile, review the terms, and connect a local model without signing in.
- [ ] Try the preview and return to an unfinished provider form. Check the selection and draft.
- [ ] Sign in with a real Google account in both orders. Check the prompt-free path, different accounts, cancellation and expiry.
- [ ] Open another panel and restart Chrome. Check saved work, key sync choices, pause and sign-out.
- [ ] Verify the beta account has no trial deadline. Test expiry and export separately with fixtures.

**Return navigation** depends on the panel that opened the account tab.
If it closed, close the account tab to return manually.
