# Command contract

## General parsing rules

- Commands are case-insensitive and tolerate repeated whitespace and surrounding space.
- The parser anchors the entire input. Extra tokens are rejected.
- Symbols are normalized to uppercase and must match `[A-Z0-9.-]{1,12}`.
- Decimal values must be finite and written as ordinary decimal notation; exponent,
  `NaN`, `Infinity`, commas, currency signs, and negatives are rejected.
- Prices and averages must be PKR 0.01–1,000,000,000,000. Cash and buying power must be
  PKR 0–1,000,000,000,000.
- Quantities and volumes are whole numbers from 0–1,000,000,000,000.
- Parser precedence checks multi-word commands such as `predict all`, `buy table`, and
  `buying power` before generic symbol forms.
- Invalid input returns one concise reason and the expected syntax; it never leaks a
  stack trace.

## Commands

### `init sabeen`

Owner-only transport command. Selects Sabeen/Grok, disables stock mode, and clears owner history.

### `init furqan`

Owner-only transport command. Selects professional Furqan/OpenAI, disables stock mode, and clears owner history.

### `init stock`

Owner-only transport command. Persistently activates deterministic commands and
free-form stock conversation. It is handled before the financial command parser.
The legacy phrase `active stock` does not activate the mode.

### `deactive stock` / `deactivate stock`

Owner-only transport command. Deactivates stock mode and clears stored free-form
conversation history. It does not modify the portfolio or prediction audit records.

### Sabeen memory commands

Owner-only, non-stock transport commands:

- `remember that <preference>`
- `yes remember`
- `no forget`
- `what do you remember about me`
- `show pending preferences`
- `approve preference <id>`
- `reject preference <id>`
- `forget preference <id>`

Preference text is normalized, length/secret checked, stored in SQLite, and mirrored to the
private Sabeen source only after approval. Public senders cannot invoke these commands.

### `help`

Returns the supported command list and states that estimates are uncertain and no trade
is placed.

### `portfolio`

Returns seeded/current holdings, latest available prices, cost, value, P/L, cash, and
buying power. Missing prices remain visibly unavailable and are excluded from market
value/P&L totals rather than treated as zero.

### `cash <amount>`

Sets the user-reported cash balance. Amount must be non-negative. This does not change
buying power.

### `buying power <amount>`

Sets the user-reported buying-power value used by the risk engine. This does not change
cash and never initiates a purchase.

### `update <symbol> qty <number> avg <number>`

Sets absolute holding state. Quantity must be a safe integer. When quantity is positive,
average must be positive. `qty 0 avg 0` removes the holding. Other zero-quantity average
values are rejected to avoid ambiguous closed-position cost state. The update and an
`ADJUSTMENT` journal row commit atomically.

### `price <symbol> <price> low <low> high <high> volume <volume>`

Stores an intraday stock snapshot. Values require `0 < low <= price <= high`; volume is
a non-negative safe integer.

Optional compatible extension:

```text
price <symbol> <price> low <low> high <high> volume <volume> bid <bidVolume> ask <askVolume>
```

Bid and ask must be supplied together. They represent volumes/quantities, not prices.

### `predict <symbol>`

Requires the latest intraday snapshot to belong to the configured current session date.
Loads same-session optional market context plus holding, order-book, and volume-history
context; unavailable factors are neutral and explained. Persists the result before
formatting it.

### `predict all`

Predicts each symbol with a current-session intraday snapshot, ordered alphabetically.
Held symbols without a current-session snapshot are listed as unavailable. No stale or
invented price is used.

### `buy table`

Builds candidates from current-session intraday snapshots. The displayed deployable range is an
aggregate table budget, not a per-row promise. Candidate allocations sum to no more
than the risk tier maximum and available buying power.

### `sell table`

Builds rows from holdings. A missing current-session intraday price is shown as
unavailable. Suggested quantity never exceeds the held quantity. No holding is changed.

### `close <symbol> <price>`

Stores a `CLOSE` stock snapshot for the configured session date. It does not mean sell,
does not remove a holding, and does not write a trade execution.

### `review today`

Reviews the latest prediction per symbol for the configured session date against that
symbol's latest recorded close. Missing close is pending. Re-running with unchanged
inputs is idempotent; a newer corrected close updates the existing linked review.

## Examples of rejected input

- `update KEL qty 1.5 avg 7.8` — fractional quantity.
- `price KEL 8 low 9 high 10 volume 20` — price outside range.
- `buying power -1` — negative value.
- `predict` — missing symbol.
- `predict KEL now` — trailing tokens.
- `close KEL 0` — non-positive price.
- `price KEL 8 low 7 high 9 volume 20 bid 4` — incomplete order book.
