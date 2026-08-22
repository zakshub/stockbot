# Multimodal and dual-model contract

Status: implementation contract  
Last updated: 2026-08-22

## Objective

The owner accepts WhatsApp text, voice notes, screenshots/photos, and short videos.
It can also generate one image from an explicit owner request. The existing stock activation,
deterministic portfolio engines, and no-trade boundary remain authoritative.

This feature does not add speech replies, live video streaming, background surveillance, a live
PSX feed, or automated trade execution.

## Provider responsibilities

| Workload | Primary provider | Fallback or reviewer |
|---|---|---|
| Owner Sabeen conversation | xAI Grok | none |
| Owner Furqan conversation | OpenAI | none |
| Public professional Furqan text | OpenAI | none |
| Activated stock conversation after `init stock` | OpenAI | no Grok fallback for the final stock answer |
| Voice transcription | OpenAI transcription | none |
| Owner Sabeen image understanding | xAI Grok | none |
| Owner Furqan image understanding | OpenAI | none |
| Active-stock image understanding | OpenAI | none |
| Image generation | OpenAI image model | none |
| Short-video understanding | local FFmpeg extraction plus the mode's primary model | none |

The OpenAI-reviewed Furqan personality and truthfulness contract is supplied to both conversation providers.
Personality is a reviewed instruction contract, not a claim that either provider is a human.
Sabeen final conversation is produced by Grok. Owner Furqan, public Furqan, and stock-mode
final conversation are produced by OpenAI. Stock requires the exact owner command `init stock`.

## Consultation policy

Two models do not run an open-ended conversation with each other. That would increase cost,
latency, disagreement, and failure surface rather than save tokens.

Consultation is a bounded two-call reviewer flow only in Sabeen mode when the owner includes one of these
intentions in a free-form message: `double check`, `second opinion`, `mashwara`, `verify`, or
`confirm`.

1. OpenAI receives only the latest Sabeen owner request, current mode, and a compact
   local-data warning. It returns short advisory notes.
2. Grok receives those advisory notes with the normal bounded history and remains
   responsible for the final answer.
3. Deterministic commands never invoke either provider as a reviewer.
4. No provider may mutate SQLite state or claim that it placed a trade.
5. If the Sabeen reviewer fails, Grok may answer without it. Stock, Furqan, and public modes
   never call Grok and return their existing safe failure response if OpenAI fails.

## WhatsApp input contract

Sender class is checked from WhatsApp metadata before media is downloaded. Public direct text may
be enabled, but public media is rejected before download. Groups, statuses, broadcasts,
newsletters, and the paired account itself are ignored.

Supported owner inputs:

- text and extended text;
- WhatsApp voice/audio messages;
- JPEG and PNG image messages, including an optional caption;
- short video messages, including an optional caption.

View-once wrappers may be parsed only when Baileys exposes downloadable media. Stickers,
documents, contacts, locations, animated GIF behavior, and live streams are outside this contract.

## Limits and temporary data

Defaults are configurable and validated at startup:

- image: at most 10 MiB;
- audio: at most 20 MiB;
- video: at most 40 MiB;
- video sampling: at most 12 JPEG frames, one frame per 10 seconds;
- generated output: one PNG image per request.

Baileys media is held in memory only long enough to process it. Video extraction uses a private
temporary directory. Temporary video, audio, and frame files are removed in `finally` cleanup.
Raw media, base64 payloads, API keys, WhatsApp auth state, and model prompts must not be logged.
Conversation history stores only bounded text markers/transcripts, never image or video bytes.

## Voice flow

1. Authorize owner and claim the WhatsApp message idempotency key.
2. Download the voice/audio payload and enforce the configured byte limit.
3. Transcribe it through the configured OpenAI transcription model with a PSX/Urdu/English hint.
4. Treat the transcript as the owner's message and apply normal/stock routing.
5. Reply in text. The transcript is not presented as guaranteed exact; unclear audio is called out.

Sending a synthesized audio reply is not part of this release.

## Image flow

1. Authorize and enforce JPEG/PNG plus byte limits.
2. Use the image caption as the question. When absent, ask the model to describe the image and
   identify anything uncertain.
3. In stock mode, screenshots are evidence supplied by the owner, not verified live market data.
   The model must distinguish visible values from inference and may not invent cropped/missing
   values.
4. Reply in text through WhatsApp.

## Image-generation flow

Image generation is intentionally explicit. These case-insensitive prefixes are supported in
normal or stock mode:

- `image <prompt>`
- `generate image <prompt>`
- `pic banao <prompt>`
- `tasveer banao <prompt>`

An empty prompt is rejected. One image is generated and returned with a short caption. The image
request must not silently imply a trade, a genuine brokerage screenshot, or guaranteed market
performance.

## Video flow

Current chat APIs are treated as image/audio inputs, not as a guarantee of native full-video
understanding. Furqan therefore uses a bounded local decomposition:

1. save the authorized short video to a private temporary directory;
2. use the configured `ffmpeg` binary to extract an audio track when present;
3. sample at most 12 JPEG frames at ten-second intervals;
4. transcribe extracted audio when present;
5. send sampled frames, transcript, and caption to the mode's primary model;
6. state that the answer is based on sampled frames/audio and may miss events between samples;
7. delete all temporary files.

The VPS must provide FFmpeg for video support. If it is absent or extraction fails, text, voice,
images, stock commands, and image generation continue to work; the owner receives a scoped video
failure response.

## Delivery and retry behavior

Text responses retain the existing durable `RESPONSE_READY` replay behavior. Generated images are
sent directly and are not stored in SQLite. A generated image send failure is marked failed and
must be requested again; persisting multi-megabyte generated media in SQLite is deliberately
rejected for this MVP.

## Acceptance criteria

1. Public/unauthorized media is rejected before any downloader or model call.
2. An authorized voice note is transcribed once and routed by the persisted mode.
3. An authorized JPEG/PNG is understood by the correct primary provider.
4. An authorized short video is represented by bounded frames plus optional transcript and all
   temporary files are cleaned up.
5. An explicit image request returns exactly one image through Baileys.
6. Owner Sabeen text uses Grok; owner Furqan, public Furqan, and `init stock` use OpenAI.
7. Consultation performs at most one reviewer call and one primary call, only for an explicit
   consultation phrase.
8. Deterministic commands remain local and never call Grok or OpenAI.
9. Owner privilege, no-guarantee, no-live-data, and no-trade rules remain enforced.
10. Typecheck, unit/integration tests, build, and a configuration check pass without real API calls.
