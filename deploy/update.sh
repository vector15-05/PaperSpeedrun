#!/usr/bin/env bash
# Deploy the latest code on the server:  bash deploy/update.sh
# Pulls, rebuilds the images that changed, restarts what changed (migrations
# run first, by the migrate service), and removes old images.
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
