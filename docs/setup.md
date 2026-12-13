# Set up Harness203

[← Back to the README](../README.md)

A step-by-step walkthrough. If you have never used a terminal, it tells you exactly what to type. You do this once, and it takes about ten minutes.

**Contents:** [What you need](#what-you-need) · [1. Install Node.js](#1-install-nodejs) · [2. Download](#2-download-harness203) · [3. Get it ready](#3-get-it-ready) · [4. Add it to Chrome](#4-add-it-to-chrome) · [5. Connect a model](#5-connect-a-model) · [Updating](#updating)

## What you need

- **Google Chrome 116** or newer.
- **A model to connect.** Either an account with a company that runs models
  (Anthropic, OpenAI or OpenRouter), which charges for what you use, or
  Ollama, a free app that runs models on your own computer.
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
time, you will see a short **Terms & Privacy** summary. Click **I agree & continue**,
and Harness203 opens **Settings** so you can add a provider (the company or app
that runs your model).

Press **Add a provider** and pick one:

| Provider | Cost | What you need |
|---|---|---|
| **Anthropic (Claude)** | Pay for what you use | A key from Anthropic |
| **OpenAI** | Pay for what you use | A key from OpenAI |
| **OpenRouter** | Pay for what you use | A key from OpenRouter, which offers models from many companies |
| **Ollama (on this computer)** | Free | The Ollama app, and a fairly powerful computer |
| **Something else** | Varies | For other services; see the [developer guide](../DEVELOPMENT.md) |

A **key** is a long code that works like a password. It lets Harness203 use
your account with that provider. You create one on the provider's website, in
the part for developers, and paste it into Harness203.

Two things to know about keys:

- A key is separate from a ChatGPT or Claude subscription. Having a
  subscription does not give you a key, and use through a key is billed on its
  own.
- Anyone who has your key can spend from your account, so do not share it.

You do not need to know any model names. Once your key is in, Harness203 asks
the provider for every model it offers and picks one to start with. With
OpenRouter it starts on **Auto**, which chooses a suitable model for each
request. Switch to any other model from the bottom of the message box; when
the list is long, type a few letters to find one.

Start with one of the provider's more capable models. Smaller ones often
struggle to change pages, and you will not be able to tell whether the model
or Harness203 is at fault.

**If you chose Ollama:** it refuses requests from browser extensions until you
allow them. Quit Ollama and start it again with the setting
`OLLAMA_ORIGINS="chrome-extension://*"`. Harness203 shows this hint when it
sees the refusal.

**Optional tool servers.** You can build a skill and run it on the current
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
