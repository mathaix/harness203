# Set up Harness203

[← Back to the README](../README.md)

A step-by-step walkthrough. If you have never used a terminal, it tells you exactly what to type. You do this once, and it takes about ten minutes.

**Contents:** [What you need](#what-you-need) · [1. Install Node.js](#1-install-nodejs) · [2. Download](#2-download-harness203) · [3. Get it ready](#3-get-it-ready) · [4. Add it to Chrome](#4-add-it-to-chrome) · [5. Connect a model](#5-connect-a-model) · [Updating](#updating)

## What you need

- **Google Chrome 116** or newer.
- **A model to connect.** Either an account with a company that runs models
  (Anthropic, OpenAI or OpenRouter), which charges for what you use, or
  a server on your own computer such as Ollama, LM Studio or llama.cpp.
- **About ten minutes for a one-time setup.** Because it is not in the Chrome
  Web Store, setup has a few more steps than a normal extension. If you have
  never used a terminal, the steps below tell you exactly what to type.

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

1. In Chrome's address bar, type `chrome://extensions` and press Enter.
2. Switch on **Developer mode**, at the top right.
3. Press **Load unpacked** and choose the `extension` folder inside
   `harness203-main`.
4. Click the puzzle-piece icon in Chrome's toolbar and press the pin beside
   Harness203, so its icon stays visible.

## 5. Connect a model

Click the Harness203 icon. A panel opens at the side of the window. The first
time, read the welcome screen and select **I agree & continue**. On
**Connect a model**, choose where to send your questions and the page content
needed to answer them. Select a row to see its setup instructions.
[Preview the provider picker](images/provider-setup.png).

To explore Skills and Tools first, select **Skip for now**. When you’re ready,
choose **Connect a model** in Chat.

**To sign in with OpenRouter**, select **Connect with OpenRouter**. If Chrome
opens **Sign Up** and you already have an account, click **Sign in** at the
bottom. Approve access, then select **Start chatting** in Harness203. The extension
saves the key in Chrome and starts with **Auto**, which picks a model for each
request. Connecting sends no test prompt. Model requests use your OpenRouter credits.

If you already use another provider, go to **Settings → Add a provider → OpenRouter**.
If you previously pasted an OpenRouter key, choose **Edit** beside OpenRouter
to replace it by signing in. **Remove** deletes the key from this extension.
Use **Manage keys** to revoke it on OpenRouter, including any keys you replaced.

**For manual setup**, choose a provider below. For OpenRouter, select
**Use an API key instead**.

| Provider | Cost | What you need |
|---|---|---|
| **Anthropic (Claude)** | Pay for what you use | A key from Anthropic |
| **OpenAI** | Pay for what you use | A key from OpenAI |
| **OpenRouter** | Pay for what you use | A key from OpenRouter, which offers models from many companies |
| **Local model** | No provider fees for local inference | Ollama, LM Studio or llama.cpp running on your computer |
| **Custom endpoint** | Varies | A server address and a key if required |

A **key** is a long code that works like a password. It lets Harness203 use
your account with that provider. You create one on the provider's website, in
the part for developers, and paste it into Harness203.

Two things to know about keys:

- A key is separate from a ChatGPT or Claude subscription. Having a
  subscription does not give you a key, and use through a key is billed on its
  own.
- Anyone who has your key can spend from your account, so do not share it.

Choose a model from **Starting model**. Paste your key to load the list, then
scroll or filter it. **Test connection** sends a short prompt asking for the
word “ready” without any page content. It’s optional and may use credits.
Select **Save model** (**Save** in Settings), then **Start chatting**. To switch models,
click the model name under the message box.

Start with one of the provider's more capable models. Smaller ones often
struggle to change pages, and you will not be able to tell whether the model
or Harness203 is at fault.

### Ollama and compatible servers

1. Start your local server and load a model that supports tool calls.
2. Choose **Local model** and select your server. Check its address in the panel.
3. If the list hasn’t loaded, choose **Find models**. Pick a model, then
   **Save model** and **Start chatting**.

| Server | Default address |
|---|---|
| [Ollama](https://docs.ollama.com/api/openai-compatibility) | `http://localhost:11434/v1` |
| [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) | `http://localhost:1234/v1` |
| [llama.cpp](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) | `http://127.0.0.1:8080/v1` |

- If Ollama returns **403**, quit the app and use the restart command shown
  in the panel on macOS or Linux. It allows this extension’s origin. On Windows,
  set `OLLAMA_ORIGINS` to the same origin and restart Ollama.
- For a server that requires a key, use **Custom endpoint**. Enter the base
  address, including `/v1` if required. Leave off `/models` and `/chat/completions`.
- **Ollama Cloud** works through **Custom endpoint** with `https://ollama.com/v1`
  and an [Ollama API key](https://docs.ollama.com/api/authentication). A public
  model list can appear before you enter a key. You can also run `ollama signin`
  and use [cloud models](https://docs.ollama.com/cloud/models) through the Ollama app.
  Cloud inference uses account credits and sends prompts and page context to
  Ollama even when the app runs on your computer.

### Optional tool servers

You can build a skill and run it on the current
page with just a model. [Find creators](guide.md#find-creators) also needs
Tavily. Its key goes in **Tools → Web search with Tavily → Set up → Access token**.

## Updating

1. Download the ZIP again and replace your `harness203-main` folder with the
   new one. Keep it in the same place with the same name, or Chrome treats it
   as a new extension and starts with empty settings.
2. Repeat [step 3](#3-get-it-ready).
3. Open `chrome://extensions` and press the round arrow on the Harness203
   card.
4. Refresh any web pages you had open.

Your settings, key, history and notes are kept.
