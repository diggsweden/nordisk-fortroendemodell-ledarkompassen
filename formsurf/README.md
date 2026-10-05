# FormSurf — Next.js application

The FormSurf web application: an AI-assisted forms framework with chat
guidance and a RAG-backed knowledge layer.

## Status

Part of the FormSurf monorepo. See the [root README](../README.md) for
overall project status and a quickstart that brings up this app together
with its backing services.

## Stack

- **Next.js 16** (App Router) on **React 19**, TypeScript, Tailwind CSS, shadcn/ui
- **Effect-TS** for typed errors, dependency injection, and service composition (server-side)
- **Vercel AI SDK v6** for streaming chat, tool calls, structured output
- **Mistral** (default) or OpenAI for LLM and embeddings (Mistral via its EU endpoint)
- **ChromaDB** for the RAG vector store; **Valkey** for analysis storage and rate limiting
- **next-intl** for i18n (sv, en, da, no, is, fi)
- **Vitest** + Testing Library for unit/integration tests; **Playwright** for e2e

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
[`docs/architecture.md`](./docs/architecture.md). The system-wide view
(boundaries, data flows, deployment topology) is in
[`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## Available scripts

Run from inside `formsurf/` (or via `pnpm -C formsurf <script>` from the
repo root).

| Script                      | Purpose                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                  | Start the Next.js dev server on `http://localhost:3000`              |
| `pnpm build`                | Production build (`next build`)                                      |
| `pnpm start`                | Run the production build (`next start`)                              |
| `pnpm lint`                 | Format + lint with Biome (`biome check --write`)                     |
| `pnpm lint:check`           | Lint without writing (CI-safe)                                       |
| `pnpm typecheck`            | TypeScript type check (`tsc --noEmit`)                               |
| `pnpm typecheck:deprecated` | Flag usage of deprecated APIs (`node scripts/check-deprecated.ts`)  |
| `pnpm test`                 | Tier 1 — unit tests (Vitest, happy-dom)                              |
| `pnpm test:watch`           | Tier 1 in watch mode                                                 |
| `pnpm test:coverage`        | Tier 1 with V8 coverage                                              |
| `pnpm test:integration`     | Tier 2 — integration tests against real Chroma + Valkey via Docker   |
| `pnpm test:e2e`             | Tier 3 — Playwright end-to-end                                       |
| `pnpm test:e2e:ui`          | Playwright in interactive mode                                       |
| `pnpm ingest`               | Ingest knowledge documents into ChromaDB                             |
| `pnpm chroma:up` / `:down`  | Start/stop just the ChromaDB service from `docker-compose.yml`       |
| `pnpm ai-devtools`          | Run the AI SDK devtools (auto-started by root `pnpm dev`)            |

## Environment variables

The full reference lives in [`.env.example`](./.env.example) — copy it
to `.env.local` and fill in the values you need:

```bash
cp .env.example .env.local
```

At minimum, set `AI_PROVIDER` and the matching API key
(`MISTRAL_API_KEY` or `OPENAI_API_KEY`). The example file documents
ChromaDB, Valkey, uploads, and analytics options.

## Local development

1. Install dependencies: `pnpm install` (or `pnpm install:all` from the repo root).
2. Copy env: `cp .env.example .env.local` and fill in your API key.
3. Start backing services from the repo root: `docker compose up -d`.
4. Ingest the knowledge base: `pnpm ingest`. Analysis fails with `ANALYSIS_ERROR` if Chroma collections are empty.
5. Run the dev server: `pnpm dev` and open <http://localhost:3000>.

To start the app on its own, without the AI SDK devtools that root
`pnpm dev` also launches, use `pnpm -C formsurf dev` from the repo root
or `pnpm dev` from this directory.

## Testing

The test suite is split into three tiers:

- **Tier 1 — unit / component** (`pnpm test`). Vitest on happy-dom; no
  network, no Docker. Files: `src/**/*.test.{ts,tsx}`. Configured in
  [`vitest.config.ts`](./vitest.config.ts). Use these for pure logic,
  React components, and Effect services with mocked dependencies.
- **Tier 2 — integration** (`pnpm test:integration`). Vitest against
  real ChromaDB and Valkey containers (`docker compose up -d chroma valkey`
  from the repo root, via `../docker-compose.yml`).
  Files: `src/**/*.integration.test.ts` and `tests/**/*.integration.test.ts`.
  Configured in [`vitest.integration.config.ts`](./vitest.integration.config.ts).
  Use these for retrieval, citation, and storage paths that need real
  backends.
- **Tier 3 — end-to-end** (`pnpm test:e2e`). Playwright. Configured in
  [`playwright.config.ts`](./playwright.config.ts). Use these for full
  browser-driven flows.

  Run it from the repo root: that script brings up the `test` compose profile
  and points Playwright at the containerised production build on `:3100` via
  `PLAYWRIGHT_BASE_URL`. The source is baked into that image, so root
  `test:services:up` passes `--build` — without it `docker compose up` happily
  starts a months-old image and the suite silently tests stale code. Running
  `pnpm test:e2e` inside `formsurf/` instead targets `:3000` and your dev
  server, which is faster but not what CI does.

Coverage thresholds (Tier 1) are set at 30% statements/branches/functions/lines
in `vitest.config.ts`; raise them as the suite matures.

## License

MIT — see [`LICENSE`](./LICENSE). Third-party attributions are recorded
in the [root NOTICE](../NOTICE) file. Back to the [root README](../README.md).
