# FormSurf voice agent

FormSurf voice agent — a [LiveKit Agents](https://docs.livekit.io/agents/)
worker that proxies STT/TTS to the FormSurf chat API. Voice mode and
text mode share the same prompts, tools, and guardrails because every
LLM turn is delegated back to `formsurf` `/api/chat`.

## Status

Part of the FormSurf monorepo. See the [root README](../README.md) for
overall status and a quickstart that brings up both the Next.js app and
this voice agent together.

## Architecture overview

```text
User mic ──► LiveKit (signal/media) ──► livekit-service (agent worker)
                                              │
                                              │  HTTP POST /api/chat (NDJSON stream)
                                              ▼
                                        formsurf (Next.js)
                                              │
                                              ▼
                                  Mistral / OpenAI / ChromaDB
```

The agent runs an STT → LLM → TTS pipeline. The "LLM" step is
implemented by `FormsurfLLM` (`src/formsurf-llm.ts`) which posts to
formsurf's `/api/chat` and streams the response back. Client-side tool
calls are executed via LiveKit RPC against the browser, and the agent
loops until no more client-side tools are pending. For the full
description of the message format, tool-result loop, and metadata
plumbing, see [`../docs/VOICE-INTEGRATION.md`](../docs/VOICE-INTEGRATION.md).

## Stack

- **Node.js 24+**, TypeScript
- **`@livekit/agents`** — agent framework, voice session, RPC
- **`@livekit/agents-plugin-openai`** — Whisper-compatible STT (default `whisper-1`)
- **`@livekit/agents-plugin-elevenlabs`** — TTS (default `eleven_flash_v2_5`)
- **`@livekit/agents-plugin-silero`** — VAD (voice activity detection)
- **`@next/env`** — `.env*` loading with the same priority Next.js uses
- **`ai`** — AI SDK types shared with formsurf

The LLM itself is **not** loaded by this service. It is proxied to
formsurf, so swapping models on the formsurf side automatically applies
to voice mode.

## Available scripts

| Script                  | Purpose                                                              |
| ----------------------- | -------------------------------------------------------------------- |
| `pnpm dev`              | Run the agent in development (`node src/agent.ts dev`)               |
| `pnpm start`            | Run the agent in production (`node src/agent.ts start`)              |
| `pnpm build`            | Compile TypeScript to `dist/`                                        |
| `pnpm download-files`   | Pre-download Silero VAD + LiveKit turn-detector models               |
| `pnpm typecheck`        | TypeScript type check (`tsc --noEmit`)                               |
| `pnpm lint`             | Format + lint with Biome                                             |
| `pnpm lint:check`       | Lint without writing (CI-safe)                                       |
| `pnpm test`             | Run unit tests (Node test runner: `node --test`)                     |
| `pnpm clean`            | Remove `dist/`                                                       |

## Environment variables

The full reference lives in [`.env.example`](./.env.example) — copy it
to `.env.local` and fill in the values you need:

```bash
cp .env.example .env.local
```

Required for development:

- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — connection to
  the LiveKit server. The repo's `docker-compose.yml` ships with a dev
  server reachable at `ws://localhost:7880` with `devkey` / `secret`.
- `OPENAI_API_KEY` — used by the Whisper STT plugin (the AI SDK still
  requires a Bearer token even when `STT_BASE_URL` points at a
  self-hosted endpoint).
- `ELEVEN_API_KEY` — used by the ElevenLabs TTS plugin.
- `FORMSURF_API_URL` — base URL of the formsurf app (e.g.
  `http://localhost:3000`). The agent fails fast if this is unset.

Optional: `STT_MODEL`, `STT_BASE_URL` (route Whisper to a self-hosted
endpoint), `TTS_MODEL`, `TTS_VOICE_ID`, `LLM_FALLBACK_MODEL`. See
[`../docs/VOICE-INTEGRATION.md`](../docs/VOICE-INTEGRATION.md) for the
EU-hosted STT recipe.

## Local development

From the repository root:

```bash
# 1. Bring up the LiveKit dev server (and the rest of the stack)
docker compose up -d

# 2. Run the formsurf Next.js app on http://localhost:3000
pnpm -C formsurf dev

# 3. In another terminal, run the agent
pnpm -C livekit-service dev
```

Or, from inside `livekit-service/`:

```bash
pnpm install
pnpm download-files          # one-time: fetch VAD + turn-detector models
pnpm dev
```

The agent connects to LiveKit, waits for a participant to join the room,
parses participant metadata (form ID, locale, available fields), and
starts the voice session. Open the formsurf app in a browser, navigate
to a form, and click the microphone control to talk to the agent.

## Deployment

Production deployment recipes are documented separately. For Upsun (the
project's primary target), see [`../docs/deploy/upsun.md`](../docs/deploy/upsun.md).
For other targets, the agent is a standard Node.js worker that needs
outbound WebSocket access to a LiveKit server and HTTP access to the
formsurf API.

For general LiveKit guidance, see the upstream
[deploying to production](https://docs.livekit.io/agents/ops/deployment/) guide.

## Third-party attributions

Portions of [`src/tts-transforms.ts`](./src/tts-transforms.ts) are
derived from the LiveKit Agents project, originally released under the
Apache License, Version 2.0. See the file's SPDX header and the root
[`NOTICE`](../NOTICE) file for the original copyright and license notice.
The LiveKit Server SDK and LiveKit Agents libraries used at runtime are
the property of LiveKit Inc. and are distributed under their respective
licenses.

## License

MIT — see [`LICENSE`](./LICENSE). Back to the [root README](../README.md).
