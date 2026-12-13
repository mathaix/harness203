# Connecting a model to Harness203

[Set up a local model](setup.md#ollama-and-compatible-servers) · [ChatGPT plan support, #38](https://github.com/mathaix/harness203/issues/38)

## Which connection should we use?

| What the user has | Connection | Status |
|---|---|---|
| Ollama, LM Studio or llama.cpp | Local model → select a server → Find models | Available in the panel |
| Another Chat Completions server, or a local server with an API key | Custom endpoint → base address and optional key | Available in the panel |
| OpenAI API key | OpenAI → paste a key | Available, billed to the API account |
| ChatGPT plan | OpenAI sign-in with a local callback and direct Responses requests | Proposed. Callback tested offline |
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

For ChatGPT, prefer [direct inference](https://developers.openai.com/siwc/token-sharing-open-source/).
Keep the existing path from Pi through Harness203 tools, grants and approval cards.
The installed Pi Codex adapter targets a different backend. Its authentication
and request format cannot stand in for Harness203’s own registration. Evaluate
Pi’s generic Responses adapter in `engine.js` against the preview requirements
before enabling a provider.

## Proposed ChatGPT connection

1. **Start from the panel.** Show “ChatGPT plan” separately from “OpenAI API key”.
   Follow [OpenAI’s sign-in flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in).
   Register Harness203 with a stable random host ID, `dynamic_agent_client`
   and the app name on first use. Generate fresh state, nonce and an S256 PKCE
   challenge on every attempt. Keep the verifier and nonce in the panel.
2. **Receive one callback.** An optional desktop helper binds an ephemeral port on
   `127.0.0.1` before the browser opens. Only the port varies in
   `http://127.0.0.1:<port>/auth/callback`. A private channel would carry
   the redirect address and then the one-use code and issued client ID back
   to the panel. The helper never needs a page, a model prompt or an access token.
   Native messaging could share installation work with [#7](https://github.com/mathaix/harness203/issues/7).
   That issue covers a local app driving Chrome. This experiment adds no extension
   permission or native host and runs independently of Chrome setup.
3. **Check the account.** Exchange the code in the panel. Verify the ID token
   signature against OpenAI’s published keys, issuer, audience, expiry and nonce.
   Match the verified subject and issued client ID on reconnect. Require
   `chatgpt.tokens.use.direct` before offering inference. Account eligibility
   and extension distribution still need live confirmation.
4. **Call the model.** List visible models from `/v1/models`, displaying
   `display_name` and sending `slug`. Follow the [preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
   for `/v1/responses`. Stream with storage disabled, supply input as items,
   group client tools in a namespace, and route calls back to Pi. Check the
   wire format and history on the second request after a tool result.
5. **Keep accounts separate.** Cancel pending attempts on Stop, disconnect or
   account change. Replace rotating credentials atomically through `store.js`.
   Reject late results from older attempts. Refresh before expiry and revoke
   on disconnect. On a limit or authorization error, stay on the chosen account
   and explain the recovery. Never fall back to API billing.

## Reproduce the offline checks

| Command | What it proves |
|---|---|
| `npm run build` then `node test/onboarding.mjs` | The built panel discovers simulated local models, tests without page content, starts a chat and respects Stop, decline and approval. |
| `node test/chatgpt-callback.mjs` | A real loopback listener accepts one matching callback, handles denial, refuses an account mismatch and closes on cancellation. |
| `node test/codex-app-server.mjs` | An installed Codex CLI streams a turn from a simulated Responses endpoint and interrupts a second one. Uses temporary empty home directories and stdio. |

Before enabling ChatGPT in the panel, verify registration and consent, account
switching, refresh and revocation. With an authorized test account, check a
streamed reply, a read from an explicitly selected tab and an approved click,
then repeat with decline and Stop. Verify which plan paid for the request.
None of the offline checks uses a ChatGPT account.
