# Implementation plan and phase gates

## Phase 0 — documentation

Deliver this complete documentation set before changing application source or package
files. Validate every numbered user requirement against the traceability table and
resolve semantics that would otherwise be silently invented.

Exit gate:

- product scope and non-goals recorded;
- database, command, engine, response, test, security, and deployment contracts recorded;
- buying-power boundaries, review semantics, prediction constants, date zone, and
  WhatsApp-adapter scope are deterministic;
- no unresolved decision blocks implementation.

## Phase 1 — foundation

- Create package scripts and strict TypeScript configuration.
- Add domain types, shared errors/clock/date helpers, and repository interfaces.
- Implement SQLite connection, migration runner, repositories, and idempotent seed.
- Verify a fresh in-memory database before building presentation code.

## Phase 2 — deterministic business logic

- Implement and unit-test risk, portfolio, prediction, buy-zone, sell-zone, and review
  engines against `05-engine-methodology.md`.
- Keep calculations pure and make missing data explicit.

## Phase 3 — use cases and presentation

- Implement parser and full validation.
- Implement application services/command dispatcher.
- Implement five formatter groups and state-change/help/error responses.
- Test end-to-end commands with real in-memory repositories.

## Phase 4 — adapters and operations

- Add provider-neutral adapter interface, generic loopback HTTP bridge, and local CLI.
- Add application composition root and graceful shutdown.
- Add PM2 file, environment example, ignore rules, and root README.

## Phase 5 — verification

- Install pinned dependency tree.
- Type-check strict source and tests.
- Run unit/integration tests.
- Build compiled JavaScript.
- Initialize a temporary file database and confirm exact seed.
- Execute command smoke sequence and HTTP health/message checks.
- Inspect output for probability cap, all reasoning, aggregate budget, no-execution
  behavior, and unsafe certainty language.

## Phase 6 — Baileys sender classes and persona conversation

- Freeze the identity, activation, delivery, privacy, and model contract in
  `10-baileys-openai-integration.md` before integration edits.
- Add the pinned stable Baileys transport, protected auth persistence, QR pairing,
  expected-bot identity check, sole-owner allowlist, and bounded reconnect policy.
- Add infrastructure migrations/repositories for activation, bounded local conversation,
  and response-before-send idempotency.
- Keep deterministic commands local; route only active free-form stock conversation to
  the OpenAI Responses API through an injected port with no mutation tools.
- Test with fake socket/model implementations, migrate the real local database, build,
  smoke-test, and leave only deliberate QR scan/API-key entry as operator actions.

## Requirement-to-work mapping

| Work package | Requirements |
|---|---|
| Database/repositories | FR-01, FR-09, FR-13, FR-14, FR-18, QR-04, QR-05 |
| Domain contracts/engines | FR-02, FR-04, FR-06, FR-07, FR-08, QR-01, QR-03 |
| Parser/application | FR-03, FR-12, FR-13, FR-16, FR-17, QR-02, QR-08 |
| Presentation | FR-05, FR-07, QR-06 |
| Tests | all acceptance evidence, especially QR-07 and QR-10 |
| Operations/docs | FR-10, FR-11, FR-12, FR-15, QR-05, QR-09 |

## Definition of done

Implementation matches the documented contracts, all verification commands pass, the
seeded data is exact and restart-safe, no adapter can execute trades, and any remaining
operational limitation is explicit in the root README rather than hidden.
