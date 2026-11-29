#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
tag=${1:?Usage: activate.sh TAG}
valid_tag "$tag" || { echo 'Invalid immutable tag.' >&2; exit 1; }
[[ $EUID == 0 ]] || { echo 'Run as root.' >&2; exit 1; }
release="$STACK_HOME/releases/$tag"
[[ $SCRIPT_DIR == "$release/deploy/ceo-os" ]] || { echo 'Run the script in the selected release.' >&2; exit 1; }
[[ -f $STACK_HOME/.env && ! -L $STACK_HOME/.env && $(stat -c '%u:%a' "$STACK_HOME/.env") == 0:600 ]] || {
  echo 'Stack .env must be root-owned mode 600.' >&2; exit 1;
}
if grep -q 'REPLACE_' "$STACK_HOME/.env"; then
  echo 'Replace all .env placeholders before activation.' >&2; exit 1;
fi
exec 8>"$STACK_HOME/deploy.lock"
flock -n 8 || { echo 'Another activation is running.' >&2; exit 1; }
export CEO_OS_TAG=$tag
docker image inspect "ceo-os-api:$tag" >/dev/null
compose config --quiet >/dev/null 2>&1 || { echo 'Compose validation failed; check the private env and configuration.' >&2; exit 1; }
previous=$(cat "$STACK_HOME/current-tag" 2>/dev/null || true)
if [[ -n $previous ]]; then
  # Keep recovery information even if startup fails before current-tag changes.
  printf '%s\n' "$previous" > "$STACK_HOME/last-attempt-previous-tag"
fi
mongo_id=$(compose ps --status running -q mongo)
if [[ -n $mongo_id ]]; then
  bash "$SCRIPT_DIR/backup.sh"
fi
compose up -d
wait_health
api_id=$(compose ps --status running -q api)
[[ -n $api_id && $(docker inspect --format '{{.State.Health.Status}}' "$api_id") == healthy ]] || {
  # Docker's first periodic healthcheck can lag the loopback probe by one interval.
  sleep 30
  [[ -n $api_id && $(docker inspect --format '{{.State.Health.Status}}' "$api_id") == healthy ]]
}
if [[ -n $previous && $previous != "$tag" ]]; then
  printf '%s\n' "$previous" > "$STACK_HOME/previous-tag.tmp"
  mv "$STACK_HOME/previous-tag.tmp" "$STACK_HOME/previous-tag"
fi
printf '%s\n' "$tag" > "$STACK_HOME/current-tag.tmp"
mv "$STACK_HOME/current-tag.tmp" "$STACK_HOME/current-tag"
ln -sfn "releases/$tag" "$STACK_HOME/current.next"
mv -Tf "$STACK_HOME/current.next" "$STACK_HOME/current"
printf 'Release %s passed loopback /health and container health.\n' "$tag"
printf 'Previous successful tag: %s\n' "${previous:-none}"
compose ps --format 'table {{.Service}}\t{{.Status}}\t{{.Ports}}'
echo 'Manual smoke: HTTPS login + 2FA, Strategy owner flow, provider response, incremental SSE, public-link privacy.'
echo 'Keep previous images and releases; observe memory/restarts/errors for 30 minutes.'
