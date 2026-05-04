# syntax=docker/dockerfile:1.7
#
# Multi-stage Dockerfile for the formsurf voice agent (LiveKit Agents worker).
#
#   base    → pin Node + pnpm via corepack
#   deps    → install all dependencies with --frozen-lockfile (cacheable)
#   builder → typecheck and pre-fetch plugin model files
#   runner  → minimal runtime, non-root user, no inbound endpoints
#
# Build context: ./livekit-service
# Build:  docker build -t formsurf-voice-agent:latest \
#                       -f livekit-service/Dockerfile livekit-service
# Run:    docker run --rm --env-file .env formsurf-voice-agent:latest
#
# This is an outbound worker: it dials out to the LiveKit server and waits
# for jobs. There is no inbound HTTP, so no EXPOSE is set and no container
# HEALTHCHECK is defined — the LiveKit server tracks worker liveness via
# the registration heartbeat instead.
#
# Base is node:24-slim (Debian) rather than Alpine because @livekit/rtc-node
# and onnxruntime-node (used by @livekit/agents-plugin-silero) ship glibc
# prebuilds.

# -----------------------------------------------------------------------------
# Stage 1 — base
# -----------------------------------------------------------------------------
FROM node:24-slim AS base

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH

# System packages required at runtime by @livekit/rtc-node:
# - libglib2.0-0 provides libgio-2.0.so.0 / libgobject-2.0.so.0 (rtc-node native)
# - ca-certificates ensures TLS for outbound LiveKit + provider calls
RUN apt-get update -qq \
 && apt-get install --no-install-recommends -y ca-certificates libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.29.2 --activate
WORKDIR /app

# -----------------------------------------------------------------------------
# Stage 2 — deps: install dependencies (separate layer for cache hits)
# -----------------------------------------------------------------------------
FROM base AS deps

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# -----------------------------------------------------------------------------
# Stage 3 — builder: typecheck and pre-fetch plugin model files
# -----------------------------------------------------------------------------
FROM base AS builder

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# `pnpm build` runs `tsc --noEmit` (typecheck only). The runtime executes the
# TypeScript source directly via Node 24's built-in type stripping.
# `pnpm download-files` pre-fetches plugin assets (e.g. Silero VAD weights)
# into node_modules so the runner image starts without making egress calls.
RUN pnpm build && pnpm download-files

# Drop devDependencies after the build so only runtime deps are carried into
# the runner stage.
RUN pnpm prune --prod

# -----------------------------------------------------------------------------
# Stage 4 — runner: minimal runtime image
# -----------------------------------------------------------------------------
# Extends `base` so the runtime keeps the apt-installed libraries that
# @livekit/rtc-node dynamically links against (libgio-2.0 / libgobject-2.0).
FROM base AS runner

ENV NODE_ENV=production

# Non-root runtime user. uid/gid 1001 are conventional for Node containers.
RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs \
            --no-create-home --shell /usr/sbin/nologin agent

# Copy the pruned production node_modules (with any plugin files downloaded
# during the build), the TypeScript source, and the manifest. Node 24 strips
# types at runtime, so no compiled dist/ is required.
COPY --from=builder --chown=agent:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=agent:nodejs /app/src ./src
COPY --from=builder --chown=agent:nodejs /app/package.json ./package.json
COPY --from=builder --chown=agent:nodejs /app/tsconfig.json ./tsconfig.json

USER agent

# No EXPOSE: the worker connects out to the LiveKit server.
# No HEALTHCHECK: liveness is tracked by the LiveKit server via registration.

CMD ["node", "src/agent.ts", "start"]
