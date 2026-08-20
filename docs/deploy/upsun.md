# Deploying FormSurf to Upsun

[Upsun](https://upsun.com/) is FormSurf's primary deployment target. This
document is the authoritative source for deploying FormSurf to Upsun;
the workspace READMEs deliberately do not duplicate it.

## Overview

FormSurf is configured as a multi-app Upsun project:

- **`frontend`** — the Next.js app (`formsurf/`).
- **`chroma`** — the ChromaDB server (`chroma/` source root).
- **`livekit-agent`** — the voice agent worker (`livekit-service/`).
- **`jaeger`** — self-hosted trace store and UI (`observability/jaeger/`).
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

### `jaeger` (composable image, web)

Self-hosted trace store and UI, replacing Google Cloud Trace. Sources
live in `observability/jaeger/`.

- **Type:** `composable:25.11` with the Nix `caddy` package, `BALANCED`
  container profile. The `HIGH_CPU` default at 0.25 CPU is 128 MB,
  which is below what Badger's memory-mapped value log wants.
- **Build hook:** downloads a pinned Jaeger release tarball from GitHub
  and verifies its `sha256sum`. Jaeger is *not* in nixpkgs (checked
  against `pkgs/by-name/ja/` on release-25.11), so unlike Caddy it
  cannot come from `stack.packages`.
- **Storage:** Badger on the `/data` storage mount. Retention is the
  span TTL in `jaeger.yaml` (7 days) — there is no separate compaction
  or purge job.
- **Route:** `https://jaeger.{default}/`.

Three things about this app are load-bearing and easy to break:

1. **One port per app.** Upsun exposes a single `$PORT` per app, for
   internal `.internal` traffic as much as for public routes. Jaeger
   needs two listeners (OTLP receiver, query UI), so both bind
   `127.0.0.1` and Caddy is the only process on `$PORT`, path-routing
   `/v1/traces` to the receiver and everything else to the UI.
2. **Caddy's storage dir is on a read-only filesystem.** Its default
   (`$HOME/.config`, `$HOME/.local`) is not writable in an Upsun
   container, so the start command exports `XDG_CONFIG_HOME` and
   `XDG_DATA_HOME` into `/app/data`. Without this Caddy fails to start.
3. **A background process needs a watchdog, and `kill -0` is not
   enough.** Jaeger runs in the background and Caddy in the foreground.
   If Jaeger dies, Caddy keeps answering and every trace 502s, so a
   watchdog signals the foreground process to bring the container down
   and let Upsun restart it.

   The subtlety: `exec caddy` replaces the shell, so nothing is left to
   reap Jaeger. A dead Jaeger becomes an unreaped zombie, and `kill -0`
   *keeps succeeding* on a zombie — a watchdog that only checks
   `kill -0` spins forever and never fires. Hence the extra
   `/proc/$PID/status` state check. This was verified by killing Jaeger
   inside a container: with `kill -0` alone the watchdog never noticed;
   with the zombie check the container shut down cleanly.

   Test it deliberately after touching the start command:
   `upsun ssh -A jaeger -- pkill -f bin/jaeger`, then check
   `upsun log --app jaeger app` shows a restart.

**Auth.** Jaeger has none of its own. What needs protecting is only the
part that is public, so Caddy splits the two paths:

- **Ingest is internal-only and unauthenticated.** `frontend` posts to
  `http://jaeger.internal/v1/traces`, which is container-to-container on
  the project network and never passes through Upsun's router. That
  network is the boundary; a shared secret on top would add a rotation
  chore and a value to leak, and buy nothing. Caddy recognises this path
  by the `.internal` host plus the absence of `X-Forwarded-For`, and
  refuses `/v1/traces` with a 403 on the public hostname — an open
  receiver on a public route is a free way to pollute the store and fill
  the disk.
- **The UI carries `basic_auth`,** because that is what is deliberately
  exposed. Per-app rather than Upsun's HTTP access control, which is
  environment-wide and would also gate `frontend` (that is what
  `FORCE_DOWNLOAD_FILES` in `formsurf/.environment` exists to work
  around).

The host-based split is the one assumption here not confirmed from
Upsun's docs: it holds unless the router forwards a request whose `Host`
was forged to `jaeger.internal` *and* strips `X-Forwarded-For`. Verify
on the first branch deploy:

```bash
# expect 403, not 200
curl -i -X POST -H 'Host: jaeger.internal' \
  "https://jaeger.<branch>.<project>.upsun.app/v1/traces"
```

If that ever returns anything but 403, put the bearer token back.

**Required out-of-band setup.** This project uses flexible resources
and has no `resources.yaml`, so sizing is invisible to git and a new
app gets nothing until you say so:

```bash
upsun resources:set --size jaeger:1 --disk jaeger:5120

# UI credentials — the only secrets this app needs.
# JAEGER_UI_BCRYPT is a plain bcrypt hash; see "Generating the hash" below.
upsun variable:create --level project --name env:JAEGER_UI_USER --value ops
upsun variable:create --level project --name env:JAEGER_UI_BCRYPT \
  --sensitive true --value '$2y$12$Kv7qn...'   # note: SINGLE quotes
```

#### Generating the hash

`JAEGER_UI_BCRYPT` is an ordinary **bcrypt** hash — nothing
Caddy-specific about the format. Any bcrypt generator works, and all
three common variant prefixes (`$2a$`, `$2b$`, `$2y$`) are accepted;
verified against Caddy 2.11.4 with an `htpasswd`-produced `$2y$` hash.
Use a cost of 12 or higher.

```bash
# htpasswd (apache2-utils on Debian/Ubuntu, httpd-tools on RHEL) — the
# most widely available option. -n prints instead of writing a file.
htpasswd -nbB -C 12 ops 'your-password'
# => ops:$2y$12$Kv7qn...   (the value is everything after the colon)

# No local install: run either tool in a container.
docker run --rm httpd:alpine htpasswd -nbB -C 12 ops 'your-password'
docker run --rm caddy:2-alpine caddy hash-password --plaintext 'your-password'

# Python, if bcrypt is available:
python3 -c "import bcrypt; print(bcrypt.hashpw(b'your-password', bcrypt.gensalt(12)).decode())"
```

**`openssl passwd` cannot do this.** It only offers MD5 (`-1`,
`-apr1`) and SHA (`-5`, `-6`); there is no bcrypt option, and Caddy
will reject those hashes.

**Single-quote the hash, always.** bcrypt hashes are full of `$`, which
a shell expands inside double quotes — every segment becomes an empty
variable:

```bash
$ echo "$2y$12$Kv7qnzQLAQcV0XWoyRS20ORQ0SweRu0qCUpdC2hSIbuMfFiT7Kaqi"
y2
```

That silently stores the two-character value `y2`. The same applies to
`htpasswd`'s password argument if it contains `$`.

#### What each state actually does

Verified against Caddy 2.11.4 with `caddy validate`:

| `JAEGER_UI_BCRYPT` | Result |
|---|---|
| valid bcrypt (`$2a$`/`$2b$`/`$2y$`) | works |
| unset or empty | config loads, **every request 401s** — you are locked out, but the app runs and trace ingest is unaffected |
| anything else: plaintext password, a `y2` from bad quoting, a SHA hash from `openssl passwd` | **Caddy refuses to start** — `provision http.authentication.providers.http_basic: base64-decoding password: illegal base64 data` |

That last row is the one to recognise: the whole `jaeger` app fails to
boot and Upsun restarts it in a loop, so the symptom is a dead app
rather than an auth error. Check `upsun log --app jaeger app` for the
`base64-decoding password` line. Note that neither failure mode exposes
anything — the app is either locked or down.

Set both *before* the route goes live. Unset, `basic_auth` fails closed
— every request 401s rather than falling through — so a forgotten
variable locks you out rather than exposing traces. Verified against
Caddy 2.11.4 with the variables absent.

### Logs

There is no log store. Structured JSON goes to stdout and Upsun
captures it: `upsun log --app frontend app`. Every line carries
`trace_id`, so the workflow is to find a request in Jaeger, copy its
trace ID, and grep. `LOG_LEVEL` sets the minimum level.

If that stops scaling, the intended next step is **Quickwit**
(Apache-2.0, Rust single binary, native OTLP logs and a search UI on
one HTTP port — so it fits the one-port rule with no Caddy). Point
`OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` at it and bridge Effect's logger
with `@effect/opentelemetry`'s `Logger.layerLoggerAdd` +
`Logger.layerLoggerProvider`; that is why `@opentelemetry/sdk-logs` and
`@opentelemetry/api-logs` are dependencies with no importers yet. Note
Quickwit's authors were acquired by Datadog — re-check its health
before committing. Loki, Tempo, Grafana, OpenObserve and Uptrace are
all AGPL-3.0 and therefore ruled out by the licence policy in
`CLAUDE.md`.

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

The frontend also relates to `jaeger`, which `formsurf/.environment`
turns into `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`. Relationships are one
directional and Upsun rejects cycles, so `jaeger` must never declare a
relationship back to `frontend`.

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

Routes are defined under the `routes:` block in `.upsun/config.yaml`. The
committed config serves two **per-form subdomains** from the `frontend`
upstream, each with caching enabled (only the `auth-token` cookie varies
the cache key — `next-intl`'s `localeCookie` is disabled, so no other
cookie affects the response):

- `https://fortroendemodellen.{default}/` — the AI Risk Assessment form.
  Marked `primary: true`; `formsurf/.environment` derives `APP_URL` (and
  `UPLOADS_URL_PREFIX`) from the primary route, so this must stay explicit
  rather than left to Upsun's alphabetical fallback.
- `https://ledarkompassen.{default}/` — the Human-Centric Governance form.

There is intentionally **no route on the bare apex** (`https://{default}/`)
or `www` — the apex is expected to be hosted elsewhere (see [Serving only
subdomains](#serving-only-subdomains-apex-hosted-elsewhere)).

`{default}` is the project's default custom domain: set `example.com` as
the default and `fortroendemodellen.{default}` resolves to
`fortroendemodellen.example.com`. Custom domains are added through
`upsun domain:add` (or the console) and SSL is provisioned automatically
per routed domain.

<!-- TODO: confirm exact `upsun domain:add` flags once a custom domain
has been wired up end-to-end. -->

## Per-form subdomains

FormSurf serves one form per subdomain, with the form rendered at the
subdomain root and the internal `/form/<formId>` path hidden. For example
`fortroendemodellen.example.com/` renders the AI Risk Assessment form
directly, and `ledarkompassen.example.com/` the Human-Centric Governance
form.

This is **host-based virtualization**, not `basePath` (which is a single
build-time prefix and cannot vary per host). It is implemented as a proxy
rewrite so the form stays fully prerendered — no dynamic rendering.

### Moving parts

| Layer | File | Responsibility |
| ----- | ---- | -------------- |
| Routes | [`.upsun/config.yaml`](../../.upsun/config.yaml) | `fortroendemodellen.{default}` / `ledarkompassen.{default}` → `frontend` upstream. Upsun preserves the `Host` header to the container. |
| Host → form map | [`formsurf/src/lib/form-hosts.ts`](../../formsurf/src/lib/form-hosts.ts) | `SUBDOMAIN_TO_FORM_ID` maps the leftmost host label (`fortroendemodellen`, `ledarkompassen`) to a form id. Client-safe (no server-only imports) so it is shared by the proxy and the language selector. |
| Proxy | [`formsurf/src/proxy.ts`](../../formsurf/src/proxy.ts) | `handleFormSubdomain()`: rewrites the subdomain (locale-)root to `/[locale]/form/<formId>/form`, and bounces any explicit `/form/*` path back to the root so the internal path never surfaces and the *other* form is unreachable. |
| Locale switch | [`formsurf/src/components/navigation/language-selector.tsx`](../../formsurf/src/components/navigation/language-selector.tsx) | On a form subdomain at the root, switches locale by staying at the root (`/` → `/sv`) so the hidden path never leaks during client-side navigation. Shared routes (`/results`, `/assistant`) keep their own path. |
| Server Actions | [`formsurf/next.config.ts`](../../formsurf/next.config.ts) + [`formsurf/.environment`](../../formsurf/.environment) | `serverActions.allowedOrigins` is read from `SERVER_ACTIONS_ALLOWED_ORIGINS`, which `.environment` derives from the live `PLATFORM_ROUTES` (all upstream routes served by this app). Belt-and-suspenders for the Server Action CSRF origin check. |

Request flow for `fortroendemodellen.example.com/`:

```
host "fortroendemodellen.example.com"
  → getFormIdForHost() → "fortroendemodellen" → SUBDOMAIN_TO_FORM_ID → "ai-risk-assessment"
  → rewrite → /en/form/ai-risk-assessment/form   (prerendered; URL bar stays "/")
```

Forms are routed by id — there is no slug layer and no per-locale path
translation for the form routes, since the internal path never appears
in the address bar on the subdomains.

Behaviour is covered by unit tests in
[`formsurf/src/proxy.test.ts`](../../formsurf/src/proxy.test.ts)
("proxy form subdomain virtualization"). Those tests mock the host→form
map, so renaming subdomains or form ids does not require touching them.

### Adding a new form subdomain

1. Add an upstream route in `.upsun/config.yaml`:

   ```yaml
   "https://<label>.{default}/":
     type: upstream
     upstream: "frontend:http"
     cache: { enabled: true, cookies: ["auth-token"] }
   ```

2. Map the label to the form id in `formsurf/src/lib/form-hosts.ts`
   (the id must exist in `formsurf/src/forms/form-ids.ts` — a typo is a
   build error, and a unit test keeps this map in sync with the routes
   in `.upsun/config.yaml`):

   ```ts
   export const SUBDOMAIN_TO_FORM_ID = {
     fortroendemodellen: "ai-risk-assessment",
     ledarkompassen: "hcg-self-assessment",
     <label>: "<form-id>",
   };
   ```

3. Add the DNS record for the subdomain and register the domain
   (`upsun domain:add`). No code change is needed for
   `allowedOrigins` — it is derived from the routes at deploy time.

### Serving only subdomains (apex hosted elsewhere)

The committed config serves *only* the per-form subdomains; the apex
(`example.com`) is free to point at a different site. To wire this up:

- Register `example.com` as the project's **default domain** so
  `{default}` resolves — verification is a TXT record in the zone and
  does **not** require the apex to point at Upsun.
- Define routes only for the subdomains
  (`fortroendemodellen.{default}`, `ledarkompassen.{default}`). Do **not**
  add a bare `https://{default}/` route or a `www` redirect: the
  certificate-renewal bot checks that *every* defined route is reachable,
  so a route on an apex that resolves elsewhere makes renewal fail.
- DNS: TXT verification in the `example.com` zone; a `CNAME` for each
  subdomain → the Upsun target. The apex `A`/`CNAME` is untouched.

<!-- TODO: confirm you can set a default domain that has no route of its
own (used only to resolve {default}); ~confirmed but not yet verified
against a live project. -->

### Preview environments

On non-production environments Upsun replaces custom production domains
with generated URLs. The host → form map matches on the **leftmost host
label** (`host.split(".")[0]`), so virtualization only fires on a preview
environment if the generated hostname preserves the `fortroendemodellen.`
/ `ledarkompassen.` prefix. If it does not, the preview serves the normal
(non-virtualized) routes; production is unaffected. The `.environment`
origin derivation is unaffected — it reads the live route keys regardless.

<!-- TODO: verify the exact hostname Upsun generates for multi-route
preview environments and whether the subdomain label is preserved. -->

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
- **A form subdomain shows the marketing/index page, not the form.** The
  host label is not in `SUBDOMAIN_TO_FORM_ID`
  (`formsurf/src/lib/form-hosts.ts`), or the generated preview-env
  hostname dropped the `fortroendemodellen.`/`ledarkompassen.` prefix.
  Check the incoming `Host`
  header in `upsun log -A frontend`.
- **Server Action fails with an `x-forwarded-host` / origin mismatch on a
  subdomain.** `SERVER_ACTIONS_ALLOWED_ORIGINS` did not include the host.
  It is derived from `PLATFORM_ROUTES` by `.environment`; confirm the
  subdomain has an upstream route to `frontend` and re-deploy so
  `.environment` re-runs.

## Further reading

- [Upsun docs](https://docs.upsun.com/)
- [`.upsun/config.yaml`](../../.upsun/config.yaml) — the actual
  deployment recipe.
- [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md) — how the apps relate at
  a system level.
- [`docs/VOICE-INTEGRATION.md`](../VOICE-INTEGRATION.md) — voice agent
  protocol details.
