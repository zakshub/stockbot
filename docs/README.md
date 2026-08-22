# psx-signalbot documentation

Status: implementation baseline  
Version: 1.0  
Last updated: 2026-08-22

This directory is the source of truth for the MVP. Implementation must not silently
change a contract recorded here. If a contract changes, update the relevant document
and its acceptance criteria first.

## Reading order

1. [00-ground-zero.md](00-ground-zero.md) — problem, users, scope, non-goals, assumptions
2. [01-requirements-and-acceptance.md](01-requirements-and-acceptance.md) — traceable requirements
3. [02-architecture.md](02-architecture.md) — modules, dependency direction, runtime flows
4. [03-data-model.md](03-data-model.md) — SQLite schema and repository contracts
5. [04-command-contract.md](04-command-contract.md) — command grammar and validation
6. [05-engine-methodology.md](05-engine-methodology.md) — deterministic engine rules
7. [06-response-contracts.md](06-response-contracts.md) — WhatsApp-facing output rules
8. [07-test-plan.md](07-test-plan.md) — verification and acceptance test matrix
9. [08-operations-and-security.md](08-operations-and-security.md) — configuration, PM2, backup, security
10. [09-implementation-plan.md](09-implementation-plan.md) — build sequence and completion gate
11. [10-baileys-openai-integration.md](10-baileys-openai-integration.md) — Baileys transport, sender classes, activation, delivery, and stock-domain AI conversation
12. [11-next-session-checklist.md](11-next-session-checklist.md) — ordered operator checklist and acceptance evidence for the next session
13. [12-furqan-personality-and-mode-contract.md](12-furqan-personality-and-mode-contract.md) — distilled private personality, normal conversation, and isolated stock-guru behavior
14. [13-vps-24x7-deployment-runbook.md](13-vps-24x7-deployment-runbook.md) — hardened single-instance Ubuntu/PM2 deployment and recovery procedure
15. [14-multimodal-and-dual-model-contract.md](14-multimodal-and-dual-model-contract.md) — owner-only voice/image/video handling, image generation, and bounded Grok/OpenAI routing
16. [15-owner-persona-and-public-access-contract.md](15-owner-persona-and-public-access-contract.md) — Sabeen/Furqan owner modes, provider routing, and restricted public text access
17. [16-sabeen-confirmed-learning-contract.md](16-sabeen-confirmed-learning-contract.md) — private source loading, confirmed owner-preference learning, audit, and status proof

## Decision summary

- The workspace root is the project root; the npm package/application name is
  `psx-signalbot`.
- SQLite is the only persistence implementation in the MVP. Business modules depend
  on repository interfaces, not SQLite.
- The bot never places, queues, or simulates a broker order.
- Predictions are transparent heuristic estimates. They are not calibrated forecasts
  and use no certainty language.
- The production WhatsApp adapter is Baileys, linked to the dedicated bot number. Owner
  privileges stay restricted; optional public access is direct-text-only.
- Owner Sabeen conversation uses Grok; owner/public Furqan and `init stock` use OpenAI.
  Cross-provider review is explicit and bounded, never an open-ended model loop.
- Timestamps are stored as UTC ISO-8601 strings; trading/session dates are derived in
  the configured `APP_TIME_ZONE` (default `Asia/Karachi`).
