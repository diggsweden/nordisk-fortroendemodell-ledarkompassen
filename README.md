# FormSurf

FormSurf is an AI-assisted forms framework. It pairs structured form
definitions (Zod + React Hook Form) with a streaming chat assistant and
a RAG-backed knowledge layer, so users can fill out complex forms by
typing or by asking the form to explain itself. Forms can also produce
a structured analysis report — the included AI Risk Assessment form,
for example, runs a multi-phase generation pipeline that returns a
citable, source-referenced report.

## Included forms

- **AI Risk Assessment** (`src/forms/ai-risk-assessment/`) —
  assesses an AI initiative against the trust model, GDPR, and the EU AI
  Act, and produces a multi-phase, source-referenced analysis report.
- **The Human-Centric Compass** (`src/forms/hcg-self-assessment/`) —
  a self-assessment for public sector leaders based on the
  [Human Centric Governance (HCG)](https://www.digg.se/en/management-and-coordination/nordic-digigov-lab/human-centric-governance)
  framework from the Nordic DigiGov Lab (DIGG, Digdir, et al.). Covers 9
  governance dimensions with 22 scored questions derived from the Nordic
  Council's recommendations and the
  [OECD Recommendations on Human-Centred Administrative Services](https://legalinstruments.oecd.org/en/instruments/OECD-LEGAL-0503),
  and generates a structured analysis report with practice levels,
  strengths, gaps, and recommendations.

## Status

Early, in-progress open-source pass. The framework has been driving an
internal Digitalist product for a while; this repository is a public
extraction. Expect rough edges, especially around extension points,
deployment outside Upsun, and English-first defaults.

## Repository layout

The repository is a single Next.js application. The other directories
hold the backing services it deploys next to and their configuration.

```text
.
├── src/                  # App Router, components, Effect services, forms
├── scripts/              # Knowledge ingestion CLI and dev helpers
├── tests/                # Integration, eval, e2e and smoke tests
├── docs/                 # PRD, architecture, deploy, accessibility
│   ├── ARCHITECTURE.md   # System-level view
│   ├── APP-INTERNALS.md  # Next.js app internals
│   └── deploy/upsun.md
├── chroma/               # ChromaDB Upsun app (its own source root)
├── observability/jaeger/ # Jaeger Upsun app (its own source root)
├── .upsun/               # Upsun deployment configuration
├── .github/              # Issue/PR templates, CODEOWNERS, workflows
├── docker-compose.yml    # Local backing services + `test` profile stack
├── Dockerfile            # Standalone production image
├── CLAUDE.md             # Internal agent-assistant primer
├── LICENSE               # MIT
└── NOTICE                # Third-party attributions
```

## Quickstart

Prerequisites: **Node.js 24+**, **pnpm 11+**, **Docker** (for the local
ChromaDB / Valkey / Tika stack).

```bash
git clone <repo-url>
cd digg-ai-forms

# 1. Install dependencies
pnpm install

# 2. Configure the env file
cp .env.example .env.local
# Edit .env.local — set AI_PROVIDER and the matching API key.

# 3. Start local backing services
docker compose up -d

# 4. Ingest the knowledge base into ChromaDB
#    Required — analysis fails with ANALYSIS_ERROR if collections are missing.
pnpm ingest

# 5. Run the dev stack (Next.js + AI SDK devtools)
pnpm dev:all
```

`pnpm dev` runs just the Next.js app, without the devtools.

### Local URLs

- <http://localhost:3000> — landing page (the dev list of registered forms)
- `http://<your-lan-ip>:3000` — the same, over your network (e.g. from a
  phone on the same wifi). `next dev` prints the exact address on startup.
- <http://localhost:4983> —  AI SDK DevTools.
- <http://localhost:16686> — Jaeger UI (traces, see [Tracing](#tracing)).

Individual forms:

- <http://localhost:3000/form/ai-risk-assessment>
- <http://localhost:3000/form/hcg-self-assessment>

The app also supports per-form subdomains in dev (see `next.config.ts` /
`src/lib/form-hosts.ts`), for example:

- <http://ai.localhost:3000>
- <http://hcg.localhost:3000>

## Environment variables

The full reference lives in [`.env.example`](./.env.example) — copy it
to `.env.local` and fill in the values you need. At minimum, set
`AI_PROVIDER` and the matching API key (`MISTRAL_API_KEY` or
`OPENAI_API_KEY`). The example file documents ChromaDB, Valkey, uploads,
and analytics options.

Integration tests and the compose `test` stack read a separate, gitignored
`.env.test` — see [`.env.test.example`](./.env.test.example).

## Architecture

The app uses the Next.js App Router under `src/app/`. Server-side
business logic is implemented as Effect services in
`src/lib/effect/services/` and composed through `AppLayer`. The chat
endpoint (`src/app/api/chat/route.ts`) streams responses through the AI
SDK and exposes four tools (edit fields, highlight fields, search the
knowledge base, navigate multi-step forms). Forms own their analysis
pipelines — the AI Risk Assessment form, for example, runs a multi-phase
generation pipeline that retrieves from ChromaDB, plans coverage areas,
generates per-area sections in parallel, and synthesises an executive
summary.

For a deeper walk-through, see
[`docs/APP-INTERNALS.md`](./docs/APP-INTERNALS.md). The system-wide view
(boundaries, data flows, deployment topology) is in
[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

## Tracing

The app exports OpenTelemetry traces (spans only — no metrics, and logs
go to stdout) to Jaeger. Every AI SDK model call is a span in the same
trace as the Effect spans around it, and each JSON log line carries its
`trace_id`, so the workflow is: find the request in Jaeger, copy the
trace ID, grep the app log.

- **Locally:** `docker compose up -d` starts Jaeger; the UI is at
  <http://localhost:16686>.
- **On Upsun:** the `jaeger` app has no public route. Open the UI over
  an SSH tunnel on frontend's relationship:

  ```bash
  upsun tunnel:single -e <environment> --app frontend --relationship jaeger
  # → http://127.0.0.1:30000
  ```

  No credentials — anyone who can open the tunnel already has SSH
  access to the project. Retention is 7 days.

Self-hosting Jaeger in the project is a stopgap until there is an
external OTel sink to send to. Exporters are configured only through
the standard `OTEL_*` variables in `.environment`, so moving
is a config change. See [`docs/deploy/upsun.md`](./docs/deploy/upsun.md)
for the container details.

## Scripts

| Script                      | Purpose                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                  | Start the Next.js dev server on `http://localhost:3000`              |
| `pnpm dev:all`              | Next.js dev server and the AI SDK devtools together                  |
| `pnpm ai-devtools`          | Just the AI SDK devtools                                             |
| `pnpm build`                | Production build (`next build`)                                      |
| `pnpm start`                | Run the production build (`next start`)                              |
| `pnpm lint`                 | Format + lint with Biome (`biome check --write`)                     |
| `pnpm lint:check`           | Lint without writing (CI-safe)                                       |
| `pnpm typecheck`            | TypeScript type check (`tsc --noEmit`)                               |
| `pnpm typecheck:deprecated` | Flag usage of deprecated APIs (`node scripts/check-deprecated.ts`)   |
| `pnpm test`                 | Tier 1 — unit tests (Vitest, happy-dom)                              |
| `pnpm test:watch`           | Tier 1 in watch mode                                                 |
| `pnpm test:coverage`        | Tier 1 with V8 coverage                                              |
| `pnpm test:integration`     | Tier 2 — integration tests against real Chroma + Valkey via Docker   |
| `pnpm test:e2e`             | Tier 3 — Playwright end-to-end against your dev server               |
| `pnpm test:e2e:stack`       | Tier 3 against the containerised production build (see below)       |
| `pnpm test:e2e:ui`          | Playwright in interactive mode                                       |
| `pnpm test:smoke`           | Bring up the compose `test` stack, run smoke tests, tear down        |
| `pnpm ingest`               | Ingest knowledge documents into ChromaDB                             |
| `pnpm chroma:up` / `:down`  | Start/stop just the ChromaDB service from `docker-compose.yml`       |

## Testing

The test suite is split into three tiers:

- **Tier 1 — unit / component** (`pnpm test`). Vitest on happy-dom; no
  network, no Docker. Files: `src/**/*.test.{ts,tsx}`. Configured in
  [`vitest.config.ts`](./vitest.config.ts). Use these for pure logic,
  React components, and Effect services with mocked dependencies.
- **Tier 2 — integration** (`pnpm test:integration`). Vitest against
  real ChromaDB and Valkey containers (`docker compose up -d chroma valkey`).
  Files: `src/**/*.integration.test.ts` and `tests/**/*.integration.test.ts`.
  Configured in [`vitest.integration.config.ts`](./vitest.integration.config.ts).
  Use these for retrieval, citation, and storage paths that need real
  backends.
- **Tier 3 — end-to-end** (`pnpm test:e2e`). Playwright. Configured in
  [`playwright.config.ts`](./playwright.config.ts). Use these for full
  browser-driven flows.

  `pnpm test:e2e` targets `:3000` and your dev server. `pnpm test:e2e:stack`
  instead brings up the `test` compose profile and points Playwright at the
  containerised production build on `:3100` via `PLAYWRIGHT_BASE_URL`. The
  source is baked into that image, so `test:services:up` passes `--build` —
  without it `docker compose up` happily starts a months-old image and the
  suite silently tests stale code.

Coverage thresholds (Tier 1) are set at 30% statements/branches/functions/lines
in `vitest.config.ts`; raise them as the suite matures.

## Stack snapshot

- **Next.js 16** with the App Router, React 19, TypeScript, Tailwind, shadcn/ui
- **Effect-TS** for typed errors, dependency injection, and service composition on the server
- **Vercel AI SDK v6** for streaming chat, tool calls, and structured output
- **Mistral** as the default LLM and embedding provider, via its EU endpoint (OpenAI also supported)
- **ChromaDB** for the RAG vector store
- **Valkey** (Redis-compatible) for analysis storage and rate limiting
- **Apache Tika** for document text extraction during ingestion
- **next-intl** for i18n (sv, en, da, no, is, fi)

## Documentation

Architecture and deployment:

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — system-level architecture, service boundaries, data flows
- [`docs/APP-INTERNALS.md`](./docs/APP-INTERNALS.md) — Next.js app internals (App Router, Effect services, forms)
- [`docs/deploy/upsun.md`](./docs/deploy/upsun.md) — deploying to Upsun

Product and policy:

- [`docs/PRD.md`](./docs/PRD.md) — product requirements
- [`docs/ACCESSIBILITY.md`](./docs/ACCESSIBILITY.md) — WCAG targets, screen-reader walkthroughs, testing
- [`docs/LICENSE-EXCEPTIONS.md`](./docs/LICENSE-EXCEPTIONS.md) — dependency license policy

## License

FormSurf is released under the [MIT License](./LICENSE). Third-party
attributions are recorded in [`NOTICE`](./NOTICE).
