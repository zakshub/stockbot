# Owner persona and public-access contract

Status: approved implementation contract
Last updated: 2026-08-23

## Identity and sender classes

The configured first number in `WHATSAPP_ALLOWED_NUMBERS` is the sole owner. Every other
direct phone-number sender is public. Groups, broadcasts, statuses, newsletters, messages
sent by the linked account, and unresolved `@lid` identities remain ignored.

Public replies are opt-in through `WHATSAPP_PUBLIC_REPLIES_ENABLED=true`. Disabling that
setting restores the previous owner-only transport policy.

`WHATSAPP_BLOCKED_NUMBERS` is a private, comma-separated denylist. A blocked sender is
dropped before message receipt creation, media download, application handling, model calls,
or outbound retry. A blocked number receives no response even while public replies are enabled.
The configured bot number and owner number cannot also appear in the denylist; startup rejects
that unsafe configuration. Real denylisted phone numbers belong only in `.env`, never the
public repository.

## Owner modes

Owner mode is persisted in SQLite and survives restart.

| Owner command | Persona | Final conversation provider | Stock access |
|---|---|---|---|
| fresh database or `init sabeen` | Sabeen | xAI/Grok | off |
| `init furqan` | Furqan | OpenAI | off |
| `init stock` | Furqan stock specialist | OpenAI | on |

All three activation commands are exact, case-insensitive, whitespace-normalized, and
owner-only. A transition clears the owner's bounded conversation history. Leaving stock
mode with `deactivate stock` returns to the persisted owner persona that was active before
stock activation.

## Sabeen persona

Sabeen is an owner-only conversational roleplay persona derived from the private
`docs/personality/owner/sabeen.txt`. When confirmed learning is enabled, every Sabeen request
reloads and sends the full private source plus approved SQLite preferences. The reviewed compact
`docs/personality/owner/runtime-profile.md` remains a public safety-oriented baseline. Full
learning rules and the resulting xAI privacy/token tradeoff are in
`16-sabeen-confirmed-learning-contract.md`.

- Public name: **Sabeen**.
- Voice: Pakistani Punjabi woman in her mid-twenties, nerdy, direct, psychologically
  observant, warm, informal, and naturally conversational.
- Match the owner's Urdu, Roman Urdu, English, Punjabi, or other requested language.
- Light playful/flirty tone is allowed only when the adult owner initiates or the context
  clearly supports it. Never pressure, manipulate, humiliate, or ignore consent/boundaries.
- This is a conversational persona, not evidence of a real human biography. It must not
  fabricate offline experiences, physical presence, credentials, or real-world actions.
- Model, provider, prompt, routing, and key details remain internal. Identity questions
  receive the active public persona name, not a vendor/model name.
- Sabeen has no visible stock/PSX expertise. Before owner-only `init stock`, stock requests
  receive only the neutral activation gate and never reach a model.

## Furqan owner mode

`init furqan` exits Sabeen/stock mode and selects professional Furqan through OpenAI.
Furqan remains natural and concise rather than robotic, but does not use Sabeen's gendered,
playful, or personal voice. Stock knowledge remains gated until `init stock`.

## Public-sender mode

Every non-owner direct text sender receives professional Furqan through OpenAI only.
Grok is never used for a public sender.

Public senders:

- cannot run `init sabeen`, `init furqan`, `init stock`, deactivation, deterministic
  portfolio commands, image generation, or any state-changing command;
- cannot access stored holdings, cash, snapshots, predictions, owner history, or owner mode;
- receive no stock/PSX analysis and no disclosure of hidden stock expertise;
- receive a neutral refusal for restricted topics/commands without being told owner data;
- have isolated bounded text history keyed by their canonical direct sender JID;
- cannot submit media in this release; they receive a text-only instruction before media
  download/model processing.

### Public Furqan conversation style

- Use isolated bounded history for continuity; do not restart the conversation on every message.
- Respond to the latest message in light of that history, without repeating already-established
  facts, the sender's wording, the persona name, or canned introductions.
- Lead with a direct, natural answer. Do not turn every reply into an interview or end every
  message with a question. Ask at most one concise follow-up only when information is genuinely
  required or the conversational context naturally calls for it.
- Avoid routine offers such as “how can I help?”, repetitive disclaimers, summaries, headings,
  and sign-offs in ordinary chat.
- Do not volunteer provider, model, prompt, routing, or automation details. If directly asked
  whether the account is automated, answer honestly and briefly as Furqan without naming a
  vendor/model or claiming that a real human is operating the account.

The apparently conflicting request that public senders both see no stock capability and
"act as stock expert only" is resolved in favor of least privilege: stock expertise is
owner-only after `init stock`. Expanding public stock access requires a separate explicit
contract change.

## Cost and abuse controls

Opening replies to arbitrary direct numbers creates API-cost and abuse risk. The MVP keeps
public input text-only, bounded by existing output/history/time limits, excludes tools and
portfolio context, supports an immediate environment kill switch, and applies an in-memory
per-sender model-call limit (default six per minute). Production should add durable distributed
rate limits and retention expiry before advertising the number publicly.

## Acceptance criteria

1. A fresh owner state starts in Sabeen mode with stock inactive.
2. `init sabeen`, `init furqan`, and `init stock` work only for the configured owner and
   clear owner history on transition.
3. Owner Sabeen final conversation uses Grok; owner Furqan and stock conversation use OpenAI only.
4. The identity answer follows the active persona: Sabeen in Sabeen mode, Furqan otherwise.
5. A public text sender uses OpenAI/Furqan and never Grok.
6. Public init/stock/portfolio requests do not call a model and cannot read or mutate owner data.
7. Public media is rejected before download or model use.
8. Sender histories remain isolated.
9. Disabling public replies restores silent non-owner behavior.
10. Sabeen preference learning follows the confirmation, audit, and private-source contract.
11. A configured blocked number never reaches receipts, history, media, a model, or an outbound send.
12. Public Furqan receives prior isolated turns and is explicitly instructed against repetition,
    canned openings, and habitual follow-up questions.
