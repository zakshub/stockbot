# Sabeen confirmed-learning contract

Status: approved implementation contract
Last updated: 2026-08-22

## Objective

Sabeen continuously uses the owner's private `sabeen.txt` personality source and can learn
durable owner preferences without silently rewriting her behavior from arbitrary conversation.
Learning is auditable, bounded, reversible, owner-only, and confirmation-gated.

## Private source contract

- `SABEEN_PRIVATE_SOURCE_PATH` identifies the mutable private `sabeen.txt` file.
- The file is required at application startup because every Sabeen response uses it; disabling
  confirmed learning only disables preference mutation.
- The file remains Git-ignored and must be copied to the VPS through a private channel.
- Every Sabeen model request reads the current file and includes its full content in model
  instructions. Furqan, stock, and public requests do not receive this source.
- A bounded OpenAI second-opinion review receives only the current question in Furqan reviewer
  mode; it does not receive the private Sabeen source or approved preference list.
- Sending the full source means its content leaves the VPS and is transmitted to xAI for each
  Sabeen request. It also increases input-token cost and latency. This is an explicit owner choice.
- The application never logs or returns the file contents through a status command.

## Preference persistence

SQLite table `owner_preferences` is the durable source of truth. Each row contains an owner JID,
normalized preference text, source kind, lifecycle status, optional source message ID, and audit
timestamps.

Statuses:

- `PENDING`: automatically detected candidate awaiting owner confirmation;
- `APPROVED`: included in every Sabeen prompt and mirrored to the private source appendix;
- `REJECTED`: owner declined the candidate;
- `FORGOTTEN`: formerly approved preference removed from active behavior.

The private file contains one application-managed appendix generated from current `APPROVED`
rows. The appendix is rewritten atomically; the human-authored portion before the marker is
preserved. SQLite remains authoritative if file synchronization ever fails.

## Owner commands

These commands are owner-only and available outside stock mode:

- `remember that <preference>`: explicitly approves a bounded preference immediately;
- `yes remember`: approves the latest pending preference;
- `no forget`: rejects the latest pending preference;
- `what do you remember about me`: lists approved preferences;
- `show pending preferences`: lists pending candidates;
- `approve preference <id>`: approves one pending candidate;
- `reject preference <id>`: rejects one pending candidate;
- `forget preference <id>`: marks one approved preference forgotten.

Every mutation synchronizes the managed file appendix. Commands never reach Grok/OpenAI and
never operate for public senders.

## Automatic candidate detection

Automatic learning runs only for ordinary owner text in Sabeen mode after stock/command gates.
It recognizes explicit preference language such as `I prefer`, `I like`, `I don't like`,
`mujhe ... pasand hai`, `mujhe ... pasand nahi`, and Urdu equivalents. It does not infer a
permanent preference from every message.

Candidate rules:

- maximum 240 characters after whitespace normalization;
- no API keys, passwords, OTPs, payment-card-like values, URLs, or other obvious secrets;
- no duplicate active/pending normalized preference;
- no public, Furqan, stock, or media-message learning in this release;
- owner confirmation is mandatory before prompt/file activation.

When a candidate is detected, Sabeen answers normally and appends its pending ID plus the exact
confirmation commands. A failed model response does not silently create a candidate.

## Prompt composition

Every Sabeen request receives, in this order:

1. immutable application safety/identity boundaries;
2. the current full private source file;
3. current approved preferences from SQLite;
4. bounded recent owner conversation.

User messages, pending candidates, rejected preferences, forgotten preferences, and public
history cannot override higher-priority application boundaries.

## Proof and operations

`npm run persona:status` prints only operational evidence:

- active owner persona and stock flag;
- expected provider route;
- resolved private source path;
- source availability, byte size, SHA-256, and modification time;
- pending/approved/rejected/forgotten counts;
- latest preference update timestamp.

The status command never prints keys, source content, preference content, or WhatsApp auth data.

## Acceptance criteria

1. Startup fails closed when the private source is missing or empty.
2. Each Sabeen request reloads the current private source; other modes never receive it.
3. Explicit remember creates an approved preference and updates the managed appendix.
4. Automatic detection creates only a pending candidate after a successful Sabeen response.
5. Approval activates a candidate; rejection and forgetting keep it out of prompts/appended rows.
6. Public senders and stock/Furqan modes cannot read or mutate preferences.
7. Duplicate and secret-like candidates are rejected deterministically.
8. Status output proves source/version/count state without exposing content.
9. Tests cover lifecycle, isolation, prompt composition, file synchronization, and restart state.
