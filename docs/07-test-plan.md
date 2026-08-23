# Test plan

## Test levels

### Unit

- Command parser and validation.
- Six deterministic engines, including every numerical boundary.
- Formatting, missing-data rendering, table budgets, and unsafe-language scan.
- Date/session helpers with a fixed clock and `Asia/Karachi`.
- Grok/OpenAI primary routing and explicit two-call consultation ceiling.

### Integration

- Migrate and exercise the `owner_preferences` lifecycle, owner scoping,
  deduplication, approval, rejection, and forgetting.
- Prove only approved preferences enter Sabeen prompts; public/Furqan/stock traffic
  cannot read or mutate owner memory.
- Prove the private Sabeen file managed appendix is replaced atomically without
  changing its human-maintained base section.
- Fresh in-memory migration and table/constraint/index existence.
- Repository mapping and CRUD using prepared statements.
- Foreign keys and unique review constraint.
- Idempotent seed that does not overwrite an edited holding.
- Atomic holding update/removal plus journal write.
- Prediction persistence and latest-per-symbol selection.
- Close capture and idempotent review flow.
- Full command service using real repositories and an in-memory database.
- Baileys media authorization before download and multimodal orchestration with fake
  transcription, vision, video preprocessing, and image generation services.

### Multimodal/provider boundaries

- Public audio/image/video never invokes a downloader or provider.
- A configured WhatsApp denylist overrides public replies and drops a sender before receipt,
  history, handler, media, model, and outbound-send work.
- Public Furqan's second turn receives only that sender's first user/assistant turns, while a
  different sender receives no cross-conversation history.
- Public persona instructions prohibit canned re-introductions, unnecessary repetition, and
  habitual follow-up questions without requiring false claims of human operation.
- Voice transcript is conversational input and cannot execute a state-changing command.
- JPEG/PNG data reaches the correct mode with no raw bytes stored in history.
- Unsupported/oversized media returns a scoped response without a provider call.
- Video input supplies bounded frames, optional transcript, and a sampling disclosure.
- Explicit image-generation syntax returns one image; ordinary text remains text.
- Sabeen selects Grok; owner/public Furqan and stock select OpenAI; consultation requires an
  explicit trigger and performs no more than two total provider calls.

### Smoke

- Install, type-check, test, build.
- Initialize a temporary file database and inspect seeded portfolio.
- Run representative command sequence through the local command runner.
- Start HTTP adapter, call health endpoint, send a command, and shut down cleanly.
- Validate PM2 configuration can reference the compiled entry point.

## Required boundary cases

### Parser

- Case and repeated whitespace normalization.
- `predict all` before `predict <symbol>`.
- `buying power` complete match.
- Invalid/missing symbol; long symbol; trailing tokens.
- NaN-like text, exponent text, commas, negatives, unsafe integers, fractional quantity.
- Values immediately below/above the documented price, money, quantity, and volume bounds.
- `low == high == price`; low greater than high; price outside range.
- Optional bid/ask both present or both absent.
- Zero quantity removal only with zero average.

### Risk

- BP: 0, 999.99, 4,999.99, 5,000, 9,999.99, 10,000, 19,999.99,
  20,000, 40,000, 40,000.01, and a very large finite number.
- Aggregate allocation never exceeds buying power/tier cap after whole-share rounding.
- Zero buying power produces zero suggested quantity.
- Tiny/out-of-contract direct engine prices cannot create an infinite or unsafe quantity.

### Prediction

- Strong positive and negative totals; exact thresholds `+2` and `-2`.
- SIDEWAYS at just inside thresholds.
- Probability remains finite and at most 0.72 before and after display rounding.
- Missing market, average, order book, volume, and history each produce a neutral reason.
- Flat intraday range avoids division by zero.
- Bid/ask sum zero avoids division by zero.
- Median volume baseline excludes current observation and requires three samples.
- Exactly five non-empty factor reasons for every result.
- User-facing result contains no banned certainty phrase.

### Review

- UP/DOWN/SIDEWAYS at `+0.50%` and `-0.50%` tolerance boundaries.
- Uses prediction reference price, not holding average or latest intraday price.
- Latest prediction per symbol is selected.
- Missing close is pending.
- Repeated review creates no duplicate.
- Zero reviewed shows `N/A` accuracy.
- Local date selection around UTC/Pakistan midnight.

### Persistence and seed

- All seven requested tables plus internal migration table exist.
- Quantity/price/probability/direction constraints reject invalid rows.
- Exact seven seed symbols, quantities, and averages.
- Seed rerun after EFERT edit preserves the edit.
- Seed rerun after a journaled zero-quantity removal does not re-create the holding.
- Closing snapshot never mutates portfolio or writes a SELL journal row.

## Completion commands

The implementation phase is not complete until all configured equivalents succeed:

```text
npm run typecheck
npm test
npm run build
npm run db:init
npm run smoke
```

Any skipped test must be reported with its reason; there is no silent acceptance.
