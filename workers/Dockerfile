# syntax=docker/dockerfile:1
# Image for the pipeline workers (fetch, script, tts client, render), the API
# and make-reel.
# Build from the repo root:  docker build -f workers/Dockerfile .
#
# Alpine because it ships ImageMagick 7 (`magick`), like the dev machine.

ARG BUN_VERSION=1.4.2

# ── 1. Dependencies ─────────────────────────────────────────────────────────
# Only the manifests are copied, so this layer is rebuilt only when they change.
FROM oven/bun:${BUN_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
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
RUN bun install --frozen-lockfile --production

# ── 2. Runtime ──────────────────────────────────────────────────────────────
FROM oven/bun:${BUN_VERSION}-alpine

# ffmpeg (with libass for captions), ImageMagick 7 (+ JPEG support), Poppler's
# pdftoppm and Ghostscript for PDF/EPS figures, and a fallback font for montage.
RUN apk add --no-cache \
      ffmpeg \
      imagemagick imagemagick-jpeg \
      poppler-utils \
      ghostscript \
      font-dejavu \
 && mkdir -p /data /gameplay \
 && chown bun:bun /data

WORKDIR /app
COPY --from=deps /app ./
COPY . .

ENV NODE_ENV=production \
    DATA_DIR=/data \
    GAMEPLAY_DIR=/gameplay \
    FONTS_DIR=/app/assets/fonts

USER bun

# `bun run <script>`: e.g. `worker fetch` (queue worker), `api`, `make-reel <id>`, `db:migrate`.
ENTRYPOINT ["bun", "run"]
CMD ["make-reel"]
