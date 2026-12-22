# Connecting a model to Harness203

[Set up a local model](setup.md#ollama-and-compatible-servers) · [ChatGPT subscription support, #38](https://github.com/mathaix/harness203/issues/38)

## Which connection should we use?

| What the user has | Connection | Status |
|---|---|---|
| Ollama, LM Studio or llama.cpp | Local model → select a server → enter a key if required → Find models | Available in the panel |
| Another Chat Completions server | Custom endpoint → base address and optional key | Available in the panel |
| OpenAI API key | OpenAI → paste a key | Available, billed to the API account |
| ChatGPT subscription | OpenAI sign-in with a local callback and direct Responses requests | [Optional macOS build](#connect-chatgpt-on-macos), tested offline |
| Devin plan | Sandboxed Devin CLI behind a relay helper | [Optional macOS build](#connect-devin-on-macos), tested with one account |
| GitHub Copilot plan | The same kind of helper | [Evaluated](#github-copilot), not built |
| Codex app server | A second agent with its own tools and event stream | Isolated experiment |

Local servers already expose the two operations Pi needs. The panel discovers
models with `GET /models` and streams `POST /chat/completions` to the selected
base URL. Tool calling depends on the model and its server configuration.
A local server can route requests to a cloud model. Check the selected model
before sharing page content.

## Why keep Pi in charge?

The [Codex app server](https://developers.openai.com/codex/app-server/) accepts
threads and turns. In an isolated test with CLI 0.177.4, it offered eight tool
entries including command execution and web search, even with a read-only
sandbox. The test executed none. Forwarding browser content to that second
agent would put those decisions outside `grants.js`.

The preview uses Pi’s Responses adapter for [direct inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference).
Pi’s Codex adapter targets a different backend. Harness203 registers under its own
name and keeps browser actions on the existing path through `grants.js`.

## Connect ChatGPT on macOS

Choose **Settings → Add a provider → ChatGPT subscription → Continue with ChatGPT**.
Sign in and approve plan access with OpenAI. Eligible Plus and Pro accounts
can use their [ChatGPT allowance](https://chatgpt.com/settings/usage).
The **OpenAI** option takes a separate API key and uses API billing.

Your ChatGPT connection works across panels and Chrome restarts. **Edit** opens **Manage usage** and **Reconnect with ChatGPT**. Choose
**Sign out** in Settings to remove the credentials from Keychain and request
revocation. If revocation fails, disconnect the app in ChatGPT Settings.
**Remove** then forgets the local account registration and model list.

If OpenAI asks for a passkey, use the device that holds it. To try another
method, cancel the system passkey prompt and check the options on OpenAI’s
page. If the sign-in expires, close that window and start again from the panel.

### Install once for an unpacked build

This option requires Node.js, Apple's Swift compiler (Xcode Command Line Tools)
and Google Chrome on the same Mac. The standard build omits native messaging.

1. From the project folder, run `npm ci` if needed and `npm run build -- --chatgpt`.
2. In Finder, open `scripts/bridge/Install Harness203.command` once. It registers
   the companion for this user's Chrome and this exact `extension/` folder.
3. Open `chrome://extensions` and reload Harness203. For a new installation
   enable Developer mode and choose **Load unpacked** on `extension/`.

If you upgrade or move Node, run the installer again. Sign out before moving
the extension, removing the companion or uninstalling Harness203. Removing
the extension alone does not remove native files or Keychain items.
The registration is `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.json`.
The installed files live under `~/Library/Application Support/Harness203/<extension-id>/`.

### What the companion does

Chrome launches the [companion](../scripts/bridge/chatgpt.mjs) on demand.
During [sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
it listens on a temporary port on `127.0.0.1` for one callback. Cancellation
or a ten-minute timeout ends the attempt. Other calls read, update or remove
a session in [macOS Keychain](../scripts/bridge/keychain.swift). There is no
background service or Harness203 backend.

The [panel](../src/panel/chatgpt-auth.js) checks the signed account identity,
client, nonce and granted scope. A lock serializes token refresh across tabs.
Only the account registration, model list and lookup ID go into Chrome storage.
Pi sends text and browser tool results directly to OpenAI. The companion never
receives page content or prompts. A plan error never selects an API key.
See [session handling](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
and [plan limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).

## Connect Devin on macOS

Choose **Settings → Add a provider → Devin subscription → Connect Devin** and
sign in on the page that opens. Usage counts toward your Devin plan. This
sign-in belongs to Harness203. It neither reads nor changes the one the Devin
CLI uses in a terminal.

### Install and remove

You need Google Chrome, [Node.js](https://nodejs.org) and the
[Devin CLI](https://docs.devin.ai/cli) 3000.17 or later. Tested with 3000.17.27.

1. Run `npm run build -- --devin`. Add `--chatgpt` to include both plans.
2. In Finder, open `scripts/bridge/Install Devin helper.command`.
3. Open `chrome://extensions` and reload Harness203.

Open the installer again to upgrade the helper. Your sign-in is kept. The
helper has its own registration and folder, so installing, upgrading or
removing it leaves the ChatGPT companion alone.

**Sign out** in Settings deletes the saved sign-in from this Mac. It does not
revoke access on Devin's side, so manage that in Devin. To remove everything,
open `scripts/bridge/Remove Devin helper.command`, then choose **Remove** in
Settings.

### What the helper does

This helper differs from the ChatGPT companion, which handles credentials
only. Devin is an agent with its own loop, so the [helper](../scripts/bridge/devin.mjs)
relays your messages, the page text Devin reads and each tool result.

1. Chrome starts the helper for one request. It starts `devin acp`, which
   speaks the [Agent Client Protocol](https://agentclientprotocol.com).
2. Devin is offered the panel's tools from a server on `127.0.0.1` with a
   random token that lasts for one request.
3. Each tool call goes to the panel, which decides through `grants.js`, asks
   you where it must and carries out the action. The helper decides nothing.
4. Stop, closing the panel or finishing the reply ends Devin and deletes its
   temporary files.

Devin's own tools are contained in three ways:

- **Settings:** shell, web, file writing and subagent tools are denied, and
  settings from other coding tools are ignored. Devin may read one place: the
  temporary folder where it saves a tool result too long to show at once.
- **macOS sandbox:** Devin cannot start another program, read files in user
  folders or write outside its temporary folder.
- **Relay:** any other tool call, apart from listing Harness203's own tools,
  ends the request.

**Known limits.** The sandbox does not restrict the network, because Devin
needs it to reach its service. The sign-in is a file only your account can
read, not a Keychain item. Pictures of the page are not available. Each
message starts a new Devin session and sends the conversation again.

### Checked with a real account

On December 21, 2026, with CLI 3000.17.27 and the SWE-2 High model on a local
test page: sign-in, model list, a page read, an approved click, a declined
click and Stop. Asked directly, Devin's shell tool and a read of a system file
were refused and the request ended. Quota, an expired sign-in and other plans
were tested only offline. We have not confirmed how Devin counts this usage.

## GitHub Copilot

Issue [#48](https://github.com/mathaix/harness203/issues/48) asks for Copilot
to be evaluated first. This is from its documentation. Nothing was run.

| Question | Finding |
|---|---|
| Supported connection | [`copilot --acp --stdio`](https://docs.github.com/en/copilot/reference/acp-server), the protocol the Devin helper uses. It is in public preview. |
| Supported sign-in | [An OAuth app](https://docs.github.com/en/copilot/how-tos/copilot-sdk/authenticate-copilot-sdk/authenticate-copilot-sdk) registered for Harness203, whose user token is passed to Copilot. The CLI's own token must not be reused. |
| Isolation | [`--available-tools`](https://docs.github.com/en/copilot/how-tos/copilot-cli/allowing-tools) removes every tool not listed. The macOS sandbox would apply too. |
| Still needed | The OAuth app, an authorized Copilot account and the same checks on a test page. |

## Reproduce the offline checks

| Command | What it proves |
|---|---|
| `npm run build` then `node test/onboarding.mjs` | The built panel discovers simulated local models, tests without page content, starts a chat and respects Stop, decline and approval. |
| `npm run build -- --chatgpt` then `node test/chatgpt-plan.mjs` | On macOS, Chrome starts a test companion, stores simulated credentials in Keychain, streams a Pi turn, checks approval, restarts, reuses the session in two tabs and signs out without switching billing. |
| `npm run build -- --devin` then `node test/devin-plan.mjs` | On macOS, the real helper and sandbox run a scripted agent. It covers setup and recovery messages, a page read, decline, Stop, an approved click, blocked file and program access, quota, helper upgrade, sign-out and removal, at 320 and 360 px. |
| `node test/chatgpt-callback.mjs` | A real loopback listener accepts one matching callback, handles denial, refuses an account mismatch and closes on cancellation. |
| `node test/codex-app-server.mjs` | An installed Codex CLI streams a turn from a simulated Responses endpoint and interrupts a second one. Uses temporary empty home directories and stdio. |

Before wider release, confirm extension eligibility, registration, consent,
account switching, refresh and revocation with OpenAI. With an authorized test account, check a
streamed reply, a read from an explicitly selected tab and an approved click,
then repeat with decline and Stop. Verify which plan paid for the request.
None of the offline checks uses a ChatGPT or Devin account.
