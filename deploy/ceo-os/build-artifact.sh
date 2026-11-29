#!/usr/bin/env bash
set -euo pipefail
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$repo"
[[ $(uname -s) == Linux ]] || { echo 'Run in the WSL Ubuntu build copy.' >&2; exit 1; }
[[ $(node --version) == "v$(tr -d '\r\n' < .nvmrc)" ]] || { echo 'Use the exact Node version from .nvmrc.' >&2; exit 1; }
lock_hash=$(sha256sum package-lock.json | cut -d ' ' -f 1)
stamp=node_modules/.ceo-os-lock.sha256
# An existing install without this stamp cannot be assumed to match the lockfile.
if [[ ! -d node_modules || ! -f $stamp || $(cat "$stamp") != "$lock_hash" ]]; then
  npm ci --include=dev --no-audit --no-fund
  printf '%s\n' "$lock_hash" > "$stamp"
fi
export NODE_OPTIONS=${NODE_OPTIONS:---max-old-space-size=6144}
npm run frontend
node deploy/ceo-os/validate-config.cjs
tag=$(date -u +%Y%m%dT%H%M%SZ)
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  # Timestamp keeps dirty-tree builds distinct even when HEAD is unchanged.
  tag="$(git rev-parse --short=12 HEAD)-$tag"
fi
out="$repo/deploy/ceo-os/artifacts"
mkdir -p "$out"
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
node deploy/ceo-os/stage-artifact.mjs "$stage"
cp deploy/ceo-os/Dockerfile "$stage/Dockerfile"
cp deploy/ceo-os/.dockerignore "$stage/.dockerignore"
tar -czf "$out/ceo-os-$tag.tar.gz" -C "$stage" .
(cd "$out" && sha256sum "ceo-os-$tag.tar.gz" > "ceo-os-$tag.tar.gz.sha256")
printf 'Artifact: %s/ceo-os-%s.tar.gz\nTag: %s\n' "$out" "$tag" "$tag"
