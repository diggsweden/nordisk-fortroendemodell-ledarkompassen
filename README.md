# AI-Core

An AI-assisted forms framework with real-time guidance, voice interactions, and structured analysis via LLM.

## Repository Layout

```
.
├── CLAUDE.md              # Project conventions (single source of truth)
├── .claude/               # Claude Code configuration (commands, skills)
├── formsurf/              # Next.js app — the forms framework
├── livekit-service/       # LiveKit voice agent
├── docker-compose.yml     # Local services (ChromaDB, Valkey, LiveKit)
├── .upsun/                # Upsun deployment configuration
└── docs/                  # Architecture and policy docs
    ├── PRD.md
    ├── VOICE-INTEGRATION.md
    ├── ACCESSIBILITY.md
    └── LICENSE-EXCEPTIONS.md
```

## Getting Started

```bash
pnpm install:all
pnpm dev
```

This runs the `formsurf` dev server, AI SDK devtools, and the `livekit-service` voice agent concurrently. See [`formsurf/README.md`](formsurf/README.md) for standalone setup.

## Documentation

- [CLAUDE.md](CLAUDE.md) — project conventions, stack, architecture primer
- [docs/PRD.md](docs/PRD.md) — product vision and requirements
- [docs/VOICE-INTEGRATION.md](docs/VOICE-INTEGRATION.md) — LiveKit voice architecture
- [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md) — WCAG targets and testing
- [docs/LICENSE-EXCEPTIONS.md](docs/LICENSE-EXCEPTIONS.md) — dependency license policy

## License

MIT
