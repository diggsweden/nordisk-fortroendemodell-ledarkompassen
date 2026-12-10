# Deploying FormSurf to Upsun

[Upsun](https://upsun.com/) is FormSurf's primary deployment target. This
document is the authoritative source for deploying FormSurf to Upsun;
the workspace READMEs deliberately do not duplicate it.

## Overview

FormSurf is configured as a multi-app Upsun project:

- **`frontend`** — the Next.js app (`formsurf/`).
- **`chroma`** — the ChromaDB server (`chroma/` source root).
- **`jaeger`** — self-hosted trace store and UI (`observability/jaeger/`).
- **`valkey`** — managed `valkey:9.1` service (Redis-compatible KV).

The complete recipe is committed at
[`.upsun/config.yaml`](../../.upsun/config.yaml). Read it alongside this
document — the YAML is the source of truth for resource sizing,
mounts, build hooks, cron jobs, relationships, and routes.

## App definitions (summary)

### `frontend` (Next.js, web)

- **Type:** `nodejs:24`, `BALANCED` container profile.
- **Build hook:** restores `.next/cache` from `$PLATFORM_CACHE_DIR`,
  runs `pnpm install --frozen-lockfile`, `pnpm biome check`,
  `pnpm build`, persists the cache for the next build, then runs
  `pnpm prune --prod --ignore-scripts` so the runtime container only
  ships production dependencies. Anything the deploy hook or
  `next start` imports must therefore be in `dependencies`, not
  `devDependencies` (e.g. `@next/env`, used by the ingest script).
  Prerendered pages and the runtime cache are moved to backup
  directories so they can be overlaid back into the writable mounts on
  deploy.
- **Deploy hook:** restores prerendered pages and cache into the
  mounted directories, then runs `node --run ingest` to load the knowledge
  base into ChromaDB. An ingest failure marks the deploy activity as
  failed but does not block the deploy: on Upsun only a failing build
  hook aborts a deployment.
- **Web command:** `node --run start -- -p $PORT`.
- **No pnpm at runtime.** `/app` is read-only in the app container, so
  pnpm cannot materialize the version pinned by `devEngines` and dies
  with `create the temporary package manager install directory:
  Read-only file system`. The deploy hook and web command therefore go
  through `node --run`, which reads the `package.json` script directly
  and puts `node_modules/.bin` on `PATH`. pnpm stays in the build hook,
  where the filesystem is writable and the pin is worth having.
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

- **Type:** `python:3.14`, `HIGH_MEMORY` container profile.
- **Build hook:** `uv sync --locked` against `chroma/pyproject.toml` (pins
  chromadb) and `chroma/uv.lock`. To bump chromadb, edit the pin and run
  `uv lock` in `chroma/`; keep it in step with the `chromadb` JS client.
- **Web command:** `uv run --no-sync chroma run --host 0.0.0.0 --port $PORT --path /app/.db`.
- **Persistent mounts:** `.db` and `.chroma` for the vector store data.
- **Variables:** `CHROMA_SEGMENT_CACHE_POLICY=LRU`,
  `CHROMA_MEMORY_LIMIT_BYTES≈1.2 GiB`.

### `valkey` (managed service)

- **Type:** `valkey:9.1`. Used by the frontend for analysis storage and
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
- **Route:** none — reached over an SSH tunnel (see **Access** below).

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

**Access.** Jaeger has no auth of its own, and the app has no public
route. Upsun issues one Let's Encrypt certificate per environment
covering every route hostname, all-or-nothing, so a jaeger hostname
without DNS would block HTTPS for both sites. Only two things reach
`$PORT`, and both are inside the project boundary, so neither carries
credentials:

- **Ingest.** `frontend` posts to `http://jaeger.internal/v1/traces`,
  container-to-container on the project network.
- **UI.** Operators open an SSH tunnel over frontend's relationship:

  ```bash
  upsun tunnel:single --app frontend --relationship jaeger
  # → http://127.0.0.1:30000
  ```

  Anyone who can open that tunnel can already SSH into the container,
  so a password on top would defend against nothing. The same tunnel
  carries the `/api/v3` HTTP API and Jaeger's MCP server
  (`/api/ai/mcp/`); see [`tracing.md`](./tracing.md) for using them.

Caddy refuses every request carrying `X-Forwarded-For` with a 403.
Only traffic through Upsun's router has that header, so re-adding a
route by mistake exposes a 403 — not an unauthenticated trace store and
an open receiver that fills the disk.

**Required out-of-band setup.** This project uses flexible resources
and has no `resources.yaml`, so sizing is invisible to git and a new
app gets nothing until you say so:

```bash
upsun resources:set --size jaeger:1 --disk jaeger:5120
```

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

Non-secret, per-app defaults (for example `chroma`'s cache settings)
live inline in `.upsun/config.yaml`. Everything else is provisioned with
`upsun variable:create`. Mark anything sensitive with
`--sensitive true` so the value cannot be read back from the API.

```bash
# === Model providers ===
# Mistral (default LLM + embeddings for formsurf; the EU endpoint is fixed in code)
upsun variable:create --name env:AI_PROVIDER --value "mistral"
upsun variable:create --name env:MISTRAL_API_KEY \
    --value "..." --sensitive true

# OpenAI (only if AI_PROVIDER=openai)
upsun variable:create --name env:OPENAI_API_KEY \
    --value "sk-..." --sensitive true
```

Optional variables (only set if you need them): `OPENAI_BASE_URL`,
`API_ACCESS_TOKEN`, `NEXT_PUBLIC_MATOMO_*`. See
[`formsurf/.env.example`](../../formsurf/.env.example) for the full
list.

The frontend's `UPLOADS_URL_PREFIX` and `UPLOADS_DISK_PATH` are computed
from `PLATFORM_ROUTES` at deploy time by the project's `.environment`
script. Do not override them unless you understand the impact on the
upload static-route configuration.

## Service relationships

Relationships are defined in `.upsun/config.yaml` and translated into
environment variables (`PLATFORM_RELATIONSHIPS`) at runtime. The
frontend reads ChromaDB and Valkey through the standard Upsun
relationship envs.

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

## Custom domains, SSL, redirects

Routes are defined under the `routes:` block in `.upsun/config.yaml`. The
committed config serves two **per-form subdomains** from the `frontend`
upstream, each with caching enabled (only the `auth-token` cookie varies
the cache key — `next-intl`'s `localeCookie` is disabled, so no other
cookie affects the response):

- `https://fortroendemodellen.dataportal.se/` — the AI Risk Assessment form.
  Marked `primary: true`; `formsurf/.environment` derives `APP_URL` (and
  `UPLOADS_URL_PREFIX`) from the primary route, so this must stay explicit
  rather than left to Upsun's alphabetical fallback.
- `https://ledarkompassen.dataportal.se/` — the Human-Centric Governance form.

The hostnames are **hardcoded** rather than written as `<label>.{default}`,
and there is no route on the apex or `www` — the apex is hosted elsewhere
(see [Serving only subdomains](#serving-only-subdomains-apex-hosted-elsewhere)).
Each subdomain is added as its own custom domain with `upsun domain:add`;
SSL is provisioned automatically once its DNS points at Upsun.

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
| Routes | [`.upsun/config.yaml`](../../.upsun/config.yaml) | `fortroendemodellen.dataportal.se` / `ledarkompassen.dataportal.se` → `frontend` upstream. Upsun preserves the `Host` header to the container. |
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
   "https://<label>.dataportal.se/":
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
(`dataportal.se`) points at a different site. To wire this up:

- Hardcode the subdomain hostnames in the routes. Registering the apex so
  `<label>.{default}` resolves does not work: `upsun domain:add
  dataportal.se` is refused with `Domain 'dataportal.se' is a root domain`.
- Add each subdomain as a custom domain on production
  (`upsun domain:add fortroendemodellen.dataportal.se`, same for
  `ledarkompassen`). Do **not** add an apex or `www` route: Upsun issues
  one certificate covering every route hostname, all-or-nothing, so a
  route on a hostname that resolves elsewhere blocks HTTPS for both sites.
DNS records in the `dataportal.se` zone (the apex records are untouched):

| Record | Type | Value |
| ------ | ---- | ----- |
| `fortroendemodellen.dataportal.se` | `CNAME` | `main-bvxea6i-32hkfuqvoipsm.eu-5.platformsh.site` |
| `ledarkompassen.dataportal.se` | `CNAME` | `main-bvxea6i-32hkfuqvoipsm.eu-5.platformsh.site` |
| `_domain-ownership.dataportal.se` | `TXT` | `"organization=01HPPEMCRPW250GAX13B04EJCN"` |

The CNAME target is the production edge hostname
(`upsun environment:info edge_hostname -e main`). The `_domain-ownership`
record is Upsun's [DNS challenge](https://developer.upsun.com/docs/domains/steps/dns-challenge):
it stops another Upsun organization from claiming any `*.dataportal.se`
name that still points at Upsun, and must stay in place permanently. It
replaces the legacy `_upsun-organization` name — add the new record before
removing the old one, since `requires_domain_ownership` is off for this
project and a gap leaves the names unprotected. No `_public-suffix-root`
record is needed now that both subdomains live in one project.

Let's Encrypt validates over **public** DNS, so certificates are only
issued once both names resolve to Upsun (one certificate covers both, so
both must resolve). `curl --resolve <host>:443:<edge-ip>` or `/etc/hosts`
tests routing before that, but not issuance.

### Preview environments

On non-production environments Upsun rewrites each route's hostname to a
generated URL that keeps the full custom hostname as a prefix:

```
fortroendemodellen.dataportal.se.staging-5em2ouy-32hkfuqvoipsm.eu-5.platformsh.site
```

The host → form map matches on the **leftmost host label**
(`host.split(".")[0]`), which this format preserves, so virtualization
works on previews (verified on `staging`). Upsun issues Let's Encrypt
certificates for the generated names. Production uses the same scheme
(`….main-bvxea6i-…`) while it has no custom domains attached. The
`.environment` origin derivation reads the live route keys, so it follows
whichever hostnames are active.

## Troubleshooting

- **Build fails on `pnpm install --frozen-lockfile`.** The committed
  lockfile is out of sync with `package.json`. Run `pnpm install`
  locally, commit the updated lockfile, and push again.
- **`ANALYSIS_ERROR` on first request after deploy.** The deploy hook
  runs `node --run ingest`; a failure shows as a failed activity but the app
  still goes live. Check the deploy log for the ingest error (a
  `Cannot find package` error means a runtime import lives in
  `devDependencies` and was pruned) and re-run manually:
  `upsun ssh -A frontend "node --run ingest"`.
- **Frontend OOMs during build.** Bump the `frontend` container profile
  in `.upsun/config.yaml` (`HIGH_MEMORY` or `BALANCED+`). The default
  is `BALANCED`.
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
