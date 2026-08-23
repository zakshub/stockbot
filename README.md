# psx-signalbot

`psx-signalbot` is a strict TypeScript/Node.js PSX portfolio assistant with one privileged
owner. It uses a dedicated Baileys-linked WhatsApp account, persists state in SQLite, produces
portfolio/buy/sell tables, records transparent heuristic direction estimates, and
reviews them against manually recorded closes. Owner Sabeen chat uses Grok; owner Furqan,
restricted public chat, and stock mode use OpenAI. After the owner sends `init stock`, isolated stock-guru
mode uses the OpenAI Responses API with bounded local context. Owner voice notes, JPEG/PNG
images, short videos, and explicit image-generation prompts are supported.

It does not include a mobile app, a broker connection, order placement, or automated
trade execution. Its score-derived probability is not a calibrated forecast. Market
outcomes remain uncertain.

The complete implementation contracts are in [docs/README.md](docs/README.md).

## Prerequisites

- Node.js 22 or newer (Node.js 24 LTS recommended for production)
- npm
- A supported C/C++ build toolchain only if npm cannot obtain a prebuilt
  `better-sqlite3` binary for your Node.js/platform combination
- PM2 only for the optional production process workflow
- FFmpeg on `PATH` for incoming video analysis
- A dedicated WhatsApp account, configured only in the local `.env`, able to scan a Linked Devices QR
- The sole owner WhatsApp number, configured only in the local `.env`
- An OpenAI API key with billing/usage limits configured for free-form conversation
- An xAI API key for owner-only Sabeen conversation

## Install and configure

```powershell
git clone <your-repository-url> psx-signalbot
Set-Location psx-signalbot
npm ci
Copy-Item .env.example .env
```

Edit the new `.env` and set `FURQAN_OPENAI_API_KEY` and `FURQAN_XAI_API_KEY`. Never paste either
key into WhatsApp, Git, screenshots, or this chat. The `.env` file and WhatsApp auth directory
are Git-ignored and must remain private.

The private `docs/personality/owner/sabeen.txt` is intentionally absent from Git clones. Copy
your reviewed local source into that exact path through a private channel before startup, then
verify existence without printing it:

```powershell
Test-Path .\docs\personality\owner\sabeen.txt
npm run persona:status
```

Do not place API keys, passwords, OTPs, tokens, card data, or other secrets in this file: its
full current content is sent to xAI for every owner Sabeen response.

Defaults:

| Variable | Default | Meaning |
|---|---|---|
| `NODE_ENV` | `development` | runtime mode |
| `DB_PATH` | `./data/psx-signalbot.sqlite` | SQLite path |
| `APP_TIME_ZONE` | `Asia/Karachi` | trading-date zone |
| `HOST` | `127.0.0.1` | HTTP bridge bind address |
| `PORT` | `3000` | HTTP bridge port (1–65,535) |
| `MAX_BODY_BYTES` | `16384` | maximum request body (1–1,048,576) |
| `WHATSAPP_BOT_NUMBER` | required, no public default | dedicated account identity check |
| `WHATSAPP_ALLOWED_NUMBERS` | required, no public default | first number is the sole privileged owner |
| `WHATSAPP_BLOCKED_NUMBERS` | empty | comma-separated private denylist; blocked senders always receive silence |
| `WHATSAPP_PUBLIC_REPLIES_ENABLED` | `false` | allow restricted text-only OpenAI/Furqan replies to other direct numbers |
| `WHATSAPP_PUBLIC_MAX_MESSAGES_PER_MINUTE` | `6` | per-public-number OpenAI conversation limit (1–60) |
| `WHATSAPP_AUTH_DIR` | `./data/whatsapp-auth` | persistent secret linked-device state |
| `WHATSAPP_RECONNECT_MAX_MS` | `60000` | reconnect delay ceiling |
| `FURQAN_OPENAI_API_KEY` | none | dedicated project secret for natural stock conversation |
| `FURQAN_XAI_API_KEY` | none | xAI secret for owner Sabeen conversation |
| `FURQAN_PUBLIC_NAME` | `Furqan` | only user-facing assistant identity |
| `STOCK_ACTIVATION_COMMAND` | `init stock` | exact owner-only stock-mode activation phrase |
| `NORMAL_CONVERSATION_PROVIDER` | `XAI` | enforced normal final-response provider |
| `STOCK_CONVERSATION_PROVIDER` | `OPENAI` | enforced stock final-response provider |
| `OWNER_DEFAULT_PERSONA` | `SABEEN` | enforced fresh-database owner persona |
| `SABEEN_PERSONALITY_PATH` | `./docs/personality/owner/runtime-profile.md` | tracked compact persona boundary profile |
| `SABEEN_PRIVATE_SOURCE_PATH` | `./docs/personality/owner/sabeen.txt` | private, Git-ignored Sabeen source reloaded for each Sabeen request |
| `SABEEN_LEARNING_ENABLED` | `true` | enable owner-confirmed preference memory |
| `SABEEN_LEARNING_REQUIRES_CONFIRMATION` | `true` | fixed safety invariant; startup rejects `false` |
| `SABEEN_MAX_APPROVED_PREFERENCES` | `100` | maximum approved rows sent to Sabeen (1–500) |
| `OPENAI_MODEL` | `gpt-5.4-mini` | configurable Responses API model |
| `OPENAI_TIMEOUT_MS` | `30000` | model request timeout |
| `OPENAI_MAX_OUTPUT_TOKENS` | `800` | model response ceiling |
| `OPENAI_TRANSCRIPTION_MODEL` | `gpt-transcribe` | voice/audio transcription model |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2` | generated-image model |
| `XAI_MODEL` | `grok-4.6` | normal-conversation Responses API model |
| `XAI_TIMEOUT_MS` | `30000` | xAI request timeout |
| `MEDIA_IMAGE_MAX_BYTES` | `10485760` | authorized JPEG/PNG input limit |
| `MEDIA_AUDIO_MAX_BYTES` | `20971520` | authorized voice/audio input limit |
| `MEDIA_VIDEO_MAX_BYTES` | `41943040` | authorized video input limit |
| `FFMPEG_PATH` | `ffmpeg` | FFmpeg executable for video decomposition |
| `VIDEO_MAX_FRAMES` | `12` | maximum sampled frames per video |
| `VIDEO_FRAME_INTERVAL_SECONDS` | `10` | video frame sampling interval |
| `ASSISTANT_HISTORY_LIMIT` | `20` | bounded local conversation turns |

Validate the effective configuration without printing secrets:

```powershell
npm run config:check
npm run persona:status
```

Use an absolute persistent path in production. The application creates its parent
directory when possible.

## Initialize the database

```powershell
npm run db:init
```

Initialization applies versioned migrations, enables SQLite integrity pragmas, creates
the seven requested domain tables plus transport/conversation infrastructure tables,
inserts a zero-valued cash state if absent, and
inserts these holdings only when their symbols do not already exist:

| Symbol | Quantity | Average price (PKR) |
|---|---:|---:|
| EFERT | 190 | 189.51 |
| ENGROH | 70 | 270.95 |
| KEL | 329 | 7.88 |
| LUCK | 40 | 469.25 |
| MARI | 15 | 689.60 |
| OGDC | 68 | 329.63 |
| PAEL | 1 | 45.38 |

Startup repeats migration/seed safely. Existing edited holdings are not reset, and a
holding removed through `update <symbol> qty 0 avg 0` is not re-created on restart.

## Develop, test, and build

```powershell
npm run typecheck
npm test
npm run build
npm run smoke
```

Or run the main quality gate:

```powershell
npm run check
```

Development server:

```powershell
npm run dev
```

Compiled server:

```powershell
npm run build
npm start
```

Local interactive command console:

```powershell
npm run cli
```

## Pair the dedicated WhatsApp account

Close any already-running `npm run dev` or PM2 process, then run:

```powershell
npm run db:init
npm run config:check
npm run whatsapp:pair
```

On the phone logged into the dedicated bot account:

1. Open WhatsApp.
2. Open **Linked devices**.
3. Choose **Link a device**.
4. Scan the terminal QR.
5. Wait for `Furqan WhatsApp connection opened for the configured bot account.`

Keep that terminal running for local use, or stop it with `Ctrl+C` and start PM2. A valid
saved session normally reconnects without another QR. If the wrong WhatsApp account is
scanned, the process refuses to handle messages.

From the owner number configured in `.env`, send:

```text
init sabeen
init furqan
init stock
portfolio
```

When public replies are enabled, other direct phone numbers receive professional Furqan
through OpenAI for ordinary text only. Their media is not downloaded; persona/stock commands,
portfolio state, and stock expertise remain owner-only. Groups, statuses, broadcasts,
unresolved LIDs, and messages sent by the bot account receive no reply.

Numbers in `WHATSAPP_BLOCKED_NUMBERS` are silently ignored before receipts, history, media,
model calls, or retries. Keep real denylisted numbers only in `.env`.

Multimodal owner tests:

1. Send a short voice note; expect a text reply based on its transcript.
2. Send a JPEG/PNG screenshot with a question in its caption; expect a text explanation.
3. Send `pic banao rainy Karachi at night`; expect one generated image.
4. Send a short MP4 with a caption; expect a text response explicitly based on sampled
   frames and extracted audio, not a claim of frame-perfect video inspection.
5. Send `double check` or `mashwara` inside a free-form question; expect one bounded
   second-provider review before the mode's primary provider answers.

Voice transcripts do not execute deterministic state-changing commands. Send portfolio,
cash, price, and other commands as text so transcription uncertainty cannot alter state.

## HTTP health adapter

The service binds to loopback by default and exposes:

- `GET /health`
- production does not expose `POST /messages`

PowerShell example:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/health

```

Baileys uses an outbound WhatsApp Web WebSocket connection, not this HTTP route. Bind the
health endpoint to loopback unless a protected monitoring proxy requires otherwise.

## Commands

```text
init sabeen
init furqan
init stock
deactive stock
remember that <preference>
yes remember
no forget
what do you remember about me
show pending preferences
approve preference <id>
reject preference <id>
forget preference <id>
help
portfolio
cash <amount>
buying power <amount>
update <symbol> qty <number> avg <number>
price <symbol> <price> low <low> high <high> volume <volume>
price <symbol> <price> low <low> high <high> volume <volume> bid <bidVolume> ask <askVolume>
predict <symbol>
predict all
buy table
sell table
close <symbol> <price>
review today
```

Important semantics:

- A fresh owner state is Sabeen. `init sabeen` selects Sabeen/Grok; `init furqan` selects
  professional Furqan/OpenAI. Both keep stock capability hidden and inactive.
- OpenAI is primary for active-stock conversation, public Furqan text, transcription, and
  image generation. Grok is never used for a non-owner sender.
- Public Furqan uses isolated bounded conversation history, avoids canned re-introductions and
  repetition, and does not end every response with a question. It asks a follow-up only when
  genuinely necessary. It does not volunteer technical internals, but it also cannot falsely
  claim that a real human is operating the account if directly challenged.
- The active owner identity is `Sabeen` in Sabeen mode and `Furqan` otherwise. Internal
  provider/model names are not disclosed.
- `init stock` is the owner-only persistent specialist gate. Every persona/stock transition
  clears owner history so contexts do not mix.
- Only owner Sabeen mode can learn preferences. Automatic candidates remain pending until
  `yes remember`; `remember that ...` is explicit approval. Approved memory is auditable in
  SQLite and mirrored into the Git-ignored private `sabeen.txt` managed appendix.
- The full current private Sabeen source and approved preferences are transmitted to xAI on
  every Sabeen request. Keep that file free of secrets and expect higher input-token usage.
- `cash` and `buying power` are independent user-reported state.
- `update` sets an absolute holding state and journals a manual adjustment. Quantity
  zero with average zero removes the holding.
- `price` records an intraday observation. Bid/ask volumes are optional but must be
  supplied together.
- `close` records an EOD price for review; it does not sell or remove a holding.
- `predict`, `predict all`, and the buy/sell tables require current-session intraday
  observations; older observations are not presented as today's signal.
- Buy-table amounts share one aggregate buying-power cap; they are not separate orders.
- BUY/SELL/HOLD/WATCH are rules-engine labels only. No command places a trade.
- MVP price/average inputs are limited to PKR 0.01–1 trillion; cash, buying power,
  quantities, and volumes are limited to 0–1 trillion to keep arithmetic bounded.

## Prediction and review

The `heuristic-v1` engine scores five factors:

1. market trend;
2. intraday position within low/high;
3. price relative to the user's average;
4. bid/ask volume pressure when available;
5. unusual volume with adequate prior observations.

Unavailable factors contribute zero and appear in the reasoning. The total maps to
`UP`, `DOWN`, or `SIDEWAYS`; the displayed score-derived probability is capped at 72%.
A single raw volume has no directional meaning, and no market snapshot is invented.

`review today` uses the configured Pakistan trading date, selects the latest prediction
per symbol, compares each prediction's captured reference price with the recorded close,
and treats moves within 0.50% as sideways. Missing closes are pending, not incorrect.

## Architecture

```text
HTTP/console/WhatsApp adapter -> command handler -> services/engines
                                             -> repository interfaces
                                             -> SQLite implementations
                               <- pure response formatters
```

- `src/domain` contains types, repository ports, and pure engines.
- `src/app` parses commands and coordinates transport-neutral application use cases.
- `src/presentation` formats plain text.
- `src/database` contains SQLite-only code.
- `src/adapters/whatsapp` contains transport-only code.
- `src/index.ts` is the composition root.

## PM2 deployment

Install PM2 using your deployment policy, then:

```powershell
npm ci
npm run check
npm run db:init
pm2 start ecosystem.config.cjs
pm2 status
pm2 logs psx-signalbot
pm2 save
```

After a tested update, use a hard restart so two Baileys sockets never overlap:

```powershell
npm ci
npm run check
pm2 restart ecosystem.config.cjs --update-env
```

The ecosystem file uses one forked process to protect SQLite and the single Baileys auth
session. PM2 runs `dist/index.js`, so build before start/reload. `FURQAN_OPENAI_API_KEY` comes
from the protected `.env`, not the ecosystem file.

## Backup and restore

The safest simple backup is taken while the application is stopped:

1. `pm2 stop psx-signalbot`.
2. Copy the SQLite file and `data/whatsapp-auth` to protected storage.
3. Start the app and verify `/health`.
4. Periodically test a copied database at a different `DB_PATH`.

If backing up online, use a SQLite-aware online backup method. Copying only the main
file during active WAL writes can produce an inconsistent backup.

## Known MVP limitations

- “Human-like” currently means context-aware language style. Random response delays, typing
  presence, and read/seen timing are not implemented. Model instructions reduce repetition and
  unnecessary questions but cannot mathematically guarantee zero semantic repetition.
- Single shared portfolio; only the number in `WHATSAPP_ALLOWED_NUMBERS` is initially authorized.
- Manual market/close inputs and no live PSX market feed.
- No command populates `market_snapshots`; a future data provider can use its repository.
- No brokerage fees, tax, slippage, liquidity, dividend, or corporate-action model.
- Baileys is unofficial and may break, log out, or face account restrictions when
  WhatsApp Web changes. No usage pattern is represented as ban-proof.
- Free-form responses depend on the configured OpenAI API key, account quota, model
availability, and network. Sabeen responses also depend on xAI availability.
  Deterministic commands remain local.
- Video understanding samples frames and transcribes available audio through local FFmpeg;
  it can miss events between samples and is unavailable when FFmpeg is missing.
- Generated images are delivered directly and not retained for automatic retry.
- No mobile app and no broker/order integration.

Review the methodology and safety details in
[docs/05-engine-methodology.md](docs/05-engine-methodology.md) and
[docs/08-operations-and-security.md](docs/08-operations-and-security.md) before use. Follow
[docs/13-vps-24x7-deployment-runbook.md](docs/13-vps-24x7-deployment-runbook.md) for the
production VPS handoff. Multimodal/provider behavior is fixed in
[docs/14-multimodal-and-dual-model-contract.md](docs/14-multimodal-and-dual-model-contract.md).
