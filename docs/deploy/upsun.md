# Deploying FormSurf to Upsun

[Upsun](https://upsun.com/) is FormSurf's primary deployment target. This
document is the authoritative source for deploying FormSurf to Upsun;
the workspace READMEs deliberately do not duplicate it.

## Overview

FormSurf is configured as a multi-app Upsun project:

- **`frontend`** — the Next.js app (`formsurf/`).
- **`chroma`** — the ChromaDB server (`chroma/` source root).
- **`livekit-agent`** — the voice agent worker (`livekit-service/`).
- **`valkey`** — managed `valkey:8.1` service (Redis-compatible KV).

The complete recipe is committed at
[`.upsun/config.yaml`](../../.upsun/config.yaml). Read it alongside this
document — the YAML is the source of truth for resource sizing,
mounts, build hooks, cron jobs, relationships, and routes.

## App definitions (summary)

### `frontend` (Next.js, web)

- **Type:** `nodejs:24`, `BALANCED` container profile.
- **Build hook:** restores `.next/cache` from `$PLATFORM_CACHE_DIR`,
  runs `pnpm install --frozen-lockfile`, `pnpm biome check`,
  `pnpm build`, then persists the cache for the next build. Prerendered
  pages and the runtime cache are moved to backup directories so they
  can be overlaid back into the writable mounts on deploy.
- **Deploy hook:** restores prerendered pages and cache into the
  mounted directories, then runs `pnpm ingest` to load the knowledge
  base into ChromaDB. (Ingestion is best-effort; warnings do not fail
  the deploy.)
- **Web command:** `pnpm start -p $PORT`.
- **Static routes:** `/_next/static` is served with a 1-year immutable
  Cache-Control header; `/uploads` is served directly from the
  persistent mount with a 1-day cache.
- **Persistent mounts:**
  - `.next/cache` — Next.js runtime cache (ISR, images).
  - `.next/server/app` — prerendered pages.
  - `uploads` — chat attachment storage.
- **Cron:** hourly cleanup of files in `uploads/` older than 24 hours.
- **Relationships:** `chroma:http`, `valkey`.

### `chroma` (Python, web)

- **Type:** `python:3.12`, `HIGH_MEMORY` container profile.
- **Build hook:** `uv init && uv add chromadb`.
- **Web command:** `uv run --no-sync chroma run --host 0.0.0.0 --port $PORT --path /app/.db`.
- **Persistent mounts:** `.db` and `.chroma` for the vector store data.
- **Variables:** `CHROMA_SEGMENT_CACHE_POLICY=LRU`,
  `CHROMA_MEMORY_LIMIT_BYTES≈1.2 GiB`.

### `livekit-agent` (Node.js, worker)

- **Type:** `nodejs:24`, `HIGH_MEMORY` container profile.
- **Build hook:** `pnpm install --frozen-lockfile && pnpm build && pnpm download-files`.
- **Worker command:** `pnpm start` (no inbound HTTP).
- **Variables:** `NODE_ENV=production`, `LOG_LEVEL=debug`.
- **Relationships:** `formsurf: "frontend:http"` so the agent can reach
  the Next.js app over the internal network. Set `FORMSURF_API_URL`
  using this relationship (see below).

### `valkey` (managed service)

- **Type:** `valkey:8.1`. Used by the frontend for analysis storage and
  rate limiting; consumed via the `valkey` relationship.

## Environment variables

Non-secret defaults for the agent (`NODE_ENV`, `LOG_LEVEL`) live inline
in `.upsun/config.yaml`. Everything else is provisioned with
`upsun variable:create`. Mark anything sensitive with
`--sensitive true` so the value cannot be read back from the API.

```bash
# === LiveKit connection (used by both frontend and livekit-agent) ===
upsun variable:create --name env:LIVEKIT_URL \
    --value "wss://your-livekit-host.example.com"
upsun variable:create --name env:LIVEKIT_API_KEY \
    --value "your-api-key"
upsun variable:create --name env:LIVEKIT_API_SECRET \
    --value "your-secret" --sensitive true

# === Model providers ===
# Mistral (default LLM + embeddings + rerank for formsurf)
upsun variable:create --name env:AI_PROVIDER --value "mistral"
upsun variable:create --name env:MISTRAL_API_KEY \
    --value "..." --sensitive true

# Voice pipeline (livekit-agent only)
upsun variable:create --name env:OPENAI_API_KEY \
    --value "sk-..." --sensitive true
upsun variable:create --name env:ELEVEN_API_KEY \
    --value "..." --sensitive true

# === Voice agent → frontend wiring ===
# The livekit-agent needs FORMSURF_API_URL pointing at the frontend.
# Use the internal relationship URL for app-to-app calls.
upsun variable:create --name env:FORMSURF_API_URL \
    --value "http://formsurf.internal" \
    --visible-build false --visible-runtime true
```

<!-- TODO: confirm the exact internal hostname format Upsun exposes for
the `formsurf` relationship; the value above is illustrative. -->

Optional variables (only set if you need them): `OPENAI_BASE_URL`,
`STT_BASE_URL`, `STT_MODEL`, `TTS_MODEL`, `TTS_VOICE_ID`,
`API_ACCESS_TOKEN`, `NEXT_PUBLIC_MATOMO_*`. See
[`formsurf/.env.example`](../../formsurf/.env.example) and
[`livekit-service/.env.example`](../../livekit-service/.env.example) for
the full list.

The frontend's `UPLOADS_URL_PREFIX` and `UPLOADS_DISK_PATH` are computed
from `PLATFORM_ROUTES` at deploy time by the project's `.environment`
script. Do not override them unless you understand the impact on the
upload static-route configuration.

## Service relationships

Relationships are defined in `.upsun/config.yaml` and translated into
environment variables (`PLATFORM_RELATIONSHIPS`) at runtime. The
frontend reads ChromaDB and Valkey through the standard Upsun
relationship envs; the voice agent reaches the frontend through the
`formsurf` relationship.

## Deployment workflow

1. Create the project (one-time): `upsun project:create` or use the
   Upsun console.
2. Add the project as a git remote (one-time):
   `upsun project:set-remote <project-id>`.
3. Push your branch: `git push upsun <branch>` (or use the GitHub
   integration). Each branch maps to an Upsun environment.
4. Watch the build: `upsun activity:list` and `upsun log`.
5. Promote to production by merging your branch and pushing the parent
   environment.

Builds reuse `$PLATFORM_CACHE_DIR/next-build-cache` for the Next.js
build cache. Cold builds will be slower; subsequent builds typically
hit the cache.

## Voice agent on Upsun

The agent runs as a **worker** — Upsun does not route inbound HTTP to
it. It is responsible for:

- Connecting outbound to the LiveKit server (`LIVEKIT_URL`). The agent
  uses WebSocket signalling only; UDP/TURN is the LiveKit server's
  problem, not the worker's.
- Connecting outbound to the frontend over the `formsurf` relationship
  to call `/api/chat`.
- Pre-downloading Silero VAD and the LiveKit turn-detector models at
  build time via `pnpm download-files`. This keeps cold-start fast.

If voice mode is failing in production, check (in order):

1. `upsun log --worker agent -A livekit-agent` for an explicit error.
2. `LIVEKIT_URL`/`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` are set on the
   environment and match the LiveKit server.
3. `FORMSURF_API_URL` resolves from inside the worker. Worker apps see
   the relationship hostname under `PLATFORM_RELATIONSHIPS`.
4. The frontend is reachable on its internal port (the worker will time
   out otherwise).

## Custom domains, SSL, redirects

Routes are defined under the `routes:` block in `.upsun/config.yaml`.
The default config:

- Serves `https://{default}/` from the `frontend` upstream with caching
  enabled (cookies pass through).
- Redirects `https://www.{default}/` → `https://{default}/`.

Custom domains are added through `upsun domain:add` (or the console)
and SSL is provisioned automatically. To split traffic across
environments or pin a domain to one environment, see the Upsun routing
documentation.

<!-- TODO: confirm exact `upsun domain:add` flags once a custom domain
has been wired up end-to-end. -->

## Troubleshooting

- **Build fails on `pnpm install --frozen-lockfile`.** The committed
  lockfile is out of sync with `package.json`. Run `pnpm install`
  locally, commit the updated lockfile, and push again.
- **`ANALYSIS_ERROR` on first request after deploy.** The deploy hook
  runs `pnpm ingest` but it's best-effort. Check the deploy log for
  ingestion warnings and re-run manually:
  `upsun ssh -A frontend "corepack pnpm ingest"`.
- **Frontend OOMs during build.** Bump the `frontend` container profile
  in `.upsun/config.yaml` (`HIGH_MEMORY` or `BALANCED+`). The default
  is `BALANCED`.
- **Voice agent loops without producing audio.** Almost always
  `FORMSURF_API_URL` not resolving from the worker, or `OPENAI_API_KEY`
  missing. The agent logs `[VoiceProxy]` for every step.
- **`/uploads` 404 in production.** The static route is served from the
  `uploads` mount. Check that the mount exists in `.upsun/config.yaml`
  and the cron has not deleted recent files (`mmin +1440` runs hourly).

## Further reading

- [Upsun docs](https://docs.upsun.com/)
- [`.upsun/config.yaml`](../../.upsun/config.yaml) — the actual
  deployment recipe.
- [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) — how the apps relate at
  a system level.
- [`docs/VOICE-INTEGRATION.md`](../VOICE-INTEGRATION.md) — voice agent
  protocol details.
