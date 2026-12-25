#!/usr/bin/env bash
# Write the server's .env with fresh secrets. Run once, in the repo, on the server:
#   bash deploy/init-env.sh paperspeedrun.duckdns.org
# Then add the Gemini key with `nano .env`. Never commit .env.
set -euo pipefail
cd "$(dirname "$0")/.."

host=${1:?usage: bash deploy/init-env.sh <hostname, e.g. paperspeedrun.duckdns.org>}
if [[ -e .env ]]; then
  echo ".env already exists; not overwriting it (Postgres keeps the password it started with)." >&2
  exit 1
fi

umask 077 # only this user can read it
cat >.env <<ENV
# Production settings, written by deploy/init-env.sh. Never commit this file.

# Caddy gets an HTTPS certificate for this hostname.
SITE_ADDRESS=${host}

# Secrets, generated here. POSTGRES_PASSWORD is fixed when the database is first created.
POSTGRES_PASSWORD=$(openssl rand -hex 24)
IP_HASH_SALT=$(openssl rand -hex 32)

# Script stage: paste the server's own Gemini key. If the model is often
# overloaded (503 errors in the worker-script logs), gemini-3.6-flash has been reliable.
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash

# Public limits: new reels per IP per hour, and for everyone per 24 hours.
JOBS_PER_IP_PER_HOUR=3
DAILY_JOB_CAP=20

# Listed in the gallery despite arXiv's default license (the paper grants figure reuse).
GALLERY_EXTRA_IDS=1706.03762
ENV
echo "Wrote .env (readable only by you). Now add GEMINI_API_KEY:  nano .env"
