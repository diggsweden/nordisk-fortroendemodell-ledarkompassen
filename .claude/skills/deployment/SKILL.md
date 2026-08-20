---
name: deployment
description: Deployment patterns for Upsun, caching strategies, and infrastructure architecture. Use when working on Docker, deployment configs, or scaling.
triggers:
  - editing docker-compose*.yml
  - editing .upsun/ files
  - deployment tasks
  - caching implementation
  - infrastructure changes
---

# Deployment

This skill covers deployment patterns, caching strategies, and infrastructure architecture for Upsun and Kubernetes environments.

## Caching Strategy

| Data Type | Strategy | TTL | Provider |
|-----------|----------|-----|----------|
| Conversations | Valkey | 24h | Upsun Valkey service |
| Analysis reports | Valkey | 7d | Upsun Valkey service |
| Form schemas | ISR | 1h | Next.js ISR |
| AI responses | No cache | - | - |

## Architecture (Upsun / Kubernetes)

```
+-------------------------------------------------------------+
|                      Edge Layer                              |
|  Upsun Routes / Ingress -> rate-limiter-flexible             |
+------------------------------+------------------------------+
                               |
+------------------------------v------------------------------+
|                      Cache Layer                             |
|  Valkey (Upsun service, Redis-compatible)                    |
+------------------------------+------------------------------+
                               |
+------------------------------v------------------------------+
|                      Application Layer                       |
|  Next.js Containers -> Connection Pooling                    |
+------------------------------+------------------------------+
                               |
+------------------------------v------------------------------+
|                      Data Layer                              |
|  ChromaDB (custom python:3.12 app, NOT an Upsun service)     |
+------------------------------+------------------------------+
                               |
+------------------------------v------------------------------+
|                      Observability                           |
|  Jaeger (composable app + Caddy) <- OTLP/HTTP                |
|  Logs: structured JSON on stdout -> `upsun log`               |
+-------------------------------------------------------------+
```

Upsun exposes **one port per app**, for internal `.internal` traffic as
well as public routes. Any off-the-shelf service with more than one
listener needs a reverse proxy inside the same container — see the
`jaeger` app in `.upsun/config.yaml` and `docs/deploy/upsun.md`.

## Local Development Parity

Ensure local setups translate cleanly to Upsun cloud deployments.

| Do | Don't |
|----|-------|
| Containerize services (ChromaDB, Valkey) | Install via Homebrew/apt |
| Use environment variables for connections | Hardcode localhost in code |
| Pin service versions to match production | Use latest tags |

## Docker Compose

```bash
docker compose up -d          # Start ChromaDB, Valkey, etc.
pnpm run dev                  # Run Next.js locally
```

### Service Conventions

- Search for official images first
- Pin specific versions (not :latest)
- Use healthchecks for dependencies
- Match production versions exactly

## Upsun Commands

```bash
upsun project:create          # Initial setup
upsun push                    # Deploy
git push upsun main           # Deploy changes
upsun log frontend            # View logs
upsun ssh -A frontend         # SSH into container
```

## Environment Variables

Never hardcode URLs or secrets. Use environment variables:

```typescript
// Good
const dbUrl = process.env.DATABASE_URL;

// Bad
const dbUrl = 'localhost:5432';
```

## CLI Over Config Generation

Use CLI tools to create/modify configuration files. Manual generation causes:

- Missing fields
- Version drift
- Deployment failures

## Verification Checklist

- [ ] All services containerized
- [ ] Environment variables for all connections
- [ ] Service versions pinned and matching production
- [ ] Docker Compose works locally
- [ ] Upsun config validated

## Do NOT

- Install services via Homebrew/apt for development
- Hardcode localhost URLs in source code
- Use latest Docker tags
- Manually write config files that CLIs can generate
