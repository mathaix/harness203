# Connecting a model to Harness203

[Set up a local model](setup.md#ollama-and-compatible-servers) · [ChatGPT subscription support, #38](https://github.com/mathaix/harness203/issues/38)

## Which connection should we use?

| What the user has | Connection | Status |
|---|---|---|
| Ollama, LM Studio or llama.cpp | Local model → select a server → enter a key if required → Find models | Available in the panel |
| Another Chat Completions server | Custom endpoint → base address and optional key | Available in the panel |
| OpenAI API key | OpenAI → paste a key | Available, billed to the API account |
| ChatGPT subscription | OpenAI sign-in with a local callback and direct Responses requests | [Mac companion](#connect-chatgpt-on-macos) for Store and unpacked builds |
| Codex app server | A second agent with its own tools and event stream | Isolated experiment |

Local servers already expose the two operations Pi needs. The panel discovers
models with `GET /models` and streams `POST /chat/completions` to the selected
base URL. Tool calling depends on the model and its server configuration.
A local server can route requests to a cloud model. Check the selected model
before sharing page content.

## Connect ChatGPT on macOS

Use this to pay for chats with a ChatGPT subscription instead of an API key. It needs Google Chrome on a Mac and a small helper, the companion, installed once.

1. [Install the companion](#install-for-the-chrome-web-store).
2. In Harness203, choose **Settings → Add a provider → ChatGPT subscription → Continue with ChatGPT**.
3. Allow Chrome to talk to the companion, then sign in on OpenAI’s page and approve plan access.

Chats then use your [ChatGPT allowance](https://chatgpt.com/settings/usage). The sign-in lasts across panels and Chrome restarts. The **OpenAI** option is different: it takes an API key and bills your API account.

| If you want to | Do this |
|---|---|
| Check usage or sign in again | **Settings → Edit** beside **ChatGPT subscription** |
| Sign out | **Sign out** in Settings. This removes the sign-in from Keychain and asks OpenAI to revoke it |
| Finish after a failed revoke | Disconnect the app in ChatGPT’s own settings, then choose **Remove** |
| Use a passkey | Use the device that holds it, or cancel the system prompt to see OpenAI’s other options |
| Recover from an expired sign-in | Close that window and start again from the panel |

### Install for the Chrome Web Store

You need a Mac, Google Chrome and [Node.js](https://nodejs.org/) 22.19 or newer. Nothing else.

**With a coding agent.** Paste this into an agent that can run commands on your Mac, such as Claude Code or Codex. Read each command before you approve it.

```text
Install the Harness203 ChatGPT companion on this Mac.
1. Check that this is macOS and that `node --version` is 22.19 or newer. If not, stop and tell me what to install.
2. In a new temporary folder run: curl -fsSL https://github.com/mathaix/harness203/releases/download/v0.2.1/harness203-companion-macos.tar.gz | tar -xz
3. In that folder run: node harness203-companion/install-chatgpt.mjs --store
4. Check that "~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.store.json" exists, then delete the temporary folder.
Change nothing else, and tell me what you did.
```

**By hand.** Open Terminal and run these two lines.

```sh
cd "$(mktemp -d)" && curl -fsSL https://github.com/mathaix/harness203/releases/download/v0.2.1/harness203-companion-macos.tar.gz | tar -xz
node harness203-companion/install-chatgpt.mjs --store
```

When it prints “Installed the Harness203 companion”, go back to Harness203 and choose **Continue with ChatGPT**. Saying no to Chrome’s question leaves every other provider working.

**If you move or upgrade Node,** run the install again.

**To uninstall,** sign out in Harness203 first, quit Chrome, then delete these two items from your user Library:

- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.store.json`
- `~/Library/Application Support/Harness203/hpheplhncejknajfdemooicnoafnligl/`

The download holds the companion’s source and its Keychain helper, built from [keychain.swift](../scripts/bridge/keychain.swift) by this repository’s release workflow. OpenAI’s [sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) needs a temporary callback on this Mac. The companion receives it and keeps the sign-in in Keychain. Chrome starts it only when needed, so nothing runs in the background.

### Install once for an unpacked build

This option requires Node.js, Apple's Swift compiler (Xcode Command Line Tools)
and Google Chrome on the same Mac. The default unpacked build omits native messaging.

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

## Why keep Pi in charge?

The [Codex app server](https://developers.openai.com/codex/app-server/) accepts
threads and turns. In an isolated test with CLI 0.177.4, it offered eight tool
entries including command execution and web search, even with a read-only
sandbox. The test executed none. Forwarding browser content to that second
agent would put those decisions outside `grants.js`.

Harness203 uses Pi’s Responses adapter for [direct inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference).
Pi’s Codex adapter targets a different backend. Harness203 registers under its own
name and keeps browser actions on the existing path through `grants.js`.

## Reproduce the offline checks

| Command | What it proves |
|---|---|
| `npm run build` then `node test/onboarding.mjs` | The built panel discovers simulated local models, tests without page content, starts a chat and respects Stop, decline and approval. |
| `npm run build -- --store` or `npm run build -- --chatgpt`, then `node test/chatgpt-plan.mjs` | On macOS, Chrome starts a test companion, stores simulated credentials in Keychain, streams a Pi turn, checks approval, restarts, reuses the session in two tabs and signs out without switching billing. |
| `node test/chatgpt-callback.mjs` | A real loopback listener accepts one matching callback, handles denial, refuses an account mismatch and closes on cancellation. |
| `node test/codex-app-server.mjs` | An installed Codex CLI streams a turn from a simulated Responses endpoint and interrupts a second one. Uses temporary empty home directories and stdio. |

Before wider release, confirm extension eligibility, registration, consent,
account switching, refresh and revocation with OpenAI. With an authorized test account, check a
streamed reply, a read from an explicitly selected tab and an approved click,
then repeat with decline and Stop. Verify which plan paid for the request.
None of the offline checks uses a ChatGPT account.
