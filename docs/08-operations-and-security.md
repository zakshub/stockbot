# Operations and security

## Runtime baseline

- Node.js 22 or newer supported LTS runtime; Node.js 24 LTS is recommended for production.
- npm for dependency installation and scripts.
- SQLite database stored at `DB_PATH`.
- PM2 runs compiled JavaScript, never the TypeScript development runner.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | runtime mode |
| `DB_PATH` | `./data/psx-signalbot.sqlite` | SQLite file path |
| `APP_TIME_ZONE` | `Asia/Karachi` | trading/session date calculation |
| `HOST` | `127.0.0.1` | generic HTTP adapter bind address |
| `PORT` | `3000` | generic HTTP adapter port, valid range 1–65,535 |
| `MAX_BODY_BYTES` | `16384` | inbound JSON payload limit, valid range 1–1,048,576 |
| `WHATSAPP_BOT_NUMBER` | required; local `.env` only | expected dedicated linked account |
| `WHATSAPP_ALLOWED_NUMBERS` | required; local `.env` only | comma-separated explicit owner allowlist |
| `WHATSAPP_BLOCKED_NUMBERS` | empty; local `.env` only | comma-separated silent denylist applied before processing |
| `WHATSAPP_AUTH_DIR` | `./data/whatsapp-auth` | protected Baileys credential/key directory |
| `WHATSAPP_RECONNECT_MAX_MS` | `60000` | reconnect backoff ceiling |
| `FURQAN_OPENAI_API_KEY` | none | dedicated project API key for free-form stock conversation |
| `OPENAI_MODEL` | `gpt-5.4-mini` | Responses API model id |
| `OPENAI_TIMEOUT_MS` | `30000` | bounded model request timeout |
| `OPENAI_MAX_OUTPUT_TOKENS` | `800` | response generation ceiling |
| `ASSISTANT_HISTORY_LIMIT` | `20` | locally retained recent conversation turns |

Configuration is validated at startup. Production should use an absolute database path
owned by the service account.

The root `.env` file is loaded at runtime and is Git-ignored. It is suitable for this
single-host MVP if its filesystem ACL is restricted. Do not put `FURQAN_OPENAI_API_KEY` in the
PM2 ecosystem file, repository, SQLite, terminal screenshots, or chat.

## Baileys and HTTP boundaries

Baileys is the production inbound/outbound transport. The first run prints a QR that must
be scanned from the dedicated bot account's Linked Devices screen. The connected account
is checked against `WHATSAPP_BOT_NUMBER`; a mismatch disables processing. Direct owner traffic
is accepted, and restricted public text is accepted only when explicitly enabled. A sender in
`WHATSAPP_BLOCKED_NUMBERS` is always dropped first and receives no processing or response.

The generic bridge exposes:

- `GET /health` for liveness.
- `POST /messages` with a small JSON object containing `senderId` and `text`.

The production composition root disables `POST /messages`; only `GET /health` remains.
The message route is retained solely for adapter tests/local embedding and must not be
exposed as an authorization bypass.

## Security controls

- Strict full-input parsing and symbol normalization.
- Prepared SQLite statements; no SQL built from command text.
- Request-size limit and JSON content-type validation.
- No secrets, tokens, WhatsApp auth directory, portfolio database, or `.env` committed.
- Controlled user errors; operational errors logged without returning internals.
- SQLite foreign keys, constraints, transactions, busy timeout, and WAL for file DBs.
- Service should run as an unprivileged account with write access only to its data/log
  directories.

## Data handling

Portfolio, message text, and sender identifiers are private financial/personal data.
The runtime persists authorized inbound command text for delivery idempotency and a
bounded free-form conversation history. Logs must not print complete incoming commands.
Database backups therefore contain sensitive conversation and financial state.

## Backup and recovery

- Stop writes or use SQLite's online backup mechanism before copying the database.
- Back up the database and WAL/SHM consistently if the process remains active.
- Back up `WHATSAPP_AUTH_DIR` only into protected secret storage. Possession of that
  directory may permit use of the linked account.
- Test restoration to a different path before relying on a backup.
- Migrations run forward on startup; retain a pre-deployment backup for rollback.

## PM2

`ecosystem.config.cjs` must:

- set `cwd` to the project directory and run `dist/index.js`;
- use one instance because SQLite write concurrency is local and modest;
- restart on failure with bounded delay and memory limit;
- provide environment defaults without embedding credentials;
- merge logs through PM2 while avoiding raw incoming-message logging.

Typical lifecycle is install, test, build, initialize DB, then `pm2 start` and
`pm2 save`. Updates use a hard `pm2 restart`, not zero-downtime reload, because overlapping
processes must not share one Baileys auth state. The full host procedure is in
`13-vps-24x7-deployment-runbook.md`.

## Financial-safety posture

- The system provides heuristic estimates and user-defined rule tables.
- It omits brokerage fees, taxes, slippage, liquidity constraints, dividends, corporate
  actions, and personal suitability.
- It cannot place trades.
- The 72% value is only a score-derived cap, not demonstrated accuracy.
- Users must verify market data and make their own decisions.
