# FormSurf

An AI-assisted forms framework with real-time guidance, voice interactions, and structured analysis via LLM.

## Repository Layout

```
.
├── CLAUDE.md              # Project conventions (single source of truth)
├── .claude/               # Claude Code configuration (commands, skills)
├── formsurf/              # Next.js app — the forms framework
├── livekit-service/       # LiveKit voice agent
├── docker-compose.yml     # Local services (Chroma, Valkey, LiveKit, Tika, Jaeger, uploads)
├── docker-compose.test.yml# Services for the integration / smoke test suite
├── .upsun/                # Upsun deployment configuration
├── tests/                 # Cross-service smoke tests
└── docs/                  # Architecture and policy docs
    ├── PRD.md
    ├── VOICE-INTEGRATION.md
    ├── ACCESSIBILITY.md
    └── LICENSE-EXCEPTIONS.md
```

## Getting Started

Prerequisites: Node.js 20+, pnpm 10+, Docker.

```bash
# 1. Install workspace dependencies
pnpm install:all

# 2. Configure env files for each service
cp formsurf/.env.example formsurf/.env.local
# edit formsurf/.env.local — set AI_PROVIDER and the matching API key
# (see livekit-service/.env.example for the voice agent if you need voice)

# 3. Start local backing services (Chroma, Valkey, LiveKit, Tika, …)
docker compose up -d

# 4. Ingest the form knowledge base into Chroma
#    (required — analysis fails with ANALYSIS_ERROR if collections are missing)
pnpm -C formsurf ingest

# 5. Run everything
pnpm dev
```

`pnpm dev` runs the `formsurf` Next.js dev server, the AI SDK devtools, and the `livekit-service` voice agent concurrently. To run a single service, use `pnpm dev:formsurf` or `pnpm dev:livekit`. See [`formsurf/README.md`](formsurf/README.md) for standalone setup of just the app.

## Common Scripts

```bash
pnpm install:all       # Install deps across formsurf + livekit-service
pnpm dev               # Run formsurf, devtools, and livekit-service together
pnpm dev:formsurf      # Just the Next.js app
pnpm dev:livekit       # Just the voice agent
pnpm lint              # Lint both workspaces
pnpm typecheck         # Type-check both workspaces
pnpm test:smoke        # Bring up test stack, run smoke tests, tear down
```

Per-workspace scripts (build, unit/integration/e2e tests, knowledge ingestion, etc.) live in [`formsurf/README.md`](formsurf/README.md).

## Documentation

- [CLAUDE.md](CLAUDE.md) — project conventions, stack, architecture primer
- [docs/PRD.md](docs/PRD.md) — product vision and requirements
- [docs/VOICE-INTEGRATION.md](docs/VOICE-INTEGRATION.md) — LiveKit voice architecture
- [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) — WCAG targets and testing
- [docs/LICENSE-EXCEPTIONS.md](docs/LICENSE-EXCEPTIONS.md) — dependency license policy

## License

MIT
