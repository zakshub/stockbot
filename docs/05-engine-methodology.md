# Engine methodology

All rules in this document are deterministic MVP heuristics. They are transparent and
versioned, but they are not trained or calibrated probability models.

## Portfolio engine

For each positive holding:

- `cost = quantity * averagePrice`.
- When a current intraday price exists, `marketValue = quantity * price`,
  `profitLoss = marketValue - cost`, and `profitLossPercent = profitLoss / cost * 100`.
- When no price exists, value and P/L are unavailable, not zero.
- Total cost includes all holdings. Total market value and P/L include only priced rows,
  and the formatter reports the missing-price count.

## Risk engine and buying-power discipline

The supplied overlapping boundaries are made deterministic with ascending half-open
ranges; 40,000 remains in the fourth tier because the fifth tier is strictly greater.

| Buying power | Guidance range | Hard aggregate maximum |
|---:|---:|---:|
| `0 <= BP < 5,000` | 1,000–2,000 | `min(BP, 2,000)` |
| `5,000 <= BP < 10,000` | 2,500–5,000 | `min(BP, 5,000)` |
| `10,000 <= BP < 20,000` | 5,000–8,000 | `min(BP, 8,000)` |
| `20,000 <= BP <= 40,000` | 8,000–15,000 | `min(BP, 15,000)` |
| `BP > 40,000` | 18,000–22,000 | `min(BP, 22,000)` |

The lower number is guidance, never required spending. If BP is below the lower number,
the engine can return a smaller maximum; if BP is zero, it returns no allocation. The
hard maximum applies to the whole generated buy table. Rows are alternatives within
that aggregate budget, not independently affordable orders.

## Prediction engine (`heuristic-v1`)

### 1. Market trend contribution: `[-2, 2]`

Prefer `changePercent` when available:

- `>= +1.00%`: `+2`
- `>= +0.25%`: `+1`
- between `-0.25%` and `+0.25%`: `0`
- `<= -0.25%`: `-1`
- `<= -1.00%`: `-2`

If percentage is missing but explicit trend exists: UP `+1`, DOWN `-1`, SIDEWAYS `0`.
If the market snapshot is absent, contribution is zero with an unavailable explanation.

### 2. Intraday stock position contribution: `[-2, 2]`

`position = (price - low) / (high - low)`:

- position `>= 0.67`: `+2`
- position `<= 0.33`: `-2`
- otherwise: `0`

When `high == low`, the contribution is neutral with a flat-range explanation.

### 3. Price vs user average contribution: `[-1.5, 1.5]`

`difference = (price - averagePrice) / averagePrice` under a momentum interpretation:

- `>= +3%`: `+1.5`
- `(0%, +3%)`: `+0.5`
- `<= -3%`: `-1.5`
- `(-3%, 0%)`: `-0.5`
- exactly average: `0`

If the user does not hold the symbol, the factor is neutral and says no average exists.

### 4. Bid/ask pressure contribution: `[-1.5, 1.5]`

When both volumes exist and their sum is positive:

`imbalance = (bidVolume - askVolume) / (bidVolume + askVolume)`

- imbalance `>= +0.15`: `+1.5`
- imbalance `<= -0.15`: `-1.5`
- otherwise: `0`

Missing/zero-total order-book input is neutral and explicitly reported.

### 5. Volume contribution: `[-1, 1]`

Use the median of up to the previous 20 positive intraday volume observations, excluding
the current snapshot. At least 3 historical values are required. If current volume is
at least `1.5 * median`, it confirms the intraday position: position `>= 0.60` gives
`+1`, position `<= 0.40` gives `-1`, otherwise `0`. All other cases are neutral and
explain missing history, ordinary volume, or a mid-range price.

### Direction mapping

- total score `>= +2`: `UP`
- total score `<= -2`: `DOWN`
- otherwise: `SIDEWAYS`

### Estimated probability mapping

- For UP/DOWN: `0.50 + min(abs(score) / 8, 1) * 0.22`.
- For SIDEWAYS: `0.50 + min((2 - abs(score)) / 2, 1) * 0.12`.
- Clamp the final value to `[0.50, 0.72]` before persistence and round only for display.

The value is a score-derived confidence estimate, not empirical forecast accuracy.
Every result contains exactly one reasoning entry for each of the five factors, its
numeric contribution, availability, and plain-language explanation.

## Buy-zone engine

For each latest intraday snapshot. Application orchestration supplies only snapshots
from the current configured session; older snapshots are unavailable for analytical
tables.

- `range = high - low`.
- Normal range entry zone is `low + 20% * range` through `low + 40% * range`.
- For a flat range, use `price * 0.99` through `price` and label it flat-range.
- If either range bound is unavailable, show an unavailable zone, force WATCH, and
  allocate zero; do not fabricate a range.
- Candidate action is BUY only when price is inside/below the zone, its prediction is
  not DOWN, and aggregate buying power is positive; otherwise WATCH.
- Rank BUY candidates by prediction score descending, then symbol.
- Split the hard aggregate maximum evenly across BUY candidates; round each candidate
  to whole-share quantity at current price and distribute only remaining affordable
  budget. Total suggested cost must not exceed the aggregate maximum.
- WATCH candidates receive zero suggested quantity/cost.

This is a rules label, not an order or promise that the zone is favorable.

## Sell-zone engine

For each holding with a current intraday snapshot:

- Base target zone is `averagePrice * 1.05` through `averagePrice * 1.08`.
- Risk-review level is `averagePrice * 0.95`.
- SELL when current price is at/above the lower target; suggested quantity is the full
  held quantity but never more.
- WATCH when current price is at/below the risk-review level.
- Otherwise HOLD.
- Missing price yields WATCH/unavailable with zero suggested quantity.

These simple thresholds intentionally avoid claiming optimal exits. They ignore fees,
taxes, dividends, and investor-specific risk tolerance.

## Review engine

- Baseline is the immutable `referencePrice` captured by the selected prediction.
- `changePercent = (close - referencePrice) / referencePrice * 100`.
- Actual direction is SIDEWAYS when absolute change is `<= 0.50%`, UP above `+0.50%`,
  and DOWN below `-0.50%`.
- Correct means predicted direction equals actual direction.
- Missing close is pending and creates no review row.
- A close observation recorded before the selected prediction is pending for that
  prediction; the review never scores a prediction against an already-recorded outcome.
- Only the latest prediction per symbol/session is selected for `review today`.
- A unique prediction review makes reruns idempotent.
- Accuracy is `correct / reviewed`; when reviewed is zero it is `N/A`, never `NaN`.
