# A local bridge between Harness203 and desktop agents

**Proposed for review** · [Issue #7](https://github.com/mathaix/harness203/issues/7) · macOS first

A user looking at a signed-in vendor portal asks **“When does this contract renew?”** They can ask from a terminal or from the Harness203 panel. In either case, Chrome shows the excerpt, identifies the requesting client and lets the user decide whether to share it. The answer goes back to the conversation that asked.

**We recommend building the terminal path first.** Both paths use the same browser tools and the same approval code. Add panel control of a local agent as a separate experiment once we can demonstrate that agent's effective permissions.

## Decisions for review

| Decision | Proposed default | Cost |
|---|---|---|
| Who runs the conversation? | One agent per turn. An existing terminal agent, a dedicated panel agent, or the existing Pi runtime. | Switching runtimes starts a fresh conversation. |
| Who can see the page? | One paired connection and one user-selected document. Preview each result in Chrome. | A second read needs another decision. |
| How do processes connect? | A dedicated Native Messaging host and a private Unix socket. | A separate local install and platform-specific packaging. |
| What ships first? | Literal search and short text reads in the top document. | Table export, routines and browser actions follow separately. |

This is a design proposal. The current [macOS companion](local-model-bridge.md#what-the-companion-does) handles ChatGPT sign-in and Keychain access. It stays separate and never receives prompts or page data. The regular extension continues to work without either companion.

## Two ways in, one browser interface

```mermaid
flowchart TB
    subgraph Desktop["Local processes"]
        direction TB
        CLI["Existing terminal agent"]
        Managed["Codex App Server"]
        MCP["Harness203 MCP server<br/>One process per agent"]
        Host["Bridge companion"]
        CLI <-->|"MCP over stdio"| MCP
        Managed <-->|"MCP over stdio"| MCP
        MCP <-->|"Private socket"| Host
        Managed <-->|"Agent control"| Host
    end
    subgraph Chrome["Chrome extension"]
        direction TB
        Panel["Side panel<br/>Select a tab and a runtime"]
        Gate["Browser request handler<br/>Validate, preview, approve"]
        Tab["Selected document"]
        Panel <-->|"Tool request and result"| Gate
        Gate <-->|"Read through tab.js"| Tab
    end
    Host <-->|"Native Messaging"| Panel
```

The diagram shows both possible clients. Only one owns a panel session at a time. Either agent may use a remote model. The local connection requires no Harness203 account or relay. Once a user shares text, the receiving agent can retain it or send it to its provider under that agent's own policies.

| | From the terminal | From the side panel |
|---|---|---|
| Conversation | User's running MCP client | Fresh thread in a dedicated Codex process |
| Task starts | User enters a prompt in the terminal | User selects the local runtime and enters a prompt in Chrome |
| Browser request | Paired MCP process requests a read | Managed agent requests a read through the same MCP interface |
| Answer | Terminal | Streamed into the originating panel |
| Stop | End browser access. The independent CLI may keep running. | End browser access and interrupt the managed turn. |

### Keep agent control separate from browser tools

**Agent control** starts in Chrome. Only the panel may ask the companion to start, interrupt or close a managed task. The companion launches a fixed, installed adapter. It accepts no arbitrary executable, command line, working directory or raw agent protocol from a page or MCP client. For [Codex App Server](https://developers.openai.com/codex/app-server/), map a fresh conversation to `thread/start`, a prompt to `turn/start` and Stop to `turn/interrupt`. Forward only the response text, progress and final status for that thread and turn. Reject unexpected requests for additional capabilities.

**Browser tools** start at either agent. A client launches the [MCP stdio server](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports#stdio). Each server connects to the companion for one paired session. The companion routes requests to the owning panel. It has no authority to approve them. The MCP server exposes no operation for starting agents, choosing a tab or invoking another server.

**Authentication** stays with the agent. A terminal user can run a [Codex CLI session signed in with ChatGPT](https://developers.openai.com/codex/auth/), subject to their plan and workspace policies. Verify authentication separately in the isolated managed process. Never copy agent credentials into Chrome, pass extension secrets to the agent or silently fall back to paid API usage. Other MCP clients can use the terminal path. Controlling each from Chrome requires a separate adapter.

## How a panel request completes

```mermaid
sequenceDiagram
    actor U as User
    participant P as Panel
    participant B as Companion
    participant A as Codex
    participant M as MCP server
    U->>P: Ask about renewal
    P->>B: Send prompt only
    B->>A: Start turn
    A->>M: Search for renewal
    M->>B: Request read
    B->>P: Route request
    Note over P: Freeze excerpt
    P->>U: Show client, site and text
    alt Approved and current
        U->>P: Share once
        P->>B: Exact approved text
    else Declined or stale
        P->>B: No page data
    end
    B->>M: Return result
    M->>A: Tool result
    A-->>B: Answer and completion
    B-->>P: Stream answer
```

The diagram begins after the user selects the managed runtime, starts its process and pairs its MCP connection. Only then can the panel send the first prompt. For a terminal task, start at the search request and return the tool result directly to the terminal agent.

In [submit](../src/panel/main.js), choose the runtime before checking for a Pi provider, constructing a Pi agent or collecting the automatic page brief. The managed path sends only the typed request. It never silently includes a page address, attached tabs, selections, memory or chat history. Keep the ordinary [Pi path](../src/panel/agent.js) unchanged.

While the managed agent waits for a tool result, the panel is busy. Route that request directly to the browser handler. Calling `submit` again would hit the busy check or start a second agent turn. A separate handler also lets Stop cancel a pending approval without waiting for the agent.

## Pairing and session lifetime

1. **Off by default.** Offer the bridge as an opt-in install. Request `nativeMessaging` only when enabled. Verify the permission flow in a standard build and in the optional ChatGPT build. A permission already granted for sign-in never enables this bridge.
2. **Connect from Chrome.** The panel opens a [Native Messaging port](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) to a separately registered host. Restrict registration to the exact extension origin and verify the caller. Create a fresh socket in an owner-only directory for this session. No TCP listener or always-on daemon.
3. **Pair one connection.** In a trusted local helper, display a single-use code for the waiting MCP process. Enter it in Chrome within two minutes and confirm a client label there. Limit attempts and consume the code atomically. Keep it out of prompts, logs, command arguments and tool results. For a managed child, bind the pairing to that launched instance. Reject competing connections and stale codes. The label identifies the user's pairing. It cannot prove the publisher's identity.
4. **Select a document.** The panel binds the client to the chosen tab, top frame, document ID and exact URL. Keep that mapping in memory. A client cannot enumerate tabs or supply these fields. Allow one pending read. Return `busy` for another request.
5. **End access.** Stop, disabling the bridge, changing the selected target, navigation, panel closure or transport loss invalidates the session first. Dismiss previews, cancel reads, drop late responses, close the socket and remove its file. Interrupt only a managed turn. Reconnection requires fresh pairing. Disconnect cannot retract an excerpt already delivered.

The companion accepts control messages only on the extension port. The socket accepts pairing and browser requests only. Reject a control message on the socket even if it names an existing thread.

The session owner is the live connection. The companion assigns request IDs and binds replies to the same connection and panel. Managed requests also carry the associated thread and turn IDs internally. Reject mismatches, duplicate completions and messages from previous sessions. No request moves to whichever panel last had focus.

## What a client can request

These limits are proposed for the first prototype. Each request has a closed input schema. Reject unknown fields, selectors, regular expressions, tab IDs, frame IDs, arbitrary URLs and tool names outside the list.

| MCP tool | Accepted input | Maximum result |
|---|---|---|
| `search_page` | One literal `query` of 1–100 characters | Three excerpts of 300 characters each |
| `read_text` | Empty object | 2,000 characters of main text |

For a synthetic contract, the request parameters for `tools/call` would look like this.

```json
{
  "name": "search_page",
  "arguments": { "query": "renewal" }
}
```

After approval, the client receives this result as structured content.

```json
{
  "source": "untrusted_page_text",
  "excerpts": ["The renewal date is 1 June 2027."],
  "truncated": false
}
```

These are application payloads inside the MCP exchange. Do not pass raw [page tool output](../src/content/tools.js) through the bridge. For example, today's `read_text` prepends the title and URL and may append instructions for pagination. Build the result from visible main text, omit links' destinations, editable fields, form values and hidden text, and exclude all other frames. Never expose extension settings, credentials, cookies, storage, network diagnostics or chat history. Visible text can itself be sensitive.

### What Chrome approves

1. [grants.js](../src/panel/grants.js) checks the pairing, operation and document scope. Use [tab.js](../src/panel/tab.js) to bind and watch the actual target. There is no fallback to another tab.
2. Prepare the bounded result in Chrome. Neutralize page-controlled markers through [tame.js](../src/panel/tame.js), label the text as untrusted and freeze the exact result. Even an empty search reveals information about the page.
3. [approve.js](../src/panel/approve.js) shows the paired client, site, requested operation and full result as plain text. Only **Share once** authorizes release. A trusted site, prior skill approval or automatic click setting cannot approve sharing. Declining or letting the preview expire after 60 seconds returns no content or match count.
4. Recheck the live document and session immediately before release. Send the frozen result once. Never reread a changed page under an earlier approval. On failure return only a short status such as `denied`, `stale`, `busy` or `unavailable`. Discard the preview. Limit bridge diagnostics to operation, duration and outcome.

## What must be proved before using real pages

The terminal user chooses an existing agent and accepts that agent's local privileges. A panel-launched agent is different. Harness203 is responsible for what it starts. The [earlier Codex experiment](local-model-bridge.md#why-keep-pi-in-charge) exposed command and search tools under a read-only sandbox. Treat all returned page text as potentially hostile.

For the managed prototype, use an isolated working directory and verify effective access with a synthetic page and harmless fixtures. Require evidence that the agent cannot invoke a shell, read unrelated files, call other MCP servers, browse the web independently or launch child agents. Deny unexpected approval requests. Keep the experiment on synthetic data if those boundaries cannot be enforced. A future coding mode needs its own project selection, permission model and review.

Neither the socket nor pairing protects against a compromised operating system or a malicious process with equivalent access to the user's account. The first version assumes a trusted local installation. A hostile page, a mistaken client and stale requests are all within scope.

## Delivery and evidence

| Milestone | Demonstration | Failure cases to exercise |
|---|---|---|
| **1 · Terminal bridge** | Pair a real MCP client and find the renewal date on a fixture. Read the exact approved excerpt from the terminal. | Disabled bridge, wrong extension origin, expired or reused code, concurrent claimant, second panel, denied result and missing host. |
| **2 · Managed agent experiment** | Start an isolated Codex turn from the panel. Record available tools and stream a synthetic answer. Confirm zero Pi calls. | Missing sign-in, unexpected tools, failed launch, Stop, late events and no automatic fallback. |
| **3 · Both paths** | Run the same search through both entry points. Compare the previews and confirm only the requester receives the result. | Change the DOM during review, reload or navigate, close the panel, disconnect mid-read, replay a response, put misleading instructions and private fields on the fixture. |
| **4 · Later capabilities** | Review table export separately from routines and browser actions. | Route future interactions through [executor.js](../src/panel/executor.js) and [grants.js](../src/panel/grants.js). Name the requesting client in each approval. Preserve mandatory questions for risky actions. |

Before implementation, agree on the permission, pairing and approval experience. Before release, test the default build without a host, the optional ChatGPT build, both hosts together and clean removal. Capture the approval screens with synthetic data, update the privacy and setup guides, run the project's build and browser suite, and keep a dedicated bridge test for each failure above.

## Questions for reviewers

1. Does one preview per read work for the renewal example? Measure how many requests a real client makes before considering a broader grant.
2. Should the first release support terminal clients alone while we test the managed process separately?
3. Is a separate macOS installation acceptable for this milestone, or should we wait for a cross-platform installer?
