# SQLite data model

## Database rules

- Enable `PRAGMA foreign_keys = ON`, WAL journal mode for file databases, and a busy
  timeout on every connection.
- Use versioned migrations recorded in an additional internal `schema_migrations`
  table.
- Store instants as UTC ISO-8601 text and trading dates as `YYYY-MM-DD` in the configured
  time zone.
- Normalize symbols to uppercase before persistence.
- Use prepared statements for values and transactions for multi-row invariants.

## Tables

### `portfolio_holdings`

| Column | Contract |
|---|---|
| `symbol` | `TEXT PRIMARY KEY`, normalized symbol |
| `quantity` | `INTEGER NOT NULL CHECK quantity > 0` |
| `average_price` | `REAL NOT NULL CHECK average_price > 0` |
| `created_at` | UTC timestamp |
| `updated_at` | UTC timestamp |

A command with quantity zero removes the holding rather than storing a zero holding.
Removal and update are both journaled as manual adjustments.

### `cash_state`

| Column | Contract |
|---|---|
| `id` | singleton integer, always `1` |
| `cash_balance` | non-negative `REAL` |
| `buying_power` | non-negative `REAL` |
| `updated_at` | UTC timestamp |

Cash and buying power are intentionally independent user inputs. Risk calculations use
`buying_power`. Neither value triggers an order.

### `market_snapshots`

| Column | Contract |
|---|---|
| `id` | integer primary key |
| `session_date` | local trading date |
| `recorded_at` | UTC timestamp |
| `index_value` | nullable positive `REAL` |
| `change_percent` | nullable finite `REAL` |
| `trend` | nullable `UP`, `DOWN`, or `SIDEWAYS` |

The MVP has a repository/API contract but no user command or live feed for this table.

### `stock_snapshots`

| Column | Contract |
|---|---|
| `id` | integer primary key |
| `symbol` | normalized symbol, indexed |
| `snapshot_type` | `INTRADAY` or `CLOSE` |
| `session_date` | local trading date, indexed with symbol/type |
| `recorded_at` | UTC timestamp |
| `price` | positive `REAL`; captured reference price |
| `low` / `high` | nullable positive intraday bounds; `low <= price <= high` at service boundary |
| `volume` | nullable non-negative integer |
| `bid_volume` / `ask_volume` | nullable non-negative integer |

`CLOSE` rows need only `price`. An intraday snapshot from the `price` command requires
low, high, and volume. Optional bid/ask volumes may be ingested by an adapter or by the
documented optional command suffix.

### `predictions`

| Column | Contract |
|---|---|
| `id` | integer primary key |
| `symbol` / `session_date` | indexed lookup identity |
| `stock_snapshot_id` | required FK to the captured intraday snapshot |
| `market_snapshot_id` | nullable FK |
| `reference_price` | required positive price copied for immutable review semantics |
| `direction` | `UP`, `DOWN`, or `SIDEWAYS` |
| `score` | finite numeric score |
| `probability` | `REAL CHECK 0 <= probability <= 0.72` |
| `reasoning_json` | JSON array containing exactly one entry for each of the five factors |
| `model_version` | version string, initially `heuristic-v1` |
| `created_at` | UTC timestamp |

Predictions are immutable audit records. Review selection uses the latest (`created_at`,
then `id`) prediction per symbol/session.

Repository validation and SQLite insert/update triggers reject missing, duplicated, or
unknown reasoning factors so presentation never has to conceal a malformed audit row.

### `prediction_reviews`

| Column | Contract |
|---|---|
| `id` | integer primary key |
| `prediction_id` | unique FK; makes review idempotent |
| `session_date` | reviewed trading date |
| `actual_close` | positive `REAL` |
| `actual_direction` | `UP`, `DOWN`, or `SIDEWAYS` |
| `is_correct` | SQLite boolean `0` or `1` |
| `change_percent` | close vs prediction reference price |
| `reviewed_at` | UTC timestamp |

Re-running against the same close keeps the existing row. If the user records a newer
corrected close for that session, the same linked review is recalculated and updated;
no duplicate review is created.

### `trade_journal`

| Column | Contract |
|---|---|
| `id` | integer primary key |
| `symbol` | normalized symbol |
| `action` | `ADJUSTMENT` in this MVP |
| `quantity_delta` | signed integer |
| `previous_quantity` / `new_quantity` | non-negative integers |
| `previous_average_price` / `new_average_price` | nullable/non-negative values |
| `note` | explicit manual-state-sync text |
| `created_at` | UTC timestamp |

The journal is an audit log, not an execution log. Seed rows do not fabricate trades.

## Requested TypeScript contracts

- `Holding`: symbol, quantity, averagePrice, createdAt, updatedAt.
- `StockSnapshot`: identity plus type, sessionDate, recordedAt, price, optional range,
  volume, and order-book volumes.
- `MarketSnapshot`: identity plus date/time, optional index value/change/trend.
- `PredictionResult`: symbol, reference price, direction, score, probability, model
  version, generated time, and non-empty reasoning entries.
- `Direction`: `'UP' | 'DOWN' | 'SIDEWAYS'`.
- `Action`: `'BUY' | 'SELL' | 'HOLD' | 'WATCH'`.

Journal action is deliberately a separate `'ADJUSTMENT'` contract so a manual update is
never mislabeled as BUY or SELL.

## Initial seed

| Symbol | Quantity | Average price |
|---|---:|---:|
| EFERT | 190 | 189.51 |
| ENGROH | 70 | 270.95 |
| KEL | 329 | 7.88 |
| LUCK | 40 | 469.25 |
| MARI | 15 | 689.60 |
| OGDC | 68 | 329.63 |
| PAEL | 1 | 45.38 |

Seed uses insert-if-absent semantics. A missing default symbol is inserted only when no
manual adjustment history exists for that symbol, so an explicit zero-quantity removal
is not undone on restart. It never overwrites a row after the user edits it. The
singleton cash row is initialized to zero values if absent.

## Infrastructure tables for the WhatsApp/AI runtime

The financial domain still consists of the seven requested tables. Migration version 3
adds `assistant_state`, `assistant_messages`, and `processed_messages` as infrastructure
state. Their exact delivery, activation, retention, and secret boundaries are defined in
[`10-baileys-openai-integration.md`](10-baileys-openai-integration.md). WhatsApp auth
keys and the OpenAI API key are deliberately not stored in these tables.

Migration version 5 adds `owner_preferences` for confirmed owner-only Sabeen memory.
SQLite is authoritative; the private personality source receives only a generated mirror
of approved rows.

### `owner_preferences`

| Column | Contract |
|---|---|
| `id` | integer primary key exposed to owner approval/forget commands |
| `owner_jid` | normalized sole-owner JID |
| `normalized_text` | whitespace/case-normalized duplicate key, unique per owner |
| `preference_text` | bounded preference text; never a secret vault |
| `source_kind` | `AUTO` or `EXPLICIT` |
| `status` | `PENDING`, `APPROVED`, `REJECTED`, or `FORGOTTEN` |
| `source_message_id` | optional originating WhatsApp message ID |
| `created_at` / `updated_at` | UTC audit timestamps |

Only `APPROVED` rows enter a Sabeen model request. Public, Furqan, and stock modes cannot
read or mutate this table. See
[`16-sabeen-confirmed-learning-contract.md`](16-sabeen-confirmed-learning-contract.md).
