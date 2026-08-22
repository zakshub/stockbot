# Next session checklist

Planned date: 2026-08-23
Status: ready for operator session

## Session objective

Bring the service online on the dedicated WhatsApp account, verify owner privileges and public restrictions,
boundary, and complete the first controlled end-to-end stock-assistant test. No trade
execution or guaranteed prediction claims are in scope.

## Tasks in execution order

### 1. Finish the GitHub workflow

- [ ] Make the repository private if the source should not be publicly visible.
- [ ] Open the feature-branch pull request against `main`.
- [ ] Review the changed files and merge only after the checks remain green.
- Expected result: `main` contains the reviewed application without local secrets or runtime data.

### 2. Configure the local runtime

- [ ] Add the personal OpenAI API key to the ignored local `.env` as `FURQAN_OPENAI_API_KEY`.
- [ ] Confirm the dedicated bot account and owner allowlist values remain present only in `.env`.
- [ ] Run `npm run config:check`.
- Expected result: configuration is valid and the API key reports as configured without printing it.

### 3. Initialize and verify local state

- [ ] Run `npm run db:init`.
- [ ] Run `npm run check`.
- [ ] Run `npm run smoke`.
- Expected result: seven seeded holdings remain present; typecheck, tests, build, and smoke check pass.

### 4. Pair the dedicated WhatsApp account

- [ ] Start the WhatsApp runtime using the documented npm command.
- [ ] Open WhatsApp on the dedicated bot phone and scan the Linked Devices QR code.
- [ ] Wait for the terminal to report a successful connection for the configured account.
- Expected result: auth state is written only under ignored `data/whatsapp-auth/` and the process stays connected.

### 5. Verify the access boundary before activation

- [ ] Send a direct message from a non-owner number.
- [ ] Send a group message that mentions the bot.
- [ ] Send a normal stock message from the configured owner before activation.
- Expected result: enabled public direct text gets restricted Furqan/OpenAI; public media,
  init commands, portfolio commands, groups, and non-direct sources get no privileged processing.

### 6. Activate Furqan from the owner account

- [ ] Send `init stock` from the configured owner.
- [ ] Confirm the activation acknowledgement.
- [ ] Send `help` and `portfolio`.
- Expected result: only the owner receives replies and the seeded portfolio is shown correctly.

### 7. Run the deterministic command test

- [ ] Set cash and buying power.
- [ ] Update one holding.
- [ ] Add a current stock price snapshot including low, high, and volume.
- [ ] Run `predict <symbol>` and `predict all`.
- [ ] Run `buy table` and `sell table`.
- [ ] Record a closing price and run `review today`.
- Expected result: commands persist data, tables respect buying-power limits, predictions include reasoning and stay capped at 72%.

### 8. Test the conversational stock assistant

- [ ] Ask one natural-language PSX portfolio question.
- [ ] Ask one follow-up question to verify bounded conversation context.
- [ ] Ask an unrelated out-of-domain question.
- [ ] Ask whether Furqan is a bot or human.
- Expected result: Furqan responds naturally within the stock domain, avoids guarantees, declines unrelated expertise, and does not falsely claim to be human.

### 9. Test restart and duplicate-message safety

- [ ] Stop the process cleanly and start it again.
- [ ] Confirm WhatsApp reconnects without a new QR when auth state is valid.
- [ ] Confirm activation state and portfolio data survive restart.
- [ ] Verify a replayed WhatsApp message ID does not create a duplicate response or database action.
- Expected result: persisted state survives and receipt deduplication works.

### 10. Production-process rehearsal

- [ ] Build the project.
- [ ] Start it through PM2 using `ecosystem.config.cjs`.
- [ ] Check PM2 status and logs.
- [ ] Restart the PM2 process once and repeat one owner command.
- Expected result: one stable process runs, reconnects, and answers only the configured owner.

## Evidence to capture

- Terminal output for configuration check, database initialization, tests, and PM2 status.
- WhatsApp screenshots for activation, portfolio, prediction, tables, and review.
- A note for every failed or ambiguous expectation; do not silently accept it.
- Never capture or commit the API key, QR code, auth files, full phone numbers, or SQLite database.

## Definition of done

The next session is complete only when the owner can switch Sabeen/Furqan/stock, run deterministic
portfolio commands, hold a constrained stock-domain conversation, restart the process
without losing state, and demonstrate that public text is restricted while groups remain ignored.

## Deferred targets

- Automated PSX market-data ingestion and source selection.
- Scheduled market snapshots and end-of-day review delivery.
- Production hosting, monitoring, backup, and alerting.
- Personality refinement based on operator feedback.
- Explicitly approved additional-number allowlisting.
- Mobile application and automated trade execution remain out of scope.
