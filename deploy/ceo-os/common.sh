#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
STACK_HOME=/srv/ceo-os
export CEO_OS_TAG=${CEO_OS_TAG:-$(cat "$STACK_HOME/current-tag" 2>/dev/null || true)}
compose() {
  docker compose --project-name ceo-os --project-directory "$STACK_HOME" \
    --env-file "$STACK_HOME/.env" -f "$SCRIPT_DIR/docker-compose.yml" "$@"
}
valid_tag() { [[ $1 =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ && $1 != latest ]]; }
wait_health() {
  local attempt
  for attempt in {1..90}; do
    if curl --fail --silent --max-time 3 http://127.0.0.1:3180/health >/dev/null; then
      return 0
    fi
    sleep 2
  done
  echo 'API health did not pass; inspect logs and explicitly roll back.' >&2
  return 1
}
