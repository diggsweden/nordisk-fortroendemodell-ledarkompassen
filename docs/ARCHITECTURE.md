# FormSurf — system architecture

This document is for architects, senior engineers, and reviewers
evaluating FormSurf as a whole. It complements the per-workspace docs:

- [`formsurf/docs/architecture.md`](../formsurf/docs/architecture.md) — Next.js app internals.
- [`docs/VOICE-INTEGRATION.md`](./VOICE-INTEGRATION.md) — voice agent message format and tool loop.
- [`docs/deploy/upsun.md`](./deploy/upsun.md) — deployment topology on Upsun.

## High-level diagram

```mermaid
flowchart LR
    User([User browser])
    Voice[Voice agent worker<br/>livekit-service/]
    LiveKit[(LiveKit server<br/>WebRTC)]
    App[FormSurf<br/>Next.js app<br/>formsurf/]
    Chroma[(ChromaDB<br/>vector store)]
    Valkey[(Valkey<br/>Redis-compat)]
    Tika[(Apache Tika<br/>text extraction)]
    Jaeger[(Jaeger<br/>traces + UI)]
    LLM{{Mistral / OpenAI<br/>LLM + embeddings + rerank}}

    User -- HTTPS / WebSocket --> App
    User -- WebRTC mic / speaker --> LiveKit
    LiveKit -- audio frames --> Voice
    Voice -- HTTP POST /api/chat --> App
    App -- vector search --> Chroma
    App -- analysis storage / rate limit --> Valkey
    App -- ingestion text extraction --> Tika
    App -- streaming completions --> LLM
    App -- OTLP/HTTP spans --> Jaeger
    Voice -- STT / TTS --> LLM
```

The system is small on purpose: two first-party services (the Next.js
app and the voice agent worker) and five backing services
(ChromaDB, Valkey, Tika, LiveKit, Jaeger). Everything else is the upstream LLM
provider.

## Service boundaries

| Service             | Runtime                | Responsibilities                                              | Direct dependencies                                  |
| ------------------- | ---------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| `formsurf`          | Node.js (Next.js 16)   | Web UI, App Router, Server Actions, `/api/chat`, ingestion CLI | ChromaDB, Valkey, Mistral/OpenAI, Tika (ingest), LiveKit (token mint) |
| `livekit-service`   | Node.js (worker)       | Voice agent: STT → proxy LLM → TTS, RPC to browser            | LiveKit server, OpenAI (STT), ElevenLabs (TTS), `formsurf` (`/api/chat`) |
| `chroma`            | Python (Chroma server) | Vector store for RAG knowledge base                           | Local disk                                           |
| `valkey`            | Valkey 8               | Redis-compatible KV store                                     | Local disk                                           |
| `tika`              | Apache Tika REST       | Document text extraction during ingestion                     | None                                                 |
| `livekit`           | LiveKit server         | WebRTC SFU + signalling                                       | None (in dev)                                        |

The voice agent never speaks to ChromaDB or Valkey directly — it always
goes through `formsurf` so that voice mode and text mode share prompts,
tools, guardrails, and observability.

## Data flow: form input → structured analysis

The reference flow uses the AI Risk Assessment form. Steps generalise
to any form with an `analysisConfiguration`.

1. **User fills the form.** React Hook Form drives field state. AI
   suggestions and highlights are isolated per-field via
   `useFieldState(fieldId)` to prevent form-level re-renders.
2. **User asks for help (chat) at any time.** `ChatProvider` POSTs a
   `UIMessage`-formatted payload to `/api/chat`. The route handler
   validates input with Zod, runs `GuardrailsService` for prompt
   injection / moderation, and streams an answer back through the AI
   SDK using `streamText`. Tools (`editFields`, `highlightFields`,
   `searchKnowledge`, `navigateForm`) are dispatched mid-stream — the
   server-side `searchKnowledge` runs against Chroma; the client-side
   tools run in `ChatProvider.onToolCall()`.
3. **User submits the form.** A Server Action persists field values and
   triggers the form's `analyze()` Effect program.
4. **Analysis runs.** For the AI Risk Assessment form, the pipeline is:
   - Phase 0 — parallel `RetrievalService` queries against Chroma
     (Mistral rerank) plus compliance area planning.
   - Phase 1 — unbounded parallel section generation
     (`GenerationService.structuredOutput`) with retry, returning
     citation-validated sections.
   - Phase 2 — executive summary synthesised from the actual Phase 1
     output (not a parallel call).
5. **Report stored + rendered.** `AnalysisStorageService` persists the
   report to Valkey with a TTL. The results page reads from Valkey and
   renders via the form's `ReportComponent`, resolved by form id from the
   renderer registry (`formsurf/src/forms/report-renderers.ts`) — kept
   apart from the form registry so the form graph stays JSX-free for CLI
   scripts running under node's type stripping.

The data model lives in `formsurf/src/lib/effect/services/analysis-types.ts`
and `formsurf/src/forms/<form-id>/report-schema.ts`.

## RAG: ingestion and retrieval

```text
Documents (PDF, DOCX, MD, …)
        │
        ▼
formsurf/scripts/ingest-knowledge.ts  (`pnpm -C formsurf ingest`)
        │
        │  Tika REST  (text extraction)
        │  langchain text splitter (contextual chunking)
        │  Mistral embeddings
        ▼
ChromaDB collection: `<formId>-docs`
        │
        ▼
RetrievalService (in /api/chat or analyze())
        │  vector search (top-N)
        │  Mistral rerank (top-K)
        ▼
Sources injected into the prompt and tracked for [§N] citation
```

Collection naming is centralised in
[`formsurf/src/forms/types.ts`](../formsurf/src/forms/types.ts) via
`getKnowledgeCollection(formId)` (the Python ingest script uses the
same `<formId>-docs` convention). `CitationService` validates inline
`[§N]` citations against the actual retrieved sources before a section
is accepted.

## Voice mode

`livekit-service` runs an STT → LLM → TTS pipeline on top of
`@livekit/agents`. The "LLM" step is `FormsurfLLM`
(`livekit-service/src/formsurf-llm.ts`), which posts UIMessage payloads
to `formsurf` `/api/chat` and streams responses back. Client-side tools
are executed via LiveKit RPC against the browser; the agent loops until
no more client-side tool calls are pending. For the message format,
`UIMessage` vs `ModelMessage` distinction, the tool-result loop, and
metadata plumbing, see
[`./VOICE-INTEGRATION.md`](./VOICE-INTEGRATION.md).

## Deployment topology

The primary deployment target is **Upsun**. The recipe and complete
list of variables live in [`./deploy/upsun.md`](./deploy/upsun.md). The
Upsun config in [`.upsun/config.yaml`](../.upsun/config.yaml) defines
four apps and one managed service:

- `frontend` (Next.js, web app) — serves HTTP traffic, holds the
  prerendered cache and uploads on persistent mounts, runs an hourly
  cron to clean uploads older than 24 hours.
- `chroma` (Python, web app) — runs the ChromaDB server with
  persistent mounts for the segment cache and database.
- `livekit-agent` (Node.js, worker) — runs the voice agent. Upsun
  workers receive no inbound HTTP; the agent connects out to a LiveKit
  server (typically self-hosted on a VM, or LiveKit Cloud) and to the
  `frontend` app over the internal `formsurf:` relationship.
- `valkey` (managed `valkey:8.1` service) — Redis-compatible KV.
- `jaeger` (composable image, `observability/jaeger/`) — self-hosted
  trace store and UI. Receives OTLP/HTTP from `frontend`; Caddy runs in
  the same container because Upsun exposes one port per app and Jaeger
  has two listeners.

For local development, [`docker-compose.yml`](../docker-compose.yml)
brings up ChromaDB, Valkey, LiveKit (`--dev`), Apache Tika, an nginx
upload server, and Jaeger for OTLP traces.

## Security boundaries

- **Inbound API protection** (`formsurf/src/proxy.ts`): IP-based rate
  limiting (Valkey-backed in production, in-memory in tests, disabled
  in dev when `VALKEY_HOST` is unset). Browser-like `User-Agent` is
  required for `/api/*` and Server Actions; a trusted-token header
  (`X-Api-Access-Token` against `API_ACCESS_TOKEN`) bypasses both
  checks for known callers.
- **Prompt injection / moderation** (`GuardrailsService`): pattern-based
  injection detection plus Mistral moderation on every chat turn before
  the model sees the message.
- **Citation validation** (`CitationService`): generated sections must
  cite from the actual retrieved sources; the service rejects sections
  that hallucinate citations.
- **Server-only modules**: `import "server-only"` guards every server
  module so they cannot be pulled into a client bundle. The
  `Do NOT` block in `CLAUDE.md` enforces this convention; reviewers
  should reject `// SERVER-SIDE USE ONLY` comments.
- **Secrets**: secrets land in `.env.local` (gitignored). Production
  secrets on Upsun are set via `upsun variable:create --sensitive true`
  (see the deployment guide).
- **License hygiene**: dependencies must come from the allow-list in
  [`./LICENSE-EXCEPTIONS.md`](./LICENSE-EXCEPTIONS.md). Mistral is the
  only provider permitted for embeddings and rerank (Cohere, Jina,
  OpenAI embeddings are intentionally excluded).

## Logging & observability

- **Structured logs.** Effect's logger
  (`formsurf/src/lib/effect/logger.ts`) emits one JSON object per line
  to stdout in production, and each line carries `trace_id` / `span_id`
  pulled from the current Effect span. In development it switches to
  Effect's pretty logger. `LOG_LEVEL` sets the minimum level. The voice
  agent logs through pino via `@livekit/agents` (plus a few
  `[VoiceProxy]`-prefixed console lines, because pino's error
  serializer only fires on the `err` key) and emits LiveKit pipeline
  metrics via `metrics.UsageCollector`.
- **Logs are not stored anywhere.** stdout goes to the Upsun app log
  (`upsun log --app frontend app`) and that is the whole pipeline. The
  workflow is: find a slow or failed request in Jaeger, copy its trace
  ID, grep the app log for it. Deliberately *not* solved with span
  events — those vanish for anything outside a span (startup, crons,
  the voice agent, unhandled rejections) and die with a sampled-out
  span. A real log store (Quickwit; Loki and friends are AGPL) is
  deferred until grep stops scaling — see `docs/deploy/upsun.md`.
- **OpenTelemetry tracing.** The Next.js app wires `@vercel/otel` and
  `@effect/opentelemetry`; `Tracer.layerGlobal` gives Effect the global
  OTel tracer, so Effect spans inherit the exporter, resource
  attributes and sampler. No exporter is constructed in code — the
  standard `OTEL_*` environment variables decide where spans go, which
  makes switching backends a config change.
  - Locally: `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` →
    the Jaeger container from `docker-compose.yml`
    (UI: <http://localhost:16686>).
  - On Upsun: `http://jaeger.internal/v1/traces` → the self-hosted
    `jaeger` app (Jaeger v2, Apache-2.0), UI at `https://jaeger.<domain>`
    behind Caddy basic auth. Traces never leave the project network.
    Retention is Badger's 7-day span TTL.
- **AI SDK telemetry.** `instrumentation.node.ts` registers
  `@ai-sdk/otel`, so every model call becomes a GenAI span in the same
  trace as the Effect spans around it — a report generation shows up as
  its individual model calls rather than one opaque `analyze` span, each
  with its own model, token usage, duration and finish reason.
  `functionId` names them (`gen_ai.agent.name`), and parallel fan-outs
  add a label such as the compliance area (`ai.settings.context.*`).
  - **Prompts and completions are not recorded.** The SDK records both
    by default and offers no global switch, so `recordInputs` /
    `recordOutputs` are set per call from
    `src/lib/observability/ai-telemetry.ts` — otherwise form
    submissions and generated reports would sit in span attributes.
    `AI_TELEMETRY_RECORD_CONTENT=true` turns them on for local
    debugging; nothing else changes, since the call breakdown is
    recorded either way.
  - One consequence: `recordInputs` is a single per-call flag covering
    every span type, so tool call arguments (the search query the model
    chose) are suppressed along with the conversation. Tool *names* and
    durations are always recorded.
- **AI SDK devtools.** `pnpm dev` runs the `@ai-sdk/devtools` server
  alongside the app for local inspection of streaming chat traffic. Its
  integration is registered separately (`src/lib/effect/telemetry.ts`)
  and coexists with the OTel one — `registerTelemetry` appends.

## Where to extend the system

- New form → drop a directory under `formsurf/src/forms/`, register it
  in `src/forms/index.ts`, ingest its knowledge corpus into Chroma.
- New AI tool → schema + executor under `formsurf/src/lib/ai/tools/`,
  register through `ToolRegistry`.
- New Effect service → file under `formsurf/src/lib/effect/services/`,
  declare `dependencies`, merge into `AppLayer`.
- New deployment target → add a deploy doc under `docs/deploy/<target>.md`
  and link to it from the root README. Do not add target-specific
  recipes inline in workspace READMEs — they belong in `docs/deploy/`.
