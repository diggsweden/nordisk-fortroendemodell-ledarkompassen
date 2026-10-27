# FormSurf

FormSurf is an AI-assisted forms framework. It pairs structured form
definitions (Zod + React Hook Form) with a streaming chat assistant and
a RAG-backed knowledge layer, so users can fill out complex forms by
typing or by asking the form to explain itself. Forms can also produce
a structured analysis report — the included AI Risk Assessment form,
for example, runs a multi-phase generation pipeline that returns a
citable, source-referenced report.

## Included forms

- **AI Risk Assessment** (`formsurf/src/forms/ai-risk-assessment/`) —
  assesses an AI initiative against the trust model, GDPR, and the EU AI
  Act, and produces a multi-phase, source-referenced analysis report.
- **The Human-Centric Compass** (`formsurf/src/forms/hcg-self-assessment/`) —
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

```text
.
├── formsurf/             # Next.js 16 application — chat, forms, RAG
│   ├── src/              # App Router, components, Effect services
│   ├── docs/             # App-level architecture notes
│   └── scripts/          # Knowledge ingestion CLI
├── docs/                 # Cross-cutting docs (PRD, architecture, deploy)
│   ├── ARCHITECTURE.md
│   ├── PRD.md
│   ├── ACCESSIBILITY.md
│   ├── LICENSE-EXCEPTIONS.md
│   └── deploy/
│       └── upsun.md
├── chroma/               # ChromaDB Upsun app definition (source root)
├── tests/                # Cross-service smoke tests
├── .github/              # Issue/PR templates, CODEOWNERS, workflows
├── .upsun/               # Upsun deployment configuration
├── docker-compose.yml    # Local backing services + `test` profile stack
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

# 1. Install workspace dependencies
pnpm install:all

# 2. Configure the env file
cp formsurf/.env.example formsurf/.env.local
# Edit formsurf/.env.local — set AI_PROVIDER and the matching API key.

# 3. Start local backing services
docker compose up -d

# 4. Ingest the knowledge base into ChromaDB
#    Required — analysis fails with ANALYSIS_ERROR if collections are missing.
pnpm -C formsurf ingest

# 5. Run the dev stack (Next.js + AI SDK devtools)
pnpm dev
```

To run just the Next.js app without the devtools, use
`pnpm dev:formsurf`. For the full setup walk-through (env vars,
troubleshooting, model selection), see
[`formsurf/README.md`](./formsurf/README.md).

### Local URLs

- <http://localhost:3000> — landing page (the dev list of registered forms)
- `http://<your-lan-ip>:3000` — the same, over your network (e.g. from a
  phone on the same wifi). `next dev` prints the exact address on startup.
- <http://localhost:4983> —  AI SDK DevTools.
- <http://localhost:16686> — Jaeger UI (traces, see [Tracing](#tracing)).

Individual forms:

- <http://localhost:3000/form/ai-risk-assessment>
- <http://localhost:3000/form/hcg-self-assessment>

The app also supports per-form subdomains in dev (see
`formsurf/next.config.ts` / `formsurf/src/lib/form-hosts.ts`), for example:

- <http://ai.localhost:3000>
- <http://hcg.localhost:3000>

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
the standard `OTEL_*` variables in `formsurf/.environment`, so moving
is a config change. See [`docs/deploy/upsun.md`](./docs/deploy/upsun.md)
for the container details.

## Common scripts

| Script                  | Purpose                                              |
| ----------------------- | ---------------------------------------------------- |
| `pnpm install:all`      | Install the app's dependencies (`formsurf/`)         |
| `pnpm dev`              | Run formsurf and the AI SDK devtools                 |
| `pnpm dev:formsurf`     | Just the Next.js app                                 |
| `pnpm lint`             | Lint the app (Biome)                                 |
| `pnpm typecheck`        | Type-check the app                                   |
| `pnpm test:smoke`       | Bring up the test stack, run smoke tests, tear down  |

App-level scripts (build, unit/integration/e2e tests, ingest, …) live in
[`formsurf/README.md`](./formsurf/README.md).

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
- [`formsurf/docs/architecture.md`](./formsurf/docs/architecture.md) — Next.js app internals (App Router, Effect services, forms)
- [`docs/deploy/upsun.md`](./docs/deploy/upsun.md) — deploying to Upsun

Product and policy:

- [`docs/PRD.md`](./docs/PRD.md) — product requirements
- [`docs/ACCESSIBILITY.md`](./docs/ACCESSIBILITY.md) — WCAG targets, screen-reader walkthroughs, testing
- [`docs/LICENSE-EXCEPTIONS.md`](./docs/LICENSE-EXCEPTIONS.md) — dependency license policy

## License

FormSurf is released under the [MIT License](./LICENSE). Third-party
attributions are recorded in [`NOTICE`](./NOTICE).
