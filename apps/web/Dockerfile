# syntax=docker/dockerfile:1
# Image for the Next.js web app. Build from the repo root:
#   docker build -f apps/web/Dockerfile .
#
# Bun installs the workspace (it owns the lockfile); Node runs `next build` and
# the standalone server, as Next.js supports.

ARG BUN_VERSION=1.4.2
ARG NODE_VERSION=24

FROM oven/bun:${BUN_VERSION}-alpine AS bun

# ── 1. Build ────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app

# Manifests first, so dependencies are cached until they change.
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/storage/package.json packages/storage/
COPY packages/db/package.json packages/db/
COPY packages/queue/package.json packages/queue/
COPY workers/runner/package.json workers/runner/
COPY workers/fetch/package.json workers/fetch/
COPY workers/script/package.json workers/script/
COPY workers/tts/package.json workers/tts/
COPY workers/render/package.json workers/render/
RUN bun install --frozen-lockfile

# The web app, and the API's response types it imports.
COPY tsconfig.json ./
COPY apps/api/src/types.ts apps/api/src/
COPY apps/web apps/web

# Rewrites (/api, /media) are fixed at build time; in production Caddy routes
# those paths before they reach Next.js.
ARG API_URL=http://api:3001
ENV API_URL=${API_URL} NEXT_TELEMETRY_DISABLED=1
RUN cd apps/web && node node_modules/next/dist/bin/next build

# ── 2. Runtime ──────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

# The standalone output holds server.js and only the node_modules it traced.
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static

USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
