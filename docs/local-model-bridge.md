# Connecting a model to Harness203

[Set up a local model](setup.md#ollama-and-compatible-servers) · [ChatGPT subscription support, #38](https://github.com/mathaix/harness203/issues/38)

## Which connection should we use?

| What the user has | Connection | Status |
|---|---|---|
| Ollama, LM Studio or llama.cpp | OpenAI-compatible → select the server → enter a key if required | Available in the panel |
| Gemini Nano | [Choose Gemini Nano](setup.md#use-gemini-nano-in-chrome) | On supported Chrome devices |
| Apple Intelligence | [Test the Apple helper](setup.md#use-apple-intelligence-on-mac) | Store edition on Apple silicon with macOS 26 or later |
| Another Chat Completions server | OpenAI-compatible → Custom URL → base address and optional key | Available in the panel |
| OpenAI API key | OpenAI → paste a key | Available, billed to the API account |
| ChatGPT subscription | OpenAI sign-in with a local callback and direct Responses requests | [Mac companion](#connect-chatgpt-on-macos) for Store and unpacked builds |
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

Harness203 uses Pi’s Responses adapter for [direct inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference).
Pi’s Codex adapter targets a different backend. Harness203 registers under its own
name and keeps browser actions on the existing path through `grants.js`.

## Connect ChatGPT on macOS

Install the companion for your [Chrome Web Store](#install-for-the-chrome-web-store) or [unpacked](#install-once-for-an-unpacked-build) installation first. Choose **Settings → Add a provider → ChatGPT subscription → Continue with ChatGPT**.
Sign in and approve plan access with OpenAI. Eligible accounts
can use their [ChatGPT allowance](https://chatgpt.com/settings/usage).
The **OpenAI** option takes a separate API key and uses API billing.

Your ChatGPT connection works across panels and Chrome restarts. **Edit** opens **Manage usage** and **Reconnect with ChatGPT**. Choose
**Sign out** in Settings to remove the credentials from Keychain and request
revocation. If revocation fails, disconnect the app in ChatGPT Settings.
**Remove** then forgets the local account registration and model list.

If OpenAI asks for a passkey, use the device that holds it. To try another
method, cancel the system passkey prompt and check the options on OpenAI’s
page. If the sign-in expires, close that window and start again from the panel.

### Install for the Chrome Web Store

For **ChatGPT subscription** on Mac, you’ll need [Node.js](https://nodejs.org/) 22.19 or newer and Apple’s Command Line Tools for Xcode. API keys, Gemini Nano and OpenAI-compatible servers work without this companion.

1. [Download the Harness203 source ZIP](https://github.com/mathaix/harness203/archive/refs/heads/main.zip) and unzip it.
2. Double-click **Install ChatGPT for Chrome.command** in the extracted folder. Wait for the message to return to Harness203.
   If macOS blocks the file, verify the ZIP came from this repository before choosing **System Settings → Privacy & Security → [Open Anyway](https://support.apple.com/en-us/102445)**.
3. In Harness203, choose **ChatGPT subscription → Continue with ChatGPT**. Allow Chrome to connect, then sign in with OpenAI.

The installer registers the official Store extension for your macOS user. Run it again if you move Node.

**Apple Intelligence** requires a separate helper. Only a [developer test build](../scripts/bridge/mac/README.md#build-and-verify) is available. There is no signed public installer yet.

### Remove the Store companion

Sign out of ChatGPT in Harness203, then quit Chrome. In Finder, choose **Go → Go to Folder** and remove only these two items from the source installation.

- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.store.json`
- `~/Library/Application Support/Harness203/hpheplhncejknajfdemooicnoafnligl/`

For the developer test package, follow the [system installation removal instructions](../scripts/bridge/mac/README.md#what-gets-installed).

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

## Reproduce the offline checks

| Command | What it proves |
|---|---|
| `npm run build` then `node test/onboarding.mjs` | The built panel discovers simulated local models, tests without page content, starts a chat and respects Stop, decline and approval. |
| `npm run build -- --store` or `npm run build -- --chatgpt`, then `node test/chatgpt-plan.mjs` | On macOS, Chrome starts a test companion, stores simulated credentials in Keychain, streams a Pi turn, checks approval, restarts, reuses the session in two tabs and signs out without switching billing. |
| `node --test test/store-companion.mjs` | On macOS, the Store installer registers the official extension in a temporary home folder and leaves other registrations alone. |
| `node test/chatgpt-callback.mjs` | A real loopback listener accepts one matching callback, handles denial, refuses an account mismatch and closes on cancellation. |
| `node test/codex-app-server.mjs` | An installed Codex CLI streams a turn from a simulated Responses endpoint and interrupts a second one. Uses temporary empty home directories and stdio. |

Before wider release, confirm extension eligibility, registration, consent,
account switching, refresh and revocation with OpenAI. With an authorized test account, check a
streamed reply, a read from an explicitly selected tab and an approved click,
then repeat with decline and Stop. Verify which plan paid for the request.
None of the offline checks uses a ChatGPT account.
