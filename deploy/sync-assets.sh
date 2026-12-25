#!/usr/bin/env bash
# Upload the gameplay clip and finished reels from this machine to the server:
#   deploy/sync-assets.sh ubuntu@<ip> [arxiv-id ...]
# Without IDs it sends the four reels made so far. Only the files the site
# needs are sent: fetch/metadata.json and render/{reel.mp4,thumbnail.jpg,run.json}.
# Afterwards, on the server:  docker compose run --rm worker seed-reel <ids...>
set -euo pipefail
cd "$(dirname "$0")/.."

target=${1:?usage: deploy/sync-assets.sh <user@host> [arxiv-id ...]}
shift
ids=("$@")
if [[ ${#ids[@]} -eq 0 ]]; then
  ids=(1706.03762 2305.18290 2404.19756 1512.03385)
fi
remote=${REMOTE_DIR:-PaperSpeedrun}

echo "== Gameplay"
rsync -avh --progress assets/gameplay/ "${target}:${remote}/assets/gameplay/"

echo "== Reels: ${ids[*]}"
files=()
for id in "${ids[@]}"; do
  dir=".data/papers/${id//\//_}"
  for f in fetch/metadata.json render/reel.mp4 render/thumbnail.jpg render/run.json; do
    [[ -f "${dir}/${f}" ]] || { echo "Missing ${dir}/${f}: make that reel first" >&2; exit 1; }
    files+=("${dir}/${f}")
  done
done
# -R keeps the .data/papers/... paths; the server's .data is the containers' /data.
rsync -avhR --progress "${files[@]}" "${target}:${remote}/"

echo
echo "Now on the server:  cd ${remote} && docker compose run --rm worker seed-reel ${ids[*]}"
