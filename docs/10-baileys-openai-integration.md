# Baileys and OpenAI integration

Status: approved implementation contract  
Last updated: 2026-08-22

## Identity and access

- The WhatsApp account linked to Baileys is the dedicated bot number configured through
  `WHATSAPP_BOT_NUMBER` in the ignored local `.env`.
- The sole privileged owner is the first number configured through `WHATSAPP_ALLOWED_NUMBERS` in the
  ignored local `.env`.
- Other direct phone-number senders may receive restricted OpenAI/Furqan text replies only
  when `WHATSAPP_PUBLIC_REPLIES_ENABLED=true`. Groups, broadcasts, status messages,
  newsletters, unresolved LIDs, and messages from the linked account receive no response.
- Phone numbers in private `WHATSAPP_BLOCKED_NUMBERS` are silently denied before receipts,
  media download, application history, model calls, or sending. Denylist evaluation takes
  precedence over the public-replies switch.
- Modern WhatsApp may address a direct sender by an opaque `@lid` identity. The adapter
  authorizes such a message only when Baileys supplies a phone-number alternate JID that
  exactly matches `WHATSAPP_ALLOWED_NUMBERS`; it never treats LID digits as a phone number
  or infers an owner from contact names.
- Additional owners are not supported in this contract. Only the first configured number
  is privileged; any other direct number follows the public policy.
- The application verifies the connected WhatsApp identity after pairing. A session
  linked to a different bot number is not allowed to process messages.

## Product identity

The professional display name is **Furqan**. Owner-only Sabeen mode identifies as **Sabeen**. It communicates naturally in the owner's
requested language and may handle brief greetings and conversational
continuity. Its substantive expertise is restricted to PSX, stocks, the stored portfolio,
risk, and the deterministic project features.

Provider/model/vendor names are internal runtime configuration. Identity questions return
`Sabeen` in owner Sabeen mode and `Furqan` otherwise; a final sanitizer removes accidental
provider/model-name leakage.
Human-like tone is a style target, not permission to fabricate a human biography.

Furqan does not proactively add repetitive technology disclosures to every response.
It must not claim to be a human, invent a personal life, or deny that AI/software is
involved if asked directly. It must never claim guaranteed profit, guaranteed prediction,
live data that was not supplied, or completed trade execution.

## Activation contract

- Owner Sabeen mode starts active and stock specialist mode starts inactive on a fresh database.
- `init sabeen` selects owner-only Sabeen/Grok; `init furqan` selects owner-only Furqan/OpenAI.
- Only the authorized owner may send `init stock` to activate it. The legacy phrase
  `active stock` is rejected by the normal-mode stock gate.
- Activation is case-insensitive, whitespace-normalized, and persisted across restarts.
- Every activation/deactivation transition clears stored AI conversation history.
- `deactive stock` or `deactivate stock` returns to normal conversation mode.
- While stock mode is inactive, ordinary owner text uses Furqan's normal personality. Stock
  questions and deterministic stock commands receive one short activation instruction.
- While active, deterministic commands keep using the existing parser and engines.
  Free-form stock conversation is routed to OpenAI. Sabeen uses Grok without fallback;
  owner Furqan and restricted public Furqan use OpenAI without fallback.
- Text that starts like a documented deterministic command but is malformed is returned
  to the deterministic parser for precise syntax guidance; it is not sent to the model.

## Runtime flow

```text
direct WhatsApp sender
  -> WhatsApp network
  -> Baileys WebSocket linked to the dedicated bot account
  -> new direct text/media event filter
  -> LID/phone alternate resolution
  -> canonical sender denylist check
  -> sender classification (owner or restricted public)
  -> durable message receipt claim
  -> activation/domain router
       -> owner Sabeen -> Grok Responses API
       -> owner Furqan/public Furqan -> OpenAI Responses API
       -> active deterministic command -> engines/repositories/formatters
       -> active free-form stock chat -> OpenAI Responses API stock-mode prompt
  -> persist text response before network send; generated images are direct-send only
  -> Baileys sendMessage to the same owner JID
  -> mark receipt SENT
```

Baileys is the production message transport. The HTTP server is health-only in the
production composition root; its generic `/messages` bridge remains available only for
explicit local tests. The console adapter remains a deterministic command diagnostic.

## WhatsApp session lifecycle

- The first run displays a QR code in the terminal. The dedicated bot phone scans it
  through WhatsApp Linked Devices.
- Auth credentials and Signal keys are stored under `WHATSAPP_AUTH_DIR`, outside source
  control. Every credentials update must be persisted.
- Auth files grant effective access to the linked WhatsApp account. They must be excluded
  from Git, protected by filesystem permissions, backed up as secrets, and never logged.
- Third-party Signal session objects must never be emitted to stdout/stderr. The pinned
  `libsignal` dependency contains verbose session lifecycle logging, so installation must
  apply the repository-owned patch that removes those calls before production startup.
  A clean install is an acceptance path: an absent or failed patch must fail installation,
  not silently run with credential-bearing logs enabled.
- Temporary disconnects reconnect with bounded exponential delay.
- A logged-out session does not hot-loop. It stops reconnecting and requires deliberate
  operator pairing.
- PM2 runs exactly one forked instance. Multiple sockets for the same auth state are not
  supported.

## Inbound filtering and extraction

The adapter accepts direct owner text/media and, when enabled, public direct text. Public
media is rejected before download. For a direct `@lid` chat, the canonical sender is the Baileys-provided
`remoteJidAlt` or `participantAlt` phone JID. A LID message without a verified phone
alternate is ignored. The adapter also ignores:

- `fromMe` messages;
- `status@broadcast`, broadcast lists, groups, and newsletters;
- history/appends that are not new notification events;
- unsupported media, calls, reactions, protocol messages, and empty payloads;
- messages without a stable WhatsApp message id.

Ephemeral/view-once wrappers may contain supported text/media when Baileys exposes it.
Media captions are analysis questions, not deterministic state-changing commands. Full
limits and provider behavior are specified in `14-multimodal-and-dual-model-contract.md`.

## Durable delivery semantics

`processed_messages` is an infrastructure table keyed by the stable pair of sender JID
and WhatsApp message id. Processing follows this order:

1. Atomically claim the message id.
2. Ignore an already `SENT` or `IGNORED` message.
3. Execute a newly claimed command once.
4. Persist the generated response as `RESPONSE_READY` before sending it.
5. Send the stored response to the owner.
6. Mark it `SENT` only after Baileys confirms the send call.

Generated images are not persisted in SQLite. They are sent once and a send failure is
marked failed; the owner must request the image again.

If sending fails after step 4, reconnect/startup resends the stored response without
executing the command again. A process crash after claim but before response persistence
leaves a visible `RECEIVED` receipt and does not silently re-execute a potentially mutating
command. That rare case requires operator inspection rather than risking duplicate state.

## OpenAI conversation contract

- The official `openai` Node.js SDK and Responses API are used.
- `FURQAN_OPENAI_API_KEY` is read only from the environment and is never stored in SQLite,
  source, logs, PM2 config, or WhatsApp messages.
- `OPENAI_MODEL` is configurable and defaults to `gpt-5.4-mini`.
- API response storage is disabled (`store: false`). Recent conversation turns are kept
  locally in SQLite and a bounded window is sent on each request.
- Each request includes current stored holdings, cash/buying power, latest locally stored
  prices, and the latest locally stored predictions as context. Missing/live data is
  explicitly labeled unavailable.
- The model cannot write repositories or execute tools. All state-changing portfolio
  actions still require exact deterministic commands.
- Output length, history length, request timeout, and concurrent owner requests are
  bounded. API errors produce a short safe owner-facing failure without leaking keys or
  provider details.

## xAI conversation contract

- `FURQAN_XAI_API_KEY` is environment-only and never logged or persisted.
- Owner Sabeen conversation uses Grok through xAI's Responses-compatible endpoint.
  Public, owner Furqan, and stock modes never silently fall back from OpenAI to Grok.
- The same Furqan truthfulness/personality boundaries apply to both providers.
- A second provider is consulted only on an explicit double-check/second-opinion intention;
  it supplies one compact advisory and never starts an iterative model loop.

## Internal tables

The seven requested financial tables remain unchanged. The following infrastructure
tables support transport and conversation reliability and are not trading records:

- `assistant_state`: singleton owner persona/stock state and configured owner identity.
- `assistant_messages`: bounded sender-isolated conversation history.
- `processed_messages`: inbound idempotency, persisted response, and delivery status.

## Security and platform limitation

Baileys automates a WhatsApp Web linked-device connection and is not an official Meta
Business API integration. Protocol changes, logout, or account restrictions can disrupt
service. The application must use a dedicated account, avoid bulk/unsolicited messaging,
and make no claim that any usage pattern is ban-proof.

## Acceptance criteria

1. First start emits a QR and successful scan connects only the configured bot account.
2. `init sabeen`, `init furqan`, and `init stock` persist only for the owner; the same text
   from anyone else changes no state and makes no model call.
3. `portfolio` from the owner returns exactly one deterministic response.
4. A free-form PSX question from the active owner uses the configured OpenAI model and
   natural language while preserving uncertainty and data-source boundaries.
5. A duplicate WhatsApp event never repeats a holding/cash/price/prediction mutation.
6. Restart restores SQLite, activation, WhatsApp auth, and pending-response delivery
   without requiring a new QR when credentials remain valid.
7. A direct owner message delivered with an `@lid` primary JID and matching phone-number
   alternate passes the allowlist; the same LID without a phone alternate is ignored.
8. Groups/status/unsupported-media/from-self events never reach the application handler;
   unauthorized supported media is rejected before download.
9. A logged-out session stops and asks for deliberate re-pairing.
10. Tests use fake sockets and a fake language model; CI requires neither WhatsApp nor an
   dedicated OpenAI API key.
11. No code path places, queues, or simulates a broker order.
12. Opening or closing a Signal session emits no session object, private key, root key, or
    chain material to application/PM2 logs after a clean dependency installation.
