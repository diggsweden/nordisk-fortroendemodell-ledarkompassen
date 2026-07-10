# syntax=docker/dockerfile:1.7
#
# Multi-stage Dockerfile for formsurf (Next.js application).
#
#   base    → pin Node + pnpm via corepack
#   deps    → install all dependencies with --frozen-lockfile (cacheable)
#   builder → build Next.js with standalone output
#   runner  → minimal runtime, non-root user, self-contained server.js
#
# Build context: ./formsurf
# Build:  docker build -t formsurf:latest -f formsurf/Dockerfile formsurf
# Run:    docker run --rm -p 3000:3000 --env-file .env formsurf:latest
#
# Base is node:24-slim (Debian) rather than Alpine because formsurf depends
# on native modules built against glibc (e.g. @valkey/valkey-glide,
# @parcel/watcher).

# -----------------------------------------------------------------------------
# Stage 1 — base
# -----------------------------------------------------------------------------
FROM node:24-slim AS base

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1

RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
WORKDIR /app

# -----------------------------------------------------------------------------
# Stage 2 — deps: install dependencies (separate layer for cache hits)
# -----------------------------------------------------------------------------
FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# -----------------------------------------------------------------------------
# Stage 3 — builder: build the Next.js app (standalone output)
# -----------------------------------------------------------------------------
FROM base AS builder

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN NEXT_STANDALONE=1 pnpm build

# -----------------------------------------------------------------------------
# Stage 4 — runner: minimal runtime image
# -----------------------------------------------------------------------------
FROM node:24-slim AS runner

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

WORKDIR /app

# Non-root runtime user. uid/gid 1001 are conventional for Node containers.
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs \
            --no-create-home --shell /usr/sbin/nologin nextjs

# Standalone bundle: a self-contained server.js with the traced node_modules
# subset Next.js determined to be required at runtime. Static assets and the
# uploads mount point need to be copied in alongside it.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Empty placeholder; runtime mounts a real volume here for user uploads.
RUN mkdir -p /app/uploads && chown -R nextjs:nodejs /app/uploads

USER nextjs

EXPOSE 3000

# Healthcheck via Node's built-in http module — no curl/wget required and works
# regardless of the base image. Treats any < 500 status as healthy (the root
# locale redirect returns 307 from next-intl middleware).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+process.env.PORT+'/', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "server.js"]
