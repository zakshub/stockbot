# Response contracts

## Global rules

- Output is plain text designed for WhatsApp; narrow monospace blocks are allowed.
- Currency label is `PKR`; numbers use consistent two-decimal formatting and quantities
  use whole numbers.
- Missing values render as `N/A`, never zero unless zero is the actual value.
- Tables include an `As of` timestamp/session date when relevant.
- BUY/SELL/WATCH/HOLD are rule labels only. Every analytical table includes a short
  uncertainty/no-execution footer.
- Prediction text must not contain certainty claims. Avoid `guaranteed`, `definitely`,
  `certain`, `sure win`, and statements that a stock `will` move.
- Errors show a correction, not internal class names, SQL, paths, or stack traces.

## Portfolio summary

Includes:

- symbol, quantity, average, latest price, cost, value, P/L;
- total cost and priced market value;
- priced/unpriced counts;
- cash balance and buying power;
- a note that unavailable prices are excluded from value/P&L totals.

## Buying table

Includes:

- symbol, current price, entry-zone bounds, action, estimated direction/probability,
  suggested whole-share quantity, and suggested cost;
- buying-power tier and aggregate guidance/cap;
- total suggested cost and confirmation it is aggregate;
- uncertainty and no-execution footer.

If no snapshot exists, return a clear instruction to record a `price` command. If
buying power is zero, rows may still show zones but all suggested quantities are zero.
An adapter-ingested snapshot without range bounds shows the zone as `N/A` and receives
no allocation.

## Selling table

Includes:

- symbol, held quantity, average, current price, target-zone bounds, risk-review level,
  action, and suggested quantity;
- unavailable price rows without fabricated values;
- no-execution and omitted-costs/fees note.

## Prediction response

Includes:

- symbol, direction, total score, estimated probability (maximum displayed 72%), model
  version, and reference price;
- five named factor lines with signed contributions and explanations;
- `Estimate only; market outcomes remain uncertain.`

`predict all` separates each symbol and reports held symbols lacking a snapshot.

## End-of-day review

Includes:

- session date;
- symbol, predicted direction, actual direction or PENDING, reference price, close,
  percentage move, and result;
- reviewed/correct/incorrect/pending counts;
- accuracy or `N/A` when nothing is reviewable;
- note that the statistic covers only the selected stored observations and is not a
  forward-performance claim.

## State-change confirmations

- `cash` and `buying power` say `Recorded`, not `deposited` or `funded`.
- `update` says `Portfolio state updated` or `Holding removed`; it never says bought or
  sold.
- `price` and `close` say `Snapshot recorded`.
- All values echoed to a user are normalized and formatted.
