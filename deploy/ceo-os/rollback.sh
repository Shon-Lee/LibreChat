#!/usr/bin/env bash
set -euo pipefail
tag=${1:?Usage on server: rollback.sh TAG}
[[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ && $tag != latest ]] || { echo 'Invalid tag.' >&2; exit 1; }
[[ -f /srv/ceo-os/releases/$tag/deploy/ceo-os/activate.sh ]] || { echo 'Release is missing.' >&2; exit 1; }
# Activation backs up the current DB, reuses the retained image, and probes health.
bash "/srv/ceo-os/releases/$tag/deploy/ceo-os/activate.sh" "$tag"
