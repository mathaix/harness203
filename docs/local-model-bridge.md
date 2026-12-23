# Connect a model

Harness203 needs a model to answer you. Use an account you already have, or run one on your computer.

<a id="which-connection-should-we-use"></a>
## Which connection should I use?

| You have | Choose in Settings → Add a provider | Who bills you |
|---|---|---|
| A Claude, OpenAI or Gemini API key | That provider, then paste the key | The provider, for what you use |
| An OpenRouter account | **OpenRouter**, then sign in or paste a key | OpenRouter |
| A ChatGPT plan and a Mac | **ChatGPT subscription**, after a [one-time setup](#connect-chatgpt-on-macos) | Your plan |
| Ollama, LM Studio or llama.cpp | **Local model**, pick the server, then **Find models** | No one, if the model runs on your computer |
| Another OpenAI-compatible server | **Custom endpoint**, then its address and any key | That service |

[Step-by-step help for each provider →](setup.md#5-connect-a-model)

**Local models.** Harness203 needs a model that can use tools, and smaller ones often struggle. Some local servers can pass requests to a cloud model, so check the model you picked before sharing page content.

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

This one-time setup is for Google Chrome on macOS. You need [Node.js](https://nodejs.org/) 22.19 or newer and Apple’s Command Line Tools for Xcode. Only the ChatGPT subscription option needs this helper.

1. Open `chrome://extensions`. Enable Developer mode to see extension IDs. Copy the 32-letter ID of **Harness203: Open-Source AI Browser Agent** installed from the Store. Use only the ID from your own installation. You can turn Developer mode off again.
2. Get the [Harness203 source](https://github.com/mathaix/harness203) from **Code → Download ZIP** and unzip it. Open Terminal in the extracted project folder. No extension build or npm install is needed.
3. Replace `YOUR_EXTENSION_ID` with the ID you copied and run this command.

   ```sh
   node scripts/bridge/install-chatgpt.mjs --store-id YOUR_EXTENSION_ID
   ```

4. Return to **ChatGPT subscription → Continue with ChatGPT**. Allow Chrome to communicate with the companion. Sign in on OpenAI’s page. Declining leaves all other providers available.

OpenAI’s [sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) requires a temporary callback on this Mac. The companion receives that code and manages tokens in Keychain. Chrome starts it on demand. No background server needs to stay running.

If you move Node, repeat the install. To uninstall, **sign out in Harness203 first**, quit Chrome, then remove only these items from your user Library, replacing the ID below with your own.

- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.store.json`
- `~/Library/Application Support/Harness203/YOUR_EXTENSION_ID/`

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

The companion handles sign-in and keeps your ChatGPT tokens in macOS Keychain. It never receives your prompts or page content, which go straight to OpenAI. If your plan reports an error, Harness203 doesn’t switch to a saved API key.

<details>
<summary>Sign-in, Keychain and session details</summary>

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

</details>

## For developers

A local server needs two operations: `GET /models` to list models, and `POST /chat/completions` to stream replies.

<a id="why-keep-pi-in-charge"></a>

<details>
<summary>Why Harness203 doesn’t use the Codex app server</summary>

The [Codex app server](https://developers.openai.com/codex/app-server/) accepts
threads and turns. In an isolated test with CLI 0.177.4, it offered eight tool
entries including command execution and web search, even with a read-only
sandbox. The test executed none. Forwarding browser content to that second
agent would put those decisions outside `grants.js`.

Harness203 uses Pi’s Responses adapter for [direct inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference).
Pi’s Codex adapter targets a different backend. Harness203 registers under its own
name and keeps browser actions on the existing path through `grants.js`.

</details>

### Reproduce the offline checks

| Command | What it proves |
|---|---|
| `npm run build` then `node test/onboarding.mjs` | The built panel discovers simulated local models, tests without page content, starts a chat and respects Stop, decline and approval. |
| `npm run build -- --store` or `npm run build -- --chatgpt`, then `node test/chatgpt-plan.mjs` | On macOS, Chrome starts a test companion, stores simulated credentials in Keychain, streams a Pi turn, checks approval, restarts, reuses the session in two tabs and signs out without switching billing. |
| `node test/chatgpt-callback.mjs` | A real loopback listener accepts one matching callback, handles denial, refuses an account mismatch and closes on cancellation. |
| `node test/codex-app-server.mjs` | An installed Codex CLI streams a turn from a simulated Responses endpoint and interrupts a second one. Uses temporary empty home directories and stdio. |

<details>
<summary>Checks to make with a real ChatGPT account before a release</summary>

Before wider release, confirm extension eligibility, registration, consent,
account switching, refresh and revocation with OpenAI. With an authorized test account, check a
streamed reply, a read from an explicitly selected tab and an approved click,
then repeat with decline and Stop. Verify which plan paid for the request.

</details>

None of the offline checks above uses a ChatGPT account.
