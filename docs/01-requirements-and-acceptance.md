# Requirements and acceptance criteria

## Functional requirements

| ID | Requirement | Acceptance evidence |
|---|---|---|
| FR-01 | Persist the seven requested domain tables in SQLite. | Fresh migration creates `portfolio_holdings`, `cash_state`, `market_snapshots`, `stock_snapshots`, `predictions`, `prediction_reviews`, and `trade_journal`; constraints and foreign keys are tested. |
| FR-02 | Export all requested TypeScript types. | `Holding`, `StockSnapshot`, `MarketSnapshot`, `PredictionResult`, `Direction`, and `Action` are exported from the domain layer and used at boundaries. |
| FR-03 | Parse every requested command. | Parser tests cover all valid forms, normalization, precedence, malformed input, trailing input, and numeric limits. |
| FR-04 | Implement the six requested engines. | Portfolio, buy-zone, sell-zone, risk, prediction, and review engines are pure or dependency-injected and have focused tests. |
| FR-05 | Format the five requested response groups. | Portfolio, buy, sell, prediction, and EOD review formatters produce compact WhatsApp-readable text. |
| FR-06 | Score all five prediction factors. | Every result contains a reasoning entry for market, intraday position, average price, bid/ask pressure, and volume, including neutral entries when unavailable. |
| FR-07 | Map score to direction and capped probability. | Direction is exactly `UP`, `DOWN`, or `SIDEWAYS`; stored and displayed probability never exceeds 72%, including after rounding. |
| FR-08 | Apply buying-power discipline. | Boundary tests cover 0, 4,999.99, 5,000, 9,999.99, 10,000, 19,999.99, 20,000, 40,000, and 40,000.01; the aggregate suggested maximum never exceeds buying power or the tier cap. |
| FR-09 | Seed the supplied portfolio exactly once. | A new database contains the seven supplied rows and values; rerunning seed does not overwrite later user changes. |
| FR-10 | Provide PM2 deployment. | `ecosystem.config.cjs` starts compiled JavaScript with explicit environment defaults and restart settings. |
| FR-11 | Provide complete setup instructions. | Root `README.md` covers prerequisites, install, configuration, migration/seed, development, tests, build, run, PM2, commands, backup, limitations, and safety. |
| FR-12 | Keep WhatsApp transport separate. | Domain and application code import no WhatsApp SDK; an adapter invokes one application handler and transports plain text. |
| FR-13 | Review predictions at end of day. | `close` stores a close observation; `review today` evaluates the latest prediction per symbol for the local session date and reports pending closes separately. |
| FR-14 | Journal manual portfolio changes. | A successful `update` and zero-quantity removal writes one `ADJUSTMENT` audit row in the same transaction without claiming an executed trade. |
| FR-15 | Use Baileys as the production WhatsApp transport. | A linked-device socket receives new direct text, saves credential updates, reconnects safely, and sends formatted replies without changing business modules. |
| FR-16 | Enforce the owner-only activation gate. | Only a canonical phone JID derived from `WHATSAPP_ALLOWED_NUMBERS` can activate with `init stock` or receive a reply. A primary `@lid` identity is accepted only with a Baileys-provided phone alternate matching the allowlist; all other JIDs and non-direct-message sources are ignored. |
| FR-17 | Provide bounded stock-domain conversation. | When active, unknown free-form stock text uses the OpenAI Responses API with local portfolio context, bounded local history, and no state-changing model tools. |
| FR-18 | Make message delivery idempotent. | A durable receipt is claimed before execution, the response is stored before send, and duplicate events do not repeat mutations. |
| FR-19 | Provide isolated normal and stock personalities. | Normal owner chat uses Grok with the distilled Furqan behavior contract and reveals no stock expertise; `init stock` clears history and enters strict OpenAI-backed PSX specialist mode; deactivation clears history and returns to normal chat. |
| FR-20 | Keep a stable public identity. | Name/provider/model questions return only `Furqan`; internal vendor/model/routing details are not disclosed in owner-facing responses and the assistant does not fabricate a human biography. |

## Quality requirements

| ID | Requirement | Acceptance evidence |
|---|---|---|
| QR-01 | Strict TypeScript | `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes` are enabled; `npm run typecheck` passes. |
| QR-02 | Safe input handling | Parser rejects non-finite, negative, out-of-range, partial, and trailing-junk inputs; the HTTP adapter limits payload size and returns controlled errors. |
| QR-03 | Deterministic behavior | Engines accept explicit inputs and have no hidden network, clock, database, or transport access. |
| QR-04 | Migration safety | Migrations are versioned, transactional, and idempotent; foreign keys are enabled for every connection. |
| QR-05 | Restart safety | Startup migration and seed can run repeatedly; seed never resets an edited portfolio. |
| QR-06 | Prediction-language safety | User-facing estimates use `estimated`, `may`, and `uncertain`; tests reject certainty phrases such as `guaranteed`, `definitely`, `certain`, `sure win`, and directional `will`. |
| QR-07 | Test isolation | Integration tests use a fresh in-memory database and do not depend on test order, network, WhatsApp, or the production database. |
| QR-08 | Maintainable boundaries | Repositories are interfaces; SQLite implementations and adapters point inward to application/domain contracts. |
| QR-09 | Secret isolation | WhatsApp auth state, `FURQAN_OPENAI_API_KEY`, and `FURQAN_XAI_API_KEY` are Git-ignored, absent from SQLite/logs/source, and supplied from protected runtime paths/environment. |
| QR-10 | Transport isolation | Unit/integration tests use fake socket/model ports and require no WhatsApp login or OpenAI network call. |
| QR-11 | Signal credential log safety | A reproducible install-time patch removes dependency lifecycle logs that serialize Signal session objects; clean installation fails if the expected dependency source no longer matches. |

## Scope constraints

- Outputs are informational decision support, not trade instructions.
- A BUY or SELL table action is a rules-engine label. It has no execution side effect.
- Missing data is reported and contributes zero. The system never fabricates market,
  order-book, historical-volume, holding, or closing values.
- `predict all` covers symbols that have a latest intraday snapshot within the configured
  current session. A held symbol with no current-session price is reported as unavailable
  rather than assigned a stale or invented price.
- `review today` means the configured trading date, not an arbitrary rolling 24 hours.

## Requirements traceability

| User request | Primary specification | Planned implementation |
|---|---|---|
| SQLite tables | `03-data-model.md` | database migrations and SQLite repositories |
| TypeScript types | `02-architecture.md`, `03-data-model.md` | `src/domain/types.ts` |
| Commands | `04-command-contract.md` | parser and command service |
| Engines | `05-engine-methodology.md` | `src/domain/engines/*` |
| Formatters | `06-response-contracts.md` | `src/presentation/formatters/*` |
| Prediction logic | `05-engine-methodology.md` | prediction engine and prediction service |
| Buying-power discipline | `05-engine-methodology.md` | risk engine and buy-zone service |
| Initial portfolio | `03-data-model.md` | idempotent seed module |
| PM2 | `08-operations-and-security.md` | `ecosystem.config.cjs` |
| Setup README | `08-operations-and-security.md` | root `README.md` |
