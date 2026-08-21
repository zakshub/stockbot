# Architecture

## Style

The MVP uses a small ports-and-adapters architecture. Dependency direction is inward:

```text
WhatsApp/gateway adapter  --->  application command service
                                      |
                                      v
formatters <--- application services ---> repository interfaces
                     |                       ^
                     v                       |
               domain engines          SQLite repositories
```

No domain engine knows about SQLite, HTTP, PM2, WhatsApp, environment variables, or the
current clock. Application services coordinate those concerns through injected ports.

## Planned module layout

```text
src/
  app/                    command parser, application handler, and composition
  adapters/whatsapp/      Baileys production transport, health gateway, local console
  config/                 validated environment configuration
  database/               connection, migrations, seed, SQLite repositories
  domain/
    engines/              pure calculations
    repositories/         persistence interfaces
    types.ts              shared domain contracts
  presentation/           pure response formatters
  shared/                 clock, date, errors, numeric/text helpers
tests/
  unit/                   parser, engines, formatters
  integration/            repositories and end-to-end command service
```

## Core responsibilities

### Domain engines

- `portfolioEngine`: aggregates holdings and optional prices.
- `riskEngine`: returns the buying-power tier and aggregate deployment limits.
- `buyZoneEngine`: derives technical entry zones and ranks candidates.
- `sellZoneEngine`: derives profit/risk review zones without exceeding held quantity.
- `predictionEngine`: scores explicit factor inputs and returns transparent reasoning.
- `reviewEngine`: compares captured prediction reference price with an EOD close.

Engines are deterministic functions/classes. They do not persist their output.

### Application services

- Load required state through repository interfaces.
- Call engines.
- Persist snapshots, predictions, reviews, holdings, cash state, and journal rows.
- Apply a transaction to operations that must be atomic.
- Select latest prediction per symbol for an EOD review.
- Pass result models to pure presentation formatters.

### Repositories

Each aggregate has a small interface. SQLite classes implement prepared statements and
map rows to domain types. Callers never receive raw SQLite rows.

### WhatsApp boundary

The application exposes one provider-neutral contract:

```ts
handleText(message: { senderId: string; text: string }): Promise<string>
```

An adapter owns HTTP/console/Baileys translation. Production uses Baileys with an
owner allowlist and durable receipt repository. The generic HTTP bridge is health-only
in production and remains message-capable only for explicit local tests.

## Runtime flows

### Update holding

1. Adapter passes text to command service.
2. Parser returns a typed `UPDATE_HOLDING` command.
3. Service validates business invariants.
4. Within one SQLite transaction, repository updates/removes the holding and writes an
   `ADJUSTMENT` journal row.
5. Formatter returns a state-confirmation message with no execution wording.

### Predict symbol

1. Load the latest current-session intraday stock snapshot, optional holding,
   current-session market snapshot, and recent volumes.
2. Pure prediction engine returns score, direction, estimated probability, model
   version, and five reasoning entries.
3. Persist the immutable prediction with snapshot references and the captured price.
4. Format transparent output plus uncertainty notice.

### Review today

1. Resolve the configured local session date.
2. Load the latest prediction per symbol for that date.
3. Load the latest recorded close for each symbol/date.
4. Missing close becomes `PENDING`, not incorrect.
5. For available closes, pure review engine compares close with the prediction's own
   captured reference price and persists one idempotent review per prediction.
6. Formatter reports reviewed, correct, incorrect, pending, and accuracy (`N/A` when no
   result was reviewable).

## Error model

- Parser errors are expected user errors and return command guidance.
- Domain invariant errors are controlled and contain no stack trace in user output.
- Repository/startup errors are logged to stderr and cause a non-zero process exit when
  the application cannot safely start.
- Adapter errors return generic text/HTTP status while internal details remain in logs.

## Extensibility boundaries

- Replace SQLite by implementing repository interfaces.
- Add live market ingestion by writing snapshots through repositories/services.
- Replace Baileys later by implementing the same message adapter port; such a migration
  does not change commands, engines, repositories, or response formatters.
- Replace heuristic scoring behind the prediction engine contract while retaining a
  model version and complete reasoning.
- None of these extensions authorizes automated trade execution.
