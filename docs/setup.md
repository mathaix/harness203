# Set up Harness203

[← Back to the README](../README.md)

Building Harness203 from source takes about ten minutes. If you already have the extension installed, [connect a model](#5-connect-a-model).

**Contents:** [What you need](#what-you-need) · [1. Install Node.js](#1-install-nodejs) · [2. Download](#2-download-harness203) · [3. Get it ready](#3-get-it-ready) · [4. Add it to Chrome](#4-add-it-to-chrome) · [5. Connect a model](#5-connect-a-model) · [Updating](#updating)

## What you need

- **Google Chrome 116** or newer.
- **A model to connect.** Choose an available on-device model, a hosted provider or a compatible server.

## 1. Install Node.js

Node.js is a free program that Harness203 needs once, to get itself ready.
Download it from [nodejs.org](https://nodejs.org) and install it like any other
program. Choose version **22.19 or newer**.

## 2. Download Harness203

1. On the [Harness203 repository page](https://github.com/mathaix/harness203), press the green **Code** button, then
   **Download ZIP**.
2. Open the downloaded file to unpack it. You get a folder called
   `harness203-main`.
3. Move that folder somewhere you will keep it, such as Documents. Chrome uses
   this folder every time it starts, so do not delete it afterwards.

## 3. Get it ready

Open a terminal in the `harness203-main` folder:

- **On a Mac:** open the Terminal app, type `cd` followed by a space, drag the
  folder into the Terminal window, and press Enter.
- **On Windows:** open the folder, right-click an empty area inside it, and
  choose **Open in Terminal**.

Then type these two lines, pressing Enter after each one:

```
npm ci
npm run build
```

The first takes a minute or two. When the second one prints "Done", you can
close the terminal.

## 4. Add it to Chrome

Type `chrome://extensions` in Chrome’s address bar and press Enter. Turn on **Developer mode** at the top right. Select **Load unpacked** at the top left.

<img src="images/chrome-extensions.png" width="100%" alt="Chrome Extensions toolbar with the Developer mode switch enabled and Load unpacked available.">

<table>
  <tr>
    <td valign="top">
      <p><b>Select the folder.</b> Inside <code>harness203-main</code> (or <code>harness203</code> if you used Git), choose <code>extension/</code>. This is the folder containing <code>manifest.json</code>. Keep it in place after installation.</p>
      <img src="images/extension-folder.svg" width="100%" alt="Project folder with the extension subfolder highlighted and manifest.json inside it.">
      <p><b>Open Harness203.</b> Visit a website you trust. Click the puzzle-piece icon in Chrome’s toolbar and choose Harness203. Use the pin beside its name for easier access next time.</p>
      <p>Read the terms and, if you agree, select <b>I agree &amp; continue</b>.</p>
    </td>
    <td width="285" valign="top"><a href="images/welcome.png"><img src="images/welcome.png" width="100%" alt="Welcome screen with links to Terms of Service and Privacy Policy and an I agree and continue button."></a></td>
  </tr>
</table>

## 5. Connect a model

Choose where your questions and relevant page content will go.

<table>
  <tr>
    <td width="305" valign="top"><img src="images/provider-setup.png" width="100%" alt="Connect a model with OpenRouter sign-in selected, plus four other providers and a custom endpoint"></td>
    <td width="305" valign="top"><img src="images/gemini-setup.png" width="100%" alt="Google Gemini selected with a Google AI Studio key link and an empty API key field"></td>
  </tr>
</table>

**Using the Store build?** Connect a model to open Chat. [Harness203 Cloud](features/extension-sign-in.md) sign-in is optional.

**Using the default source build?** Choose **Skip for now** to explore
Skills and Tools without sending a model request. Return to **Chat → Connect
a model** when you’re ready. To add another provider later, open **Settings →
Add a provider** or select a provider name in [Docs → Getting started](guide.md#your-first-chat).

| Provider | Next step |
|---|---|
| <img src="../static/icons/providers/openrouter.svg" width="18" alt="OpenRouter logo"> [OpenRouter](#openrouter) | Sign in or paste an [OpenRouter key](https://openrouter.ai/keys) |
| <img src="../static/icons/providers/claude.svg" width="18" alt="Anthropic logo"> Anthropic (Claude) | Get an [Anthropic key](https://platform.claude.com/keys/api-keys) |
| <img src="../static/icons/providers/openai.svg" width="18" alt="OpenAI logo"> OpenAI | Get an [OpenAI key](https://platform.openai.com/api-keys) |
| <img src="../static/icons/providers/gemini.svg" width="18" alt="Google Gemini logo"> [Google Gemini](#google-gemini) | Get a [Gemini key](https://aistudio.google.com/apikey) |
| [Apple Intelligence](#use-apple-intelligence-on-mac) | Developer preview with a separate Mac helper |
| [Gemini Nano](#use-gemini-nano-in-chrome) | Check availability in Chrome |
| [OpenAI-compatible](#ollama-and-compatible-servers) | Choose a server or enter its API URL and optional key |

### Switch models

In **Settings**, select **Choose model** beside a provider. In Chat, select the model name below the message box to search across providers. Try `openrouter sonnet` or open **OpenRouter** and narrow the list with **All publishers**. Selecting a model changes where your next message goes.

### OpenRouter

Select **Connect with OpenRouter**. If Chrome opens **Sign Up** and you
already have an account, choose **Sign in** at the bottom. Approve access,
then select **Start chatting**. **Auto** chooses a model for each request.
Chat uses OpenRouter credits.

For manual setup, choose **Use an API key instead**. You can save Auto
during a catalog outage. If the key is rejected, check it before trying again.

Select **Edit → Reconnect with OpenRouter** to sign in again, or **Edit → Manage keys** to revoke an old key on OpenRouter. **Remove** deletes the local connection.

### Google Gemini

1. Choose **Google Gemini**. Follow **Get a Google AI Studio key** and
   select the Google project you want to use.
2. Paste the key into **API key**. Harness203 requests the available models.
   Choose a model under **Starting model**. Use the filter for long lists.
3. Select **Save model**, then **Start chatting**. Try asking “What does
   this page say about pricing?”

Google Docs and Sheets sign-in connects those apps separately. For Gemini,
check the quota and billing of the project that owns your key. Eligible
Google AI Pro and Ultra subscribers can [claim API credits in AI Studio](https://aistudio.google.com/docs/google-ai-plans).

### Use Apple Intelligence on Mac

The Apple helper is available for developer testing only. The ChatGPT source installer does not include it.

1. On a Mac with Apple silicon and macOS 26 or later, turn on Apple Intelligence in System Settings.
2. Follow the [developer build instructions](../scripts/bridge/mac/README.md#build-and-verify) and include the Apple Intelligence helper in the local test installation.
3. In **Settings → Add a provider**, choose **Apple Intelligence → Use Apple Intelligence**. Allow Chrome to connect if prompted.
4. Select **Start chatting**.

The model handles text on this Mac. Keep requests short. It can read and search a page, find elements, click and type with the usual approvals. Other browser tools require a different provider. Connected services and optional Cloud sync can still use the network.

### Use Gemini Nano in Chrome

1. Choose **Gemini Nano** under **Add a provider**.
2. If Chrome offers **Download Gemini Nano**, select it to download the model. If it is already on this device, select **Use Gemini Nano**.
3. Select **Start chatting** and ask a short question about the page.

Chrome runs this text model on your device. It works without an API key or a local server. **Google Gemini** is a separate cloud service. Connected tools and optional Harness203 Cloud sync still use their own destinations.

If Chrome reports the model is unavailable, check `chrome://on-device-internals` and [Chrome’s hardware and storage requirements](https://developer.chrome.com/docs/ai/prompt-api). Large tasks may exceed the model’s context window. Start a new chat or choose a larger model.

### Use a ChatGPT subscription on Mac

The Chrome Web Store build includes **ChatGPT subscription** on macOS. [Install the Mac companion](local-model-bridge.md#install-for-the-chrome-web-store), choose **Continue with ChatGPT** and allow Chrome to connect. Eligible subscribers can sign in once across tabs. For an unpacked installation, use the [development setup](local-model-bridge.md#install-once-for-an-unpacked-build). The **OpenAI** option uses separate API billing. Select **Edit** beside **ChatGPT subscription** to check usage or reconnect.

<img src="images/chatgpt-subscription.png" width="285" alt="Connect a model with ChatGPT subscription selected and the Continue with ChatGPT button.">

### Using an API key

Paste a key only into the provider form. Chrome saves it locally. Keep it
private because anyone with it may spend from your account. ChatGPT and
Claude subscriptions have separate API billing.

The model list loads when you paste the key. Pick a model and choose
**Save model** (**Save** in Settings), then **Start chatting**. Setup sends one short check to your selected model and may use credits.
It asks for “ready” and includes one test tool that cannot run. It sends
no page content or chat history. If you already used **Test connection**
for this model, saving it skips the extra check.

If a provider rejects a known request format, Harness203 can retry once
with the same model. It remembers a working format in this browser for
up to seven days. Switching models never sends a test prompt.

| If you see | Try this |
|---|---|
| Key rejected | Check the provider and project. Paste a current key and refresh. |
| No chat models | Check model access for your key or load a model on the local server. |
| Usage limit | Check your project quota or wait for the limit to reset. |
| No eye icon in the model menu | Choose a model with the eye icon before asking it to inspect a screenshot. |

### Ollama and compatible servers

1. Choose **OpenAI-compatible**. For a local server, start it and load a model first.
2. Select **Ollama**, **LM Studio** or **llama.cpp**, or choose **Custom URL** and enter your server’s API base URL. Use HTTPS for remote servers. Add a key if required.
3. Choose a model, then **Save model** and **Start chatting**.

Ollama is optional. The server must list models at `/models` and support streaming Chat Completions at `/chat/completions` under the base URL. For page actions, choose a model with tool support.

**Default server addresses**

- [Ollama](https://docs.ollama.com/api/openai-compatibility) uses `http://localhost:11434/v1`.
- [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) uses `http://localhost:1234/v1`.
- [llama.cpp](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) uses `http://127.0.0.1:8080/v1`.

**Connection help**

- If Ollama returns **403**, quit the app and use the restart command shown
  in the panel on macOS or Linux. It allows this extension’s origin. On Windows,
  set `OLLAMA_ORIGINS` to the same origin and restart Ollama.
- For a **401**, check the key in the same form and select **Find models**.
  For a saved server, open **Settings**, select **Edit** beside the server,
  update the key and select **Save**.
- When entering an address, include `/v1` if required. Leave off `/models`
  and `/chat/completions`. Changing the local address clears the key field.
- Model and tool servers on other computers need `https`, even on your local network. If an
  address redirects, enter the final address.
- **Ollama Cloud** works through **OpenAI-compatible → Custom URL** with `https://ollama.com/v1`
  and an [Ollama API key](https://docs.ollama.com/api/authentication). A public
  model list can appear before you enter a key. You can also run `ollama signin`
  and use [cloud models](https://docs.ollama.com/cloud/models) through the Ollama app.
  Cloud inference uses account credits and sends prompts and page context to
  Ollama even when the app runs on your computer.

### Optional tool servers

Some skills use third-party services. For [Find creators](guide.md#find-creators),
connect [Firecrawl](guide.md#connect-firecrawl), [Tavily](guide.md#connect-tavily) or both in **Tools**. Firecrawl offers limited use without a key. Searches and page reads may use credits.

## Updating

1. Download the ZIP again and replace your `harness203-main` folder with the
   new one. Keep it in the same place with the same name, or Chrome treats it
   as a new extension and starts with empty settings.
2. Repeat [step 3](#3-get-it-ready).
3. Open `chrome://extensions` and press the round arrow on the Harness203
   card.
4. Refresh any web pages you had open.

Your settings, key, history and notes are kept.
