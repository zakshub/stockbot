# Ground zero: product and scope

## Problem

A PSX investor currently has portfolio, cash, intraday price, and prediction-review
information spread across manual notes. `psx-signalbot` provides one text-command
workflow that stores those inputs, applies explicit risk and scoring rules, and returns
compact WhatsApp-readable summaries.

## Primary user

The MVP is for one self-directed user managing one portfolio. Authentication,
multi-tenancy, shared portfolios, broker connectivity, and role management are outside
this release.

## Goals

- Maintain holdings, user-reported cash, and user-reported buying power.
- Record market and stock observations without inventing missing data.
- Produce deterministic buy-zone, sell-zone, and portfolio tables.
- Produce a directional estimate with a complete factor-by-factor explanation.
- Compare the latest prediction per symbol for a trading date with its recorded close.
- Keep transport, application orchestration, engines, and SQLite persistence separate.
- Be runnable locally and as a long-running PM2 Node.js service.

## Non-goals

- No mobile application.
- No broker API, automated trade execution, order placement, or paper execution.
- No promise of profit, accuracy, certainty, or guaranteed prediction.
- No live PSX data scraper or paid market-feed integration.
- No official Meta/Twilio provider integration. The selected production transport is a
  documented Baileys linked-device adapter; its unofficial-platform risk is accepted
  only for this private, single-owner deployment.
- No portfolio tax, fee, dividend, corporate-action, or settlement accounting.
- No machine-learning prediction model. Direction remains a versioned deterministic
  heuristic; the OpenAI model is used only for bounded natural-language conversation.

## Operating assumptions

- Symbols use uppercase ASCII letters, digits, dot, and hyphen, with length 1–12.
- PSX quantities are whole shares. Portfolio quantity is a non-negative integer.
- Monetary and price inputs are positive decimal values, except cash and buying power,
  which may be zero.
- Price/average inputs are bounded to PKR 0.01–1,000,000,000,000; cash and buying power
  are bounded to PKR 0–1,000,000,000,000. Quantity and volume inputs are whole numbers
  from 0–1,000,000,000,000. These generous MVP bounds prevent numeric overflow and
  non-terminating allocation math.
- JavaScript numbers and SQLite `REAL` are adequate for the MVP display precision.
  This is not a general ledger; a future accounting module should use integer paisa.
- `cash` and `buying power` are separate user-reported values. The system does not
  infer one from the other or silently clamp one to the other.
- A `price` observation is supplied manually or by a future data adapter. A single
  volume observation does not create a volume signal without prior history.
- No command is specified for a market snapshot. The repository supports future feed
  ingestion; prediction treats a missing market observation as neutral and explains it.
- `close <symbol> <price>` records an EOD comparison observation. It never closes a
  position and never changes a holding.
- `update <symbol> qty <number> avg <number>` is an absolute portfolio-state correction,
  not evidence that the bot executed a trade.
- The dedicated WhatsApp identity and sole initial owner are runtime secrets configured
  only in the ignored local `.env`; no real phone number belongs in version control.
- `active stock` is a persistent owner-only gate. Free-form model conversation remains
  unavailable until that exact mode is activated.

## Success criteria

The MVP is complete when a fresh checkout can install, migrate, seed, type-check, test,
build, start under Node.js/PM2, accept every documented command through the application
handler, and return safe deterministic output while all acceptance tests pass.
