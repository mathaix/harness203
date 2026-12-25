# Harness203 Cloud · Architecture for v1

**Design proposal · 25 December 2026**
[Product scope, pricing and release checks in #81](https://github.com/mathaix/harness203/issues/81) · [Extension baseline at 2d26718](https://github.com/mathaix/harness203/blob/2d26718/ARCHITECTURE.md)

**First cut — run the Cloud backend on the developer’s computer.** Harness203 already runs in Chrome. Two Chrome profiles connect to the same local Cloudflare Worker. A SQLite-backed Durable Object stores one test account’s saved conversations and tables. Restarting either Chrome or the local service must preserve acknowledged saves.

A researcher saves six hotel prices from tab A, adds four from tab B, and reopens the comparison in a second profile on the same machine. They see ten rows, both sources and the discussion. Opening it makes no model call, visits no website and repeats no action. The next question runs against the tab they can see.

**Scope.** This is a specification. The first milestone covers save, resume, append, offline retry and delete. Use synthetic data and a local identity fixture. Real sign-in, off-device sync, the vault, managed AI and billing are later milestones. Regular extension users never need a local server.

[System](#1-system) · [Experience](#experience) · [Data](#2-data) · [Sync](#3-sync) · [Identity](#4-identity) · [Vault](#5-vault) · [Managed AI](#6-managed-ai) · [Billing](#7-billing) · [API](#8-api) · [Delivery](#9-delivery)

## 1. System

```text
Developer’s computer
┌─────────────────────────────┐
│ Chrome profile A            │
│ Tab A + tab B → IndexedDB   ├────┐       Local Workers runtime
└─────────────────────────────┘    │       ┌─────────────────────────────┐
                                   ├──────►│ Worker · HTTP /v1           │
┌─────────────────────────────┐    │       │ Verify caller, route by ID  │
│ Chrome profile B            │    │       └──────────────┬──────────────┘
│ Tab C → separate IndexedDB  ├────┘                      │ RPC
└─────────────────────────────┘             ┌──────────────▼──────────────┐
                         Loopback only     │ Account Durable Object      │
                                           │ SQLite · local disk         │
                                           │ Chats, rows, sync receipts  │
                                           └─────────────────────────────┘
```

The panels share a cache within one profile. The Worker and Durable Object provide the common backend across profiles. Keep the local runtime’s state directory outside the repository. Running two profiles on one machine tests isolation and synchronization but says nothing about real network latency or a hosted deployment.

**Chrome owns every live action.** The agent, current site, permissions, attached tabs and local scheduled hooks stay in the browser. There is no API for dispatching browser commands. A managed model may propose tools later. Only the live panel can verify the target and apply local permission rules.

### Local service contract

- **Development only.** Bind the [local Workers runtime](https://developers.cloudflare.com/cf/projects/) to loopback, for example `http://127.0.0.1:8787`. Use local persistence with remote bindings disabled. No Google, Stripe or model credentials. Use synthetic exchanges and public sample rows for the demonstration.
- **Protect localhost.** Accept only the expected host, development extension origin and a random, short-lived credential per test profile. Provision credentials out of band, with a server-side mapping to test account and device IDs. Reject arbitrary websites, missing credentials, unapproved origins and redirects. CORS alone cannot authenticate a request. Keep the fixture and loopback address out of release builds.
- **Storage.** Chrome records changes immediately. The account object owns the shared revision, rows and receipts. If the service stops, local work continues and pending writes survive restart. Never upload unrelated local history when a service becomes available.
- **Hosted transition.** Replace loopback with a fixed HTTPS API origin, test credentials with verified device sessions, and the local object namespace with an isolated hosted namespace. Reuse the same records, mutation rules and UI. Keep development data local. No automatic migration of test profiles.

### Why one Durable Object per account

A conversation can reference several tables, and one saved table can appear in several conversations. The account is the smallest useful [coordination boundary](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/) that lets one write update the rows, conversation links and sync cursor together. A single object for all customers would serialize unrelated users. One object per tab would split the very work we want to share.

| Component | Owns | Constraint |
|---|---|---|
| Worker | API validation, verified identity, account routing and later external provider calls | No process-local session state. Never accept a destination object name from the client. |
| Account Durable Object | Per-account reads, ordered changes, conflict decisions, receipts and later credit reservations | Use narrow RPC methods. Persist authoritative state in [SQLite transactions](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). Keep external calls outside transactions. |
| Extension IndexedDB | Last confirmed records, pending edits and local-only work | Partition by environment and account. Use the existing trusted storage boundary. |
| Later maintenance | Due work for one account, such as releasing expired holds | Store due items in SQLite. Set [one alarm](https://developers.cloudflare.com/durable-objects/api/alarms/) for the earliest item, process idempotently and reschedule. |

One busy account can reach [object storage or throughput limits](https://developers.cloudflare.com/durable-objects/platform/limits/). Measure per-account size and write latency with a full table. Reserve space for deletion and recovery. Revisit partitioning for shared Team workloads or large files. Add a separate database only when cross-account needs justify it.

### Product plans after local validation

| User choice | What reaches Harness203 | What the user pays Harness203 |
|---|---|---|
| Free, signed out | Nothing, including on extension startup | $0 |
| Cloud with personal key or local model | Account operations and selected saves. Model traffic goes directly to the chosen provider | $10/month |
| Cloud with managed model | Account operations, selected saves and the model input for each managed request, even in an unsaved chat | $10/month plus managed usage |
| Team, later | Sharing, organization policy and pooled billing require a separate design | Custom |

### Extension changes

The baseline is the pinned main branch above. Paths below are relative to `src/panel/`. Proposed modules are new. Existing installation data stays local unless the user selects it.

| Existing boundary | Proposed integration |
|---|---|
| `main.js`, `chat.js`, `agent.js`, `history-ui.js` | A new `cloud/conversations.js` captures visible turns before History clips answers to 6,000 characters. Keep History independent. Never upload traces or serialize the agent. |
| `state.js`, `tables.js`, `evidence.js`, `datasets.js` | Record stable IDs at capture. Restore a fresh local view of selected data. Keep query tools local and read-only. |
| `store.js`, `seal.js` | Expose account-scoped IndexedDB transactions through the storage boundary. Keep the existing per-profile key local. Add a separate field for a sealed Cloud refresh credential. |
| `grants.js`, `executor.js`, `tab.js`, `tame.js` | Keep approvals, target verification, page messaging and handling of untrusted text here. A restored record cannot change a permission. |
| `pkce.js`, `providers.js`, `engine.js` | Reuse the sign-in helper. Add an explicit managed provider and fixed transport. Only the engine imports Pi. Keep personal and Mac companion paths independent. |
| New `cloud/client.js` and `cloud/sync.js` | The trusted panel contacts a fixed API origin and drains pending writes. Content scripts have no Cloud credentials or network path. |

### Experience

**A saved chat should feel like returning to a familiar conversation.** Keep the existing Chat, History and New chat controls. The user should recognize their work by its title, the last thing they did and a glimpse of the result. Technical terms such as Worker, object, cursor and queue belong in developer tools.

**First save.** Once the chat contains a result, offer a quiet **Save chat** action next to its title. Open a compact preview in the panel. Suggest a title from the first question without calling a model. Show what will be included, allow excluding a table or source, and name the destination. In development say **Local test service · This computer**. On a hosted account name the signed-in account. Explain that future completed turns will also save. Keep personal credentials and permissions out of the preview and payload.

**Return.** Use the top of History for **Saved chats** with the existing search field. Keep ordinary local History entries clearly separate. A recent saved conversation has one selectable row. Give its title the strongest weight, follow with one line about the work and place recency at the trailing edge. Selecting the row opens the conversation directly. Preserve a draft in the previous chat. If a run is active, offer to finish or stop it before switching.

```text
History                              Back to chat
Search chats and history

Saved chats
Florence hotels                         2 min ago
10 hotels · 2 sources · Check-in 12 May

Train options                           Yesterday
3 routes · Milan to Florence

On this device
What does the cancellation policy cover?
```

**Resume.** Open at the last completed exchange with the latest table in place. Preserve column order, scroll position where practical and the user's draft. Show enough of the table to recognize it without opening a separate screen. Make the current website visible beside the composer. Source links belong with the evidence and never imply that a source tab is attached.

```text
Florence hotels                             Saved
10 hotels · 2 sources                View all rows
Hotel                       Nightly       Area
Arno                           $185       Centre
Oltrarno                       $162       South

Compare with this page…
Acting on hotels.example                 New chat
```

**Visual and interaction rules**

- Use the existing panel’s typography, icons and light and dark palettes. Align titles, previews and the composer to one left edge. Favor whitespace and fine separators. Reserve the accent for the main action or selection. Align prices on the right with tabular numerals.
- At 320 px, keep the active site, save state and primary action readable. Shorten the preview first. Let wide tables scroll within their own region. Keep chat controls above the keyboard and preserve focus when rows refresh. Use at least 14 px for reading text and 12 px for metadata.
- Keep rename, export and delete in a secondary menu available by keyboard and touch. Hover can reveal a shortcut. Essential actions must remain discoverable without hover. Maintain visible focus, descriptive labels and text equivalents for status icons.
- A confirmed save settles into a discreet check and **Saved**. Avoid repeated success banners. Announce meaningful state changes once. Respect reduced motion. When a new row arrives while the user is reading, preserve position and offer **View 1 new row**.

| Situation | What the user sees | What the system must do |
|---|---|---|
| No saved chats | A short hint below History search, “Save a chat to continue it in another tab.” | Keep ordinary History usable. Avoid a sign-in interruption. |
| Backend unavailable | “Saved on this device. Waiting to sync.” | Persist first, retry on reconnect, let the user continue. |
| Two edits conflict | “Two versions of Florence hotels” with **Review changes** | Compare only changed fields with clear device and time labels. Retain both until resolved. |
| Save fails locally | “Couldn’t save these rows” with **Export rows** | Keep the unsaved data in view. Never claim it is safe to close. |
| Deleted elsewhere | “This chat was deleted on another device” | Stop sending. Offer **Save as copy** only for pending local work. |

**Usability gate.** At 320 and 420 px in both themes, a first-time tester must be able to save a comparison, reopen it from History in another tab in two selections, identify the active site and tell whether it is safe to close the panel. Repeat keyboard-only and at 200% zoom. Interrupt the service mid-save and verify the user can distinguish a pending local save from a confirmed shared save. Review screenshots of the empty, populated, offline and conflict states before shipping.

## 2. Data

### What crosses the boundary

In hosted mode, signing in alone uploads no work. **Save chat** previews the selected conversation, tables, documents and source links. Explain that subsequent completed turns in a saved chat continue syncing, show a persistent saved indicator, and let the user stop syncing or delete the remote copy separately. New chats start local. A user can save a table without sharing the whole discussion.

| Record | Portable representation | Stays on the device |
|---|---|---|
| Conversation | Title, ordered visible questions and answers, outcome, source and artifact references | Hidden prompts, reasoning, raw tool calls, incomplete streams, screenshots, traces, tab bindings and approvals |
| Table or research | Named columns, typed cells, row IDs, original extracted values where needed for overlap detection, source, capture time and version | DOM references, redraw functions, raw page and network dumps |
| Document | Selected plain text or Markdown, title and version | Original binary files and executable content |
| Memory | Selected note or allowed preference, scope and exact origin for site notes | Trust lists, access modes, permission settings and unrelated notes |
| Skill or routine | Reviewed declarative definition, version, connection aliases and required capabilities | Scripts, live connections, headers, recorded secrets, saved parameter values, hook grants and activation state |
| Vault | Encrypted items and key envelope through dedicated routes | Unlock material, site cookies, browser passwords, OAuth sessions, device-bound tokens and companion credentials |

Use positive field lists on both sides. Strip URL user info, queries and fragments from automatic citations. Show the remaining path for review because it can carry secrets too. Allow removing sensitive sources. Never use configured webhook or server addresses as citations. Block known credential values before serialization. Free-form text and table cells can still contain private information. Show what will sync and allow exclusions before upload.

**Privacy limit.** The service can read ordinary synced content to search and export it. Only the vault has client-side encryption. Search cannot access vault contents. A saved answer may itself contain page information. Managed processing is a separate disclosure, even when sync is off.

### Account SQLite model

Use random client-generated UUIDs for offline objects and operations. Each account has its own SQLite database inside its Durable Object. Enforce primary keys, unique positions and foreign keys within that database. Initialize the schema on first access and apply versioned migrations before accepting writes. Use server time for retention and a per-account sequence for ordering. The first cut needs conversations, turns, sources, tables, rows, links, sync metadata and a fixture for devices. The other records come later.

```text
account ──┬── devices ── sessions
          ├── conversations ── turns ── artifact references ──┐
          ├── artifacts ── revisions / table rows ◄───────────┘
          ├── notes / definitions ── revisions
          ├── sync head ── changes / operation receipts / deleted IDs
          ├── vault ── encrypted items
          └── subscription ── wallet ── holds / requests / ledger entries
```

| Relation group | Key fields and invariants |
|---|---|
| Accounts, devices, sessions | Unique external identity by issuer and subject. Device ID, label, last seen, revoked time, session family, token digests and expiry. |
| Conversations, turns | Conversation ID, title, revision. Turn ID, server position, parent turn seen by author, visible messages, status. A turn is immutable. Unique position per conversation. |
| Sources | Source ID, user-reviewed URL, title and capture time. Each row may reference a source. Remove unreferenced sources when deleting their last parent. |
| Artifacts, rows, links | Artifact ID, type, latest revision, schema version. Row ID and insertion position unique within table. Link a turn to an artifact ID and observed revision. Show when the live table is newer. |
| Notes, definitions | ID, kind, scope, current revision, validated body and content fingerprint. Keep concurrent edits as separate candidate versions until resolved. |
| Sync metadata | Account head, ordered change references, operation ID, request digest, result IDs and revisions. Keep deletion markers free of content. |
| Vault | Vault generation, encrypted key envelope and version. Item ID, revision, format, nonce and ciphertext. Encrypt labels and connection metadata too. |
| Payments | Customer and subscription mapping, paid-through time, payment event inbox, credit lots, cap window, holds, usage receipts, immutable signed amounts and rate versions. |

Search indexed titles in the local cache first. Later add SQLite full-text search inside the account object for document text and selected table values. Return bounded snippets with record IDs. Follow-up reads recheck ownership. Deleting a chat removes its turns and links. Remove chat-only artifacts when their last link disappears. Keep separately saved artifacts. Deleting a table removes its rows and search entries and leaves a “Table deleted” reference in old turns. Tell users that copied values in earlier answers remain until those answers are deleted.

## 3. Sync

### One conversation across profiles

```text
Profile A, tab A     Shared local store       Account object       Profile B, tab C
Save six rows ─────► commit + queue ─────────► commit #41
                     ◄──── receipt #41         │
Profile A, tab B                                 │
Open comparison ◄─── read same table           │
Append four rows ──► commit + queue ─────────► commit #42
                     retry after lost reply ─► return receipt #42
                                               │ ◄─────────────── Open comparison
                                               └────────────────► 10 rows, 2 sources
                                                                  Fresh local agent
```

**Same profile.** One IndexedDB transaction writes the local change and its pending operation. Notify sibling panels with a record ID and revision over BroadcastChannel. They reread storage. Serialize draining with a named Web Lock per account. A dropped notification is harmless because focus and reopen reload the cache. Pending work survives closing every panel. Sending resumes when a signed-in panel opens. Show **On this device**, **Sync pending**, **Saved**, **Needs review** or **Storage full** accurately.

**Stop syncing.** Stop collecting new changes immediately. Show any queued work and let the user finish sending or keep it only on this device. Make an independent local copy with a new ID. Explain that previous saves remain online until deleted. A disconnected device cannot promise remote deletion until the server confirms it.

**Across profiles and later devices.** Pull on open, focus and reconnect, and every 30 seconds while a saved conversation is visible. Coalesce requests per profile. Retry temporary failures with jitter and backoff. No continuous connection is required. Freeze the current turn's context while a model is working. Show incoming changes between turns.

**Resume.** Stop or finish the current run before switching. Reuse the New chat cleanup, invalidate callbacks from the old run, clear temporary permissions, attachments, selections and pending approvals, and display the live tab and origin. Create new local aliases such as `t1` for saved IDs. Resolve references by ID, never by matching text. Render historical answers as inert content. Give a fresh agent a bounded, labelled, untrusted excerpt only on the user's next request. Prior instructions, tool results and text copied from pages cannot become a new command. Local grants still follow the installed rules.

### Write and recovery algorithm

1. Assign one operation ID and stable row or turn IDs before the first send. Queue dependent operations in order. Persist the exact request for retry. A successful local commit means pending, even if the device is offline.
2. The Worker verifies the caller and routes to the account object. Inside one synchronous SQLite transaction, check the device and scope, read the account sync head and look up the operation receipt. An identical retry returns its original receipt. Reusing an ID for another payload fails. Apply a bounded mutation, advance the head, write change references and the receipt in one transaction. A completed turn and its links commit together after their referenced artifacts exist. Never deduplicate transport retries by comparing cell text.
3. Acknowledge the local operation by ID. Advance the pull cursor **only after applying every preceding change** in the same local transaction. A write receipt at #42 cannot skip a remote edit at #41. Keep the confirmed base separate from pending edits and replay the pending overlay after each pull.
4. Pull in sequence order using an opaque account-bound cursor. Fetch current record versions for changed IDs. Ignore older versions and process deletions first for the same ID. On an expired cursor fetch a fresh inventory with a starting watermark, then catch up from that watermark. Keep pending edits separate during the rebuild. Never upload the cache as a replacement snapshot.
5. Keep compact deleted IDs and replay receipts for the account lifetime. Reject edits, appends and creates for deleted IDs even after change history expires. Preserve unsynced conflicting work locally for review. A deliberate **Save as copy** creates a fresh ID. A retry cannot recreate a deletion.

| Race or interruption | Result |
|---|---|
| Two devices finish turns from the same parent | Append both whole turns in server order. Show their common parent so neither appears to have seen the other. Never interleave question and answer. |
| Two appends to the same schema | Merge distinct row IDs in one transaction. Check combined limits. Preserve intentional repeated line items. Keep existing extraction overlap handling separate. |
| Columns change during an append | Require the expected schema version. Return a conflict with both schemas and keep the incoming rows pending for mapping. |
| Both devices edit a note, document, skill or routine | Compare the base revision. Preserve both candidates, show a diff, require an explicit resolution against the latest revision. Keep changed automation inactive. |
| A panel closes during generation | Keep any committed evidence. Mark unfinished local work interrupted on reopen. No queued instruction, automatic resubmission or reconstructed approval. |
| Cache quota or account quota runs out | Fail visibly before claiming success. Offer local export. Never evict pending writes to make space. |

Memory applies only to the matching origin or the chosen global scope. On another device, validate skill and routine imports as untrusted declarations, recompute fingerprints, resolve connections locally, and require local review before activation. A remote revision cannot replace an enabled definition silently. Automatic triggers start disabled. Keep built-in executable helpers in the installed extension.

## 4. Identity

The remaining identity, vault, managed model and billing sections describe the hosted release. The local test service uses only the device fixture in section 1.

**Proposed sign-in.** Start with Google OpenID Connect. The extension is a public client. Use [Chrome Identity](https://developer.chrome.com/docs/extensions/reference/api/identity) and [OAuth security guidance](https://www.rfc-editor.org/rfc/rfc9700.html) for the extension handoff.

1. On sign-in, generate a transaction-specific state and S256 PKCE challenge in the panel. Keep the verifier in memory. Allow only the registered extension callback for the environment.
2. The API brokers a separate [Google sign-in](https://developers.google.com/identity/openid-connect/openid-connect) with its own state and nonce. Validate the response with a maintained library, checking signature, issuer, audience, expiry and nonce. Identify the account by issuer and subject. Never link accounts by matching email alone.
3. Return a single-use, short-lived authorization code bound to the callback and challenge. Exchange it with the verifier for a device session. Keep the opaque access token in trusted session memory for five minutes. Seal a rotating refresh credential locally. Store only token digests on the server. Serialize refresh across panels and invalidate a session family on reuse.
4. Resolve account and active device on every authenticated request, including downloads and refresh. Recheck before sensitive commits. Revoke sessions transactionally, reject subsequent requests and interrupt active streams on revocation. Data already received may remain on an offline device.

**Isolation.** Bind each session to a verified, opaque account ID and device ID. Route with `env.ACCOUNTS.getByName(accountId)` only after verifying the session. Inside the object confirm the device is still active and the session matches. Authenticate checkout events separately and verify the customer mapping. Never allow a request body, record ID or arbitrary header to select an account. Test that identical record IDs in two accounts return only the caller’s data.

**Sign-out and switching.** Stop requests, broadcast invalidation, lock the vault, discard old callbacks and clear Cloud credentials and cached Cloud records for that account. Offer to export pending edits before voluntary sign-out. Offline sign-out clears local credentials immediately and explains that remote revocation still requires another signed-in device or expiry. On forced revocation, deny new access and clear local Cloud state on detection. Never reuse a pending queue under another account. Independent local chats and personal providers remain available.

## 5. Vault

Treat vault sync as a second opt-in with an independent release review. The existing profile key in `seal.js` remains on its device. Signing into Cloud alone cannot unlock secrets.

```text
Panel only                                      Cloud storage
Random recovery key ── wraps vault key ───────► Wrapped vault key
                               │
                               └── seals item ► Encrypted credential + metadata
New authorized panel + recovery key ◄────────── Envelopes over authenticated API
```

- **Set up.** Generate a random 256-bit recovery key and a separate random vault key in the extension. Show the recovery key once and verify the user saved it offline before accepting the first upload. Never place it in an API request, URL, trace, support record or synced setting.
- **Protect.** Use established Web Crypto authenticated encryption following [OWASP storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html). Use AES-256-GCM with a fresh unique 96-bit nonce per encryption under a given key. Bind account, vault generation, purpose, object ID, revision and format as authenticated data. Enforce per-key usage limits, reject authentication failures and require independent review of the format, rotation and recovery before launch.
- **Unlock and use.** An online authorized panel downloads the envelopes, unlocks locally and holds the key in memory until idle timeout, lock, sign-out or panel close. Resolve a credential only for its locally reviewed provider or destination. Treat a changed endpoint as a new connection. Never expose the value to the model, content script, exports, scheduled runs or logs. Server metadata still reveals item count, size and update times.
- **Replace or remove.** Require the current revision. Reject stale writes and deletion replays. On device loss, revoke its sessions, rotate affected credentials at their issuers and replace the vault generation with new keys. Stage the new ciphertext, verify locally and atomically switch generations. Revocation cannot erase copied keys.
- **Recover.** Proposed v1 requires the recovery key to unlock after closing the panel. If lost while locked everywhere, recovery is impossible. After fresh sign-in and explicit confirmation, reset to an empty vault and re-enter credentials. Account recovery cannot decrypt the previous vault. Validate this tradeoff with users before release.

A compromised unlocked profile can read secrets. A service able to roll back stored records could serve an old valid envelope to a fresh device. Detect decreasing revisions on known devices. Document the fresh-device limit and obtain a security review before enabling vault sync.

## 6. Managed AI

Start with one allowlisted text model supporting tool calls, bounded output and verifiable usage. The panel selects **Personal key** or **Managed** before sending. Keep the billing source fixed for the turn. Never switch providers or start billing after a failure. Scheduled hooks remain on their existing local configuration in v1.

```text
Each model call ──► validate ──► reserve ──► mark dispatch ──► stream to panel
                         │          │               │                │
                         └─ reject ─┘               │                └─ settle once
                                                    └─ uncertain ──► reconcile
```

1. Generate a request ID per provider call, including each follow-up after a tool result. A turn may make several calls. Store its ID before sending. Send the bounded model input and schemas over HTTPS. The gateway rejects unknown models, arbitrary destinations, client credentials and unsupported chargeable features. Keep provider keys server-side.
2. Compute a conservative upper bound for every billable token category using the pinned model limits and rates. If a safe bound is unavailable, refuse that model. Reserve in a single account-object transaction. Reserve only if both available credit and remaining cap cover the bound, including concurrent holds. Store the rate version and a keyed request digest. Commit before contacting the provider.
3. Only one worker can transition a request from reserved to dispatching. Disable automatic upstream retries. Stream the provider response to the live caller. A duplicate request with the same digest returns status or a receipt. A different digest under that ID fails. No replay of tool calls or storage of model bodies for retry.
4. Settle from verified usage in one transaction. Release the hold, post a unique debit and return a receipt. If the verified cost exceeds the bound, absorb the excess and suspend that model for investigation. A client disconnect requests cancellation. It cannot prove the provider did no work.
5. A stale undispatched reservation can be released atomically. Once dispatch may have occurred, reconcile by provider request ID. Do not send it again. A lost connection leaves provider completion uncertain. If usage remains unverifiable after a proposed 24 hours, release the hold, close the request with no user charge and absorb any later cost. A late response cannot reopen it.

**Example with illustrative amounts.** A user has $2 in credit and $0.30 left under the monthly cap. Tab A reserves $0.20. Tab B's $0.15 request pauses because only $0.10 remains. A settles for $0.08. The remaining cap is now $0.22 and the balance is $1.92. B can start on a new user request. There is no automatic retry.

## 7. Billing

Propose prepaid managed usage with manual top-ups and no automatic refill. The Cloud subscription covers sync independently. Keep the $10 subscription charge outside the usage cap. Publish rates and the billing source before the first paid call. A personal-key request never touches the gateway or wallet.

| Event | Authoritative behavior |
|---|---|
| Subscribe or top up | Create hosted Stripe Checkout from a server-side price ID. Bind the customer to the authenticated account. A browser redirect grants nothing. |
| Payment notification | Verify the signature on the raw body and store the event ID durably. Follow [Stripe webhook guidance](https://docs.stripe.com/webhooks) for duplicate and out-of-order deliveries. Reconcile the current subscription state. Credit a settled payment once per payment ID. |
| Model usage | Use integer microdollars, a versioned rate card and one rounding rule per request. Maintain immutable credits, debits and compensating entries. Count active reservations against both prepaid balance and the cap window in which they started. |
| Cap change or refund | A lower cap stops new reservations immediately when committed spend and holds meet it. Explain outstanding holds. Reverse refunded credits by payment ID. Freeze further managed calls on a shortfall. |
| Cancel or lose entitlement | Continue through the paid period. Then stop new sync writes and managed calls. Propose 30 days for authenticated read, export and deletion before purge. Keep local use independent. Settle unused credit policy before launch. |

The panel shows paid-through date, available credit, outstanding holds, cap and receipts by call and turn. Store the request ID, opaque turn ID, model, billable units, rate version, amount, currency, timestamp and outcome. Grouping calls for billing does not require a saved conversation. Periodically reconstruct balances from the ledger and compare payments with Stripe. On mismatch pause new managed spending for the affected account while preserving access to local tools and saved work.

## 8. API

The first cut implements only inventory, changes, mutations, and record and row reads on loopback. Use the same route shapes for the hosted service. All hosted routes use HTTPS under `/v1`, JSON except the live model stream and export, and explicit versioned schemas. Use bearer authorization without browser cookies or redirects for extension data requests. Authentication redirects and verified payment callbacks have dedicated handlers. Derive account and device from the session. Require idempotency keys for retriable writes and expected revisions for replacement or deletion. A replay receipt conveys no authority to read deleted data.

| Method and path | Contract |
|---|---|
| `GET /authorize`, `GET /auth/callback`, `POST /token` | Begin sign-in, handle identity callback, exchange one-time code or rotate refresh credential |
| `GET /me`, `GET /devices`, `DELETE /devices/{id}`, `POST /logout` | Account and entitlements, device list, revoke one device or end current session |
| `GET /inventory`, `GET /changes?after=…` | Page through IDs, revisions and deletion markers. Include the initial watermark or next cursor |
| `POST /mutations` | One atomic typed operation, such as creating a chat, appending a turn or rows, editing a note, resolving a conflict or deleting an artifact |
| `GET /records/{id}`, `GET /tables/{id}/rows`, `POST /search` | Fetch an authorized version, page rows or search accessible ordinary records. Keep search terms out of URLs |
| `GET /vault`, `PUT /vault/items/{id}`, `DELETE /vault/items/{id}`, `POST /vault/generations` | Fetch encrypted envelopes, replace or remove one item, initialize or rotate a complete generation |
| `GET /models`, `POST /ai/requests`, `GET /ai/requests/{id}`, `POST /ai/requests/{id}/cancel` | Rates and limits, live stream, status or receipt, best-effort cancellation |
| `GET /usage`, `PUT /usage/cap`, `POST /billing/checkout`, `POST /billing/portal` | Balance and receipts, cap changes, subscribe or top up, manage subscription |
| `POST /billing/webhook` | Stripe signature required. Deduplicate provider events separately from user operations |
| `POST /export`, `DELETE /account` | Require fresh authentication. Stream ordinary records as JSON and spreadsheet-safe CSV. Account deletion returns a purge receipt |

### Example append

The panel sends `POST /v1/mutations` with the operation UUID as its `Idempotency-Key`. Row cells follow the table's column order for schema version 3. The source ID must belong to the same account.

```json
{
  "kind": "rows.append",
  "tableId": "8198c6ba-f184-46cf-90a4-d43abac73ab7",
  "schemaVersion": 3,
  "sourceId": "c989450c-bc4d-43f4-922f-5dedcae4c04f",
  "rows": [
    {"id": "767205d7-89eb-4a64-85ad-de28a54ef36a", "cells": ["Hotel Arno", 185, "USD"]}
  ]
}
```

```json
{"status": "applied", "revision": 9, "sequence": 42, "rowsAdded": 1}
```

Return stable error codes without reflecting private data. Use 401 for expired sessions, 403 for revoked devices or lost entitlement, 404 for inaccessible records, 409 for revision or idempotency conflicts, 410 for expired cursors or known deleted IDs, 413 for size limits and 429 with retry guidance for throttling. Distinguish insufficient funds and cap exhaustion from retryable failures. A client refreshes at most once on expiry.

Split each append into parameterized SQLite statements within a single transaction to stay below the [statement limits](https://developers.cloudflare.com/durable-objects/platform/limits/). Start with 500 rows or 1 MiB per append, whichever comes first, and the extension's 10,000-row and 30-column table limits. Assign stable IDs to every batch. Track progress until all batches commit. Reject over-limit rows visibly. Page reads and exports, enforce owner quotas and throttle authentication, search and inference separately.

## 9. Delivery

### Build in this order

| Stage | Deliverable | Exit condition |
|---|---|---|
| 1 · Local backend and extension flow | One loopback Worker, SQLite-backed account objects, two Chrome profiles, synthetic data and the save/resume experience | Pass the local demonstration and usability gate below before deploying anything |
| 2 · Hosted sync pilot | Separate staging namespace, real sign-in, device revocation, export, deletion and disclosures | Verify two physical devices, hostile inputs, account isolation and restore after failure |
| 3 · Paid Cloud | Entitlements, saved research, memory and reviewed routine and skill definitions | Verify subscription lifecycle and safe local fallback |
| 4 · Independent releases | Vault and managed AI | Require a security review for recovery and a separate reconciliation test for billing |

**Local demonstration**

1. With all remote services disabled, save six synthetic rows in profile A, tab A. Open the same chat in tab B and append four rows from a second source.
2. Drop the response after the object commits. Restart the local Worker and Chrome with their state intact. Retry the pending write. Profile B must show ten rows, two sources and the discussion in order. Opening makes zero model calls and carries over no permissions.
3. Stop the local service, change a title and close the panel. Restart and confirm the pending edit survives. Reconnect and verify both profiles converge. Repeat with a conflicting edit and with a remote deletion.
4. Route one profile to a second fixture account. It must see none of the first account’s records. Verify a regular release build cannot contact the test backend.
5. Run the [usability gate](#experience) with someone unfamiliar with the feature. A backend that passes the data tests alone is insufficient.

**Hosted rollout.** Gate the vault and managed usage independently. Deploy server support before releasing the extension. An older client must leave unknown record types untouched and offer local export if it cannot sync safely.

### Release tests for issue #81

| Check | Evidence required before release |
|---|---|
| 1 · Continuity | Two tabs and two profiles pass the demonstration. Repeat with identical line items, interrupted batches, extra tabs and a dropped notification. |
| 2 · Local authority | Resume a chat containing hostile page text and an unfinished approval. Verify no attachment, Full access, website session, tool execution or remote grant transfers. Check new chats and exact-origin memory. |
| 3 · Offline conflicts | Edit both copies, delete from one, expire the other's cursor, reconnect in both orders and verify no data loss or resurrection. |
| 4 · Isolation and vault | Route two accounts with identical record IDs to separate objects. Try foreign IDs on every route. Revoke during sync, reject altered envelopes, test lost-key reset and inspect logs and exports for synthetic secrets. |
| 5 · Spending | Race two requests against one remaining balance. Test duplicate calls, interrupted streams, late settlement and retries after provider acceptance. Reconcile to at most one debit per request. |
| 6 · Plans | Capture network traffic on signed-out startup and local browsing. Verify zero Cloud requests. Check personal-key billing, delayed payment events, cancellation and cap exhaustion. |
| 7 · Disclosure | Walk through onboarding, save preview, managed input disclosure, vault recovery, retention, export and account deletion. Update both privacy documents, Store disclosures and extension architecture before enabling Cloud. |

### Operations and decisions before launch

- **Deletion.** Immediately deny access on account deletion, revoke devices, stop renewals and queue a purge of content, search data, vault and caches. Proposed targets are 24 hours for primary data and 30 days for backups. Maintain an independent deletion register through the backup window. Replay deletions and revocations before serving a restored database. Retain only separately justified financial records. Publish actual deadlines before accepting user data.
- **Observability.** Record aggregate latency, errors, pending age, unresolved holds and purge backlog. Exclude message bodies, URLs, prompts, headers, tokens and vault envelopes from application, proxy and platform logs. Alert on isolation failures and ledger discrepancies. Exercise restore and rollback in staging with synthetic accounts. Fail closed for Cloud writes and billing during outages. Leave local browsing available.
- **Unresolved choices.** Confirm data location and operating budget, identity provider, account quotas, retention and cancellation rules, recovery-key experience, initial model, rates, credit refunds and maximum unresolved hold time. The deployment stack and timing values here are proposals. The Free, Cloud and Team price structure comes from issue #81.
