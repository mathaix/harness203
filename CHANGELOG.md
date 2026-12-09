# Changelog

Notable changes to Harness203. Versions follow the `version` in `static/manifest.json`.

## 0.1.0 — first public release

The first version published as open source, under the Apache License 2.0.

**What it does**

- A chat panel beside any web page, using a model you connect: Anthropic, OpenAI, OpenRouter, or a local Ollama model.
- Reads a page, changes it (with undo), and works on an area you select.
- Extracts lists and tables, to copy, download as CSV, or send to a destination you set up.
- Routines: record a series of steps once and repeat them.
- Skills: plain-text know-how the model loads when a request matches, with versions you can go back to.
- Tool servers (MCP), history, memory notes, and run records kept on your device.
- Optional "Match the page" appearance.

**Safety**

- Anything that acts asks first; what looks like buying, sending or deleting always asks.
- "Always allow" is tied to the exact content it was given for: a changed skill or a changed tool list asks again.
- Keys stay in the panel, out of reach of web pages. No telemetry and no server of ours.

**Known limits**

- Content inside embedded frames is not read or changed.
- A long task stops if the panel closes.
- It has been tried on test pages far more than on real websites.
